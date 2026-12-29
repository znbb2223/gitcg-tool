import assert from 'node:assert/strict';
import getData from '@gi-tcg/data';
import {Game,CURRENT_VERSION,createCardEntity,createRpcRequest,exposeState,EntryStatus} from '@gi-tcg/core';
import {createAi,playChecked} from '@gi-tcg/ai';
const data=getData(CURRENT_VERSION);
function fixture(){
  const cards=Array.from({length:15},(_,i)=>332001+i).flatMap(id=>[id,id]);
  const s=Game.createInitialState({data,randomSeed:53,decks:[0,1].map(()=>({characters:[1301,1101,1201],cards,noShuffle:true}))});
  Object.assign(s,{phase:'action',roundNumber:2,prevPhase:'action'});
  for(const p of s.players){
    p.activeCharacterId=p.characters[0].id;
    for(const c of p.characters){c.entryStatus=EntryStatus.Settled;}
    p.dice=[3,3,3,2,2,8];
  }
  return s;
}
const s=fixture(),p=s.players[0];
async function ask(kind,value={}){
  const bot=createAi({who:0,data});
  bot.notify({state:exposeState(0,s),mutation:[]});
  return (await bot.rpc(createRpcRequest(kind,value))).response.value;
}
p.activeCharacterId=0;p.dice=[];
p.hands=[322001,322001,213011,213011,332004].map(id=>createCardEntity(s,id));
assert.deepEqual((await ask('switchHands')).removedHandIds.sort(),p.hands.slice(1,4).map(c=>c.id).sort());
p.hands=[createCardEntity(s,211011)];
assert.equal((await ask('chooseActive',{candidateIds:p.characters.map(c=>c.id)})).activeCharacterId,p.characters[1].id);
p.activeCharacterId=p.characters[0].id;p.hands=[];p.dice=[3,3,3,3,3,3,8,2];
assert.deepEqual((await ask('rerollDice')).diceToReroll,[2]);
console.log('PASS mulligan 3, support retained, lead affinity, two-skill reroll');
for(const who of [0,1]){
  const root=fixture();root.currentTurn=who;
  root.players[who].hands=[createCardEntity(root,322001)];
  let count=0,original,planned;
  const game=new Game(root,{resumeAtActionRequest:true,stopBeforeAction:()=>count===2});
  const bot=createAi({who,data,seed:53,selectAction:async(req,ctx)=>{
    const option=ctx.position.options.find(a=>a.legal && (count===1?a.kind==='playCard':a.skill===13012));
    assert.ok(option,'follow-up not payable');
    if(count===1){planned=option.payment;assert.deepEqual(option.unspent,[3,3,3]);}
    return {chosenActionIndex:option.index,usedDice:option.payment};
  }});
  game.players[1-who].io=createAi({who:1-who,data});
  game.players[who].io={notify:bot.notify,rpc:async req=>{
    if(req.request.$case==='action' && ++count===1){original=[...req.request.value.action.find(a=>a.action.$case==='playCard').autoSelectedDice];}
    return bot.rpc(req);
  }};
  await playChecked(game);
  assert.equal(count,2);assert.equal(game.state.players[who].dice.length,0);
  assert.equal(game.state.players[who].supports[0].definition.id,322001);
  assert.equal(game.state.players[1-who].characters[0].variables.health,7);
  console.log('PASS seat',who,'engine',original,'planned',planned,'follow-up damage 3');
}
