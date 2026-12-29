import 'core-js';
import getData from '@gi-tcg/data';
import {officialAi} from './official-ai';
import type {Version} from '@gi-tcg/core';
import type {Notification,RpcRequest} from '@gi-tcg/typings';
import type {AiSettings} from './ai-settings-store';
export type DuelMessage = {kind:'init';version:Version;who:0|1;seed:number;level:AiSettings['level']} |
 {kind:'notify';value:Notification} | {kind:'rpc';value:RpcRequest;id:number};
const bots=new Map<number,ReturnType<typeof officialAi>>();
self.onmessage=async({data:m}:MessageEvent<DuelMessage & {who:0|1}>)=>{
  try{
    if(m.kind==='init'){bots.set(m.who,officialAi(m.who,getData(m.version),m.seed,m.version,m.level));return;}
    const bot=bots.get(m.who);
    if(!bot){throw new Error('未初始化对局');}
    if(m.kind==='notify'){bot.notify(m.value);return;}
    self.postMessage({id:m.id,reply:await bot.rpc(m.value)});
  }catch{self.postMessage({error:true});}
};
