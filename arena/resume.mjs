import assert from 'node:assert/strict';
import getData from '@gi-tcg/data';
import {Game,CURRENT_VERSION,createCardEntity,deserializeGameStateLog,EntryStatus,exposeState} from '@gi-tcg/core';
import {actionKey,decisionLog,fastReply,playChecked,isPayable,createAi} from '@gi-tcg/ai';
const data=getData(CURRENT_VERSION);
function fixture(who){
  const decks=[[1301,1101,1201],[1401,1302,1102]].map(characters=>({characters,cards:Array.from({length:15},(_,i)=>332001+i).flatMap(id=>[id,id]),noShuffle:true}));
  const state=Game.createInitialState({data,decks,randomSeed:501});
  Object.assign(state,{phase:'action',roundNumber:2,prevPhase:'roll',currentTurn:who});
  for(const p of state.players){
    p.activeCharacterId=p.characters[0].id;
    for(const c of p.characters){ c.entryStatus=EntryStatus.Settled; }
    p.dice=[3,4,1,2];
    p.hands=p.pile.splice(6,2);
    for(const card of p.hands){card.entryStatus=EntryStatus.Settled;}
  }
  state.players[who].supports.push(createCardEntity(state,322001));
  return state;
}
async function run(state,resume,key){
  let captured;
  const game=new Game(state,{resumeAtActionRequest:resume,stopBeforeAction:()=>!!captured});
  for(const seat of [0,1]){
    game.players[seat].io={notify:()=>{},rpc:async req=>{
      assert.equal(req.request.$case,'action');
      assert.equal(seat,state.currentTurn);
      const actions=req.request.value.action;
      const reply=fastReply(req,key,()=>0);
      captured={req,actions,reply,log:decisionLog(game.state,seat,true)};
      return reply;
    }};
  }
  await playChecked(game);
  assert.equal(game.state.phase,'action');
  return {...captured,after:game.state};
}
for(const who of [0,1]){
  const s=fixture(who);
  const first=await run(s,false,'end');
  const restore=()=>deserializeGameStateLog(data,JSON.parse(first.log))[0].state;
  assert.equal(restore().players[who].dice.length,6);
  const wrong=await run(restore(),false,'end');
  assert.equal(wrong.after.players[who].dice.length,8);
  const families=new Set();
  for(const action of first.actions.filter(isPayable)){
    families.add(action.action.$case);
    const key=actionKey(action);
    const real=await run(fixture(who),false,key);
    const shadow=await run(restore(),true,key);
    assert.deepEqual(real.reply,shadow.reply);
    for(const side of [0,1]){
      assert.deepEqual(exposeState(side,real.after),exposeState(side,shadow.after));
    }
    assert.deepEqual(real.after.iterators,shadow.after.iterators);
    assert.equal(shadow.after.players[who].supports[0].variables.usage,1);
  }
  assert.equal(families.size,5);
  const other=fixture(who);
  other.players[who].pile.reverse();
  other.players[1-who].dice.fill(8);
  const alternate=await run(other,false,'end');
  assert.notDeepEqual(first.actions,alternate.actions,'fixture must exercise raw preview differences');
  const inspect=async sample=>{
    let input;
    const ai=createAi({who,data,selectAction:async(request,ctx)=>{ input=JSON.stringify([request,ctx.state,ctx.heuristicScores]);return null; }});
    const state=deserializeGameStateLog(data,JSON.parse(sample.log))[0].state;
    ai.notify({state:exposeState(who,state),mutation:[]});
    await ai.rpc(sample.req);
    assert.ok(input);
    return input;
  };
  const left=JSON.parse(await inspect(first)),right=JSON.parse(await inspect(alternate));
  console.log('changed request/view/scores',left.map((v,i)=>JSON.stringify(v)!==JSON.stringify(right[i])));
  assert.deepEqual(left,right);
  assert.ok(left[0].action.some(a=>a.preview.some(p=>p.mutation?.$case==='damage')));
  assert.ok(left[0].action.filter(a=>a.action.$case==='playCard').every(a=>a.preview.length===0));
  console.log('PASS seat',who,'first actions',first.actions.filter(isPayable).length,'families',families.size);
}
