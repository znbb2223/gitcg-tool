import getData from '@gi-tcg/data';
import {decisionActions,decisionView} from '../../ai/src/observation';
import {officialAi} from './official-ai';
import type {Version} from '@gi-tcg/core';
import type {Notification,RpcRequest,RpcResponse} from '@gi-tcg/typings';
import type {AiSettings} from './ai-settings-store';
import type {DuelMessage} from './duel.worker';

export function duel(settings:AiSettings,version:Version,seed:number,waitForBoard:()=>Promise<void>){
  let worker:Worker|undefined,closed=false,paused=false,credits=0,speed=1,id=0;
  let previous=-1;
  const waits=new Set<()=>void>();
  const pending=new Map<number,{done:(v:RpcResponse)=>void;fail:()=>void}>();
  const wake=()=>{for(const resolve of waits){resolve();} waits.clear();};
  const check=()=>{if(closed){throw new Error('本局已结束');}};
  const wait=async()=>{
    while(!closed && ((settings.pause && document.hidden)||(paused && !credits))){
      await new Promise<void>(resolve=>waits.add(resolve));
    }
    check();
  };
  const stopWorker=()=>{
    worker?.terminate();worker=undefined;
    for(const p of pending.values()){p.fail();}
    pending.clear();
  };
  try{
    worker=new Worker(new URL('./duel.worker.ts',import.meta.url),{type:'module'});
    worker.onerror=stopWorker;worker.onmessageerror=stopWorker;
    worker.onmessage=({data})=>{
      if(data.error){stopWorker();return;}
      pending.get(data.id)?.done(data.reply);pending.delete(data.id);
    };
  }catch{stopWorker();}
  document.addEventListener('visibilitychange',wake);
  const player=(who:0|1)=>{
    const post=(msg:DuelMessage)=>{try{worker?.postMessage({...msg,who});}catch{stopWorker();}};
    post({kind:'init',who,version,seed:seed+who,level:settings.level});
    // Retain only the public input stream of this seat for deterministic
    // recovery on WebViews which cannot start a module worker.
    let local:ReturnType<typeof officialAi>|undefined;
    const history:(Notification|RpcRequest)[]=[];
    const fallback=async(req:RpcRequest)=>{
      check();
      if(!local){
        local=officialAi(who,getData(version),seed+who,version,settings.level);
        for(const input of history){
          check();
          if('mutation' in input){local.notify(input);}else{await local.rpc(input);}
        }
        history.length=0;
      }
      return local.rpc(req);
    };
    return {
      notify(n:Notification){
        if(closed||!n.state){return;}
        const safe={state:decisionView(n.state,who),mutation:n.mutation.filter(m=>m.mutation?.$case==='changePhase')};
        if(local){local.notify(safe);return;}
        history.push(safe);post({kind:'notify',value:safe});
      },
      async rpc(input:RpcRequest){
        await wait();
        const action=input.request?.$case==='action';
        const req:RpcRequest=input.request?.$case==='action'?{request:{$case:'action',value:{action:decisionActions(input.request.value.action)}}}:input;
        const started=performance.now();
        const displayed=waitForBoard();
        const result=worker?await new Promise<RpcResponse>((resolve,reject)=>{
          const token=++id;
          const timer=setTimeout(stopWorker,30000);
          pending.set(token,{done:r=>{clearTimeout(timer);resolve(r);},fail:()=>{clearTimeout(timer);reject(new Error('计算线程已停止'));}});
          post({kind:'rpc',value:req,id:token});
        }).catch(()=>fallback(req)):await fallback(req);
        await displayed;
        if(!local){history.push(req);}
        check();
        const duration=action?(previous===who?settings.gap:settings.delayMs):0;
        while(!closed && !paused && performance.now()-started<duration/speed){await new Promise(r=>setTimeout(r,32));}
        await wait();
        if(action){
          if(paused){credits--;}
          previous=who;
        }
        return result;
      },
    };
  };
  return {player,pause(value:boolean){paused=value;credits=0;wake();},step(){paused=true;credits=1;wake();},
    speed(value:number){speed=value;document.body.dataset.duelSpeed=String(value);},
    close(){if(closed){return;}closed=true;delete document.body.dataset.duelSpeed;stopWorker();wake();document.removeEventListener('visibilitychange',wake);}};
}
