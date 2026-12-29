import assert from 'node:assert/strict';
import getData from '@gi-tcg/data';
import { Game, CURRENT_VERSION, exposeState, deserializeGameStateLog, DiceType } from '@gi-tcg/core';
import * as ai from '@gi-tcg/ai';
import {sampleWorld} from '../packages/ai/src/search.ts';
const data=getData(CURRENT_VERSION);
const decks=[[1101,1201,1301],[1401,1501,1601]].map(characters=>({characters,cards:Array.from({length:15},(_,i)=>332001+i).flatMap(id=>[id,id]),noShuffle:true}));
const opening=Game.createInitialState({data,decks,randomSeed:731});
function fixture(who){
  return {...opening,currentTurn:who,phase:'action',prevPhase:'action',roundNumber:2,
    players:opening.players.map(p=>({...p,activeCharacterId:p.characters[0].id,
      hands:p.pile.slice(0,3),pile:p.pile.slice(3),dice:[1,1,1,4,4,4,2,2]}))};
}
function alter(s,who) {
  return {...s,iterators:{random:737373,id:-888888},config:{...s.config,randomSeed:739299},
    players:s.players.map((p,i)=>i===who ? {...p,pile:[...p.pile].reverse(),initialPile:[...p.initialPile].reverse()} : {
      ...p,dice:p.dice.map(()=>DiceType.Omni),initialPile:[...p.initialPile].reverse(),
      hands:p.pile.slice(-3),pile:[...p.pile.slice(0,-3),...p.hands].reverse(),removedEntities:[p.hands[0]],
    })};
}
async function one(s,choose) {
  let count=0;
  const game=new Game(s,{resumeAtActionRequest:true,stopBeforeAction:()=>count===1});
  for(const seat of [0,1]){
    game.players[seat].io={notify:()=>{},rpc:async r=>{
      assert.equal(r.request.$case,'action');count++;
      return choose(r,seat);
    }};
  }
  await ai.playChecked(game);
  assert.equal(count,1);
  return game.state;
}
for(const who of [0,1]){
  const state=fixture(who), other=alter(state,who), before=ai.decisionLog(state,who,true);
  const view=ai.decisionLog(state,who);
  // Sentinel data tests serialization only; never execute invalid extension schemas.
  assert.equal(view,ai.decisionLog({...state,extensions:state.extensions.map(e=>({...e,state:{private:12345}}))},who));
  assert.notDeepEqual(state.players[who].pile.map(c=>c.definition.id),other.players[who].pile.map(c=>c.definition.id));
  assert.notDeepEqual(state.players[1-who].hands.map(c=>c.definition.id),other.players[1-who].hands.map(c=>c.definition.id));
  const visibleChange=fixture(who);
  visibleChange.players[who].dice=[DiceType.Omni];
  assert.notEqual(view,ai.decisionLog(visibleChange,who));
  assert.equal(view,ai.decisionLog(other,who));
  assert.notEqual(before,ai.decisionLog(other,who,true));
  const projected=deserializeGameStateLog(data,JSON.parse(view))[0].state;
  assert.equal(view,ai.decisionLog(projected,who));
  assert.deepEqual(projected.players[1-who].initialPile,[]);
  assert.ok(projected.players[1-who].dice.every(x=>x===0));
  const world=sampleWorld(projected,who,()=>0.42);
  assert.notEqual(world.iterators.random,state.iterators.random);
  assert.equal(world.players[1-who].initialPile.length,30);
  assert.ok(world.players[1-who].dice.every(d=>d===4));
  const openDice={...state,config:{...state.config,publicDice:true}};
  assert.deepEqual(sampleWorld(ai.decisionState(openDice,who),who,()=>0.42).players[1-who].dice,state.players[1-who].dice);
  let alternateRequest;
  await one(other,async req=>{
    alternateRequest=req.request.value;
    return ai.fastReply(req,'end',()=>0);
  });
  const after=await one(state,async (req,seat)=>{
    assert.equal(who,seat);
    const request=req.request.value;
    const run=(state,input=request)=>ai.searchBestAction(input,{who,data,state,budgetMs:0,worldsPerCandidate:2,maxActions:2,maxCandidates:8,rng:()=>0.22});
    const a=await run(state), b=await run(other,alternateRequest), c=await run(projected);
    for (const result of [b,c]) {
      assert.deepEqual(a.candidates,result.candidates);
      assert.equal(a.chosenActionIndex,result.chosenActionIndex);
      assert.deepEqual(a.usedDice,result.usedDice);
    }
    assert.ok(a.candidates.some(r=>r.key==='end'));
    assert.ok(a.candidates.some(r=>r.key.startsWith('switch:')));
    assert.ok(a.candidates.length>=3 && a.candidates.every(r=>r.rollouts===2 && Number.isFinite(r.average)));
    const trap={get(){throw Error('cache read')},record(){throw Error('cache write')}};
    await ai.searchBestAction(request,{who,data,state,budgetMs:1,memory:trap,perfectInformation:true,maxActions:1});
    assert.throws(()=>ai.fastReply(req,'not-a-key',Math.random),/unavailable/);
    console.log('fair',who,a.candidates.length,a.rollouts);
    return ai.fastReply(req,'end',()=>0);
  });
  assert.equal(after.phase,'action');assert.equal(after.winner,null);
  assert.equal(after.players[who].declaredEnd,true);assert.equal(after.currentTurn,1-who);
  assert.equal(before,ai.decisionLog(state,who,true));
  assert.equal(exposeState(who,after).player[who].declaredEnd,true);
}
