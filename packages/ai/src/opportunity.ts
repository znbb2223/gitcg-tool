import {CURRENT_VERSION,Game,createRpcResponse,exposeState,type GameData,type GameState,type Version} from '@gi-tcg/core';
import {PbPhaseType,type Action} from '@gi-tcg/typings';
import {fullData,shadow,sameAction} from './end-phase';
import {pickAction,summarizePreview,type ScoreContext} from './evaluate';
import {decisionActions,decisionView} from './observation';
import {isPayable,readPosition} from './position';
import {planPayments} from './payment';

// Spread a small budget across definitions before trying alternate targets.
function openings(actions:readonly Action[],pool:readonly number[]) {
  const seen=new Set<number>(),unique:number[]=[],extra:number[]=[];
  for (const i of pool) {
    const a=actions[i],act=a.action;
    if (act?.$case!=='playCard' || !a.isFast || act.value.willBeEffectless || !a.preview.length) { continue; }
    const id=act.value.cardDefinitionId;
    (seen.has(id)?extra:unique).push(i);
    seen.add(id);
  }
  return unique.concat(extra);
}

// Verify one or two fast cards followed by tuning and a finishing skill. No
// recursive player, unknown draws, opponent turns or cached action sequence.
async function line(root:GameState,first:Action,ctx:ScoreContext,data:GameData,second=-1) {
  const who=ctx.who;
  let count=0,failed=false,pauses=0;
  const stop=new Error('unsupported resource line');
  const game=new Game(root,{silent:true,resumeAtActionRequest:true,stopBeforeAction:s=>
    s.currentTurn!==who || s.roundNumber!==root.roundNumber || count>=5});
  game.onIoError=()=>{ failed=true; };
  game.onPause=async (s,ms)=>{
    if (++pauses>128 || ms.some(m=>m.type==='stepRandom' ||
        (m.type==='moveEntity' && (m.from.type==='pile' || m.target.type==='pile' || m.target.type==='hands')) ||
        (m.type==='removeEntity' && m.from.type==='pile') ||
        (m.type==='createEntity' && (m.target.type==='pile' || m.target.type==='hands'))) ||
        s.players.some((p,i)=>p.pile.length!==root.players[i].pile.length)) {
      failed=true;
      throw stop;
    }
  };
  for (const seat of [0,1] as const) {
    game.players[seat].io={notify:()=>{},rpc:async req=>{
      const body=req.request;
      if (seat!==who || body?.$case!=='action') { failed=true; throw stop; }
      let options:readonly Action[]=decisionActions(body.value.action);
      const initial=count++===0;
      let index=-1;
      if (initial) {
        index=options.findIndex(a=>sameAction(first,a));
      } else {
        const state=decisionView(exposeState(who,game.state),who);
        const pool=options.flatMap((a,i)=>isPayable(a)?[i]:[]);
        if (!pool.length) { failed=true; throw stop; }
        if (count===2 && second>=0) {
          options=planPayments(readPosition(state,who,options),options);
          index=openings(options,pool)[second]??-1;
          if (index<0) { failed=true; throw stop; }
          return createRpcResponse('action',{chosenActionIndex:index,usedDice:[...options[index].autoSelectedDice]});
        }
        index=pickAction(options,pool,{who,state,data,authorCards:ctx.authorCards,cardPriors:ctx.cardPriors,weights:ctx.weights}).index;
        const selected=options[index];
        if (selected.action?.$case!=='elementalTuning' && !(selected.action?.$case==='useSkill' &&
            summarizePreview(selected,who,state).finishes)) { failed=true; throw stop; }
      }
      if (index<0) { failed=true; throw stop; }
      return createRpcResponse('action',{chosenActionIndex:index,usedDice:[...(initial?first:options[index]).autoSelectedDice]});
    }};
  }
  try { await game.start(); }
  catch { return; }
  if (failed || game.state.winner!==who) { return; }
  const after=game.state.players[who];
  return {cards:after.hands.length,dice:after.dice.length};
}

export async function betterOpening(actions:readonly Action[],pool:readonly number[],best:number,
  ctx:ScoreContext,version:Version=CURRENT_VERSION) {
  const {state,who,data}=ctx,me=state.player[who];
  if (!fullData(data) || state.phase!==PbPhaseType.ACTION || state.currentTurn!==who ||
      me.dice.length<2 || !me.handCard.length || state.player[1-who].character.filter(c=>!c.defeated).length!==1 ||
      pool.some(i=>summarizePreview(actions[i],who,state).finishes)) { return; }
  const starts=openings(actions,pool).slice(0,4);
  const candidates=starts.filter(i=>i!==best);
  const baseline=actions[best];
  if (!starts.length || !actions.some(a=>a.action?.$case==='useSkill') ||
      baseline.action?.$case==='declareEnd' || baseline.action?.$case==='switchActive') { return; }
  let root:GameState;
  try { root=shadow(state,who,data,version); }
  catch { return; }
  let result=baseline.isFast?await line(root,baseline,ctx,data):undefined;
  let preferred:number|undefined;
  for (const i of candidates) {
    const next=await line(root,actions[i],ctx,data);
    if (next && (!result || next.cards>result.cards || (next.cards===result.cards && next.dice>result.dice))) {
      result=next;
      preferred=i;
    }
  }
  // Only extend failed one-card probes. Rebuild legal targets after the first
  // payment; never assume the second card was payable in the original state.
  if (!result && me.handCard.length>=2) {
    for (const second of [0,1]) {
      for (const i of starts) {
        if (await line(root,actions[i],ctx,data,second)) { return i; }
      }
    }
  }
  return preferred;
}
