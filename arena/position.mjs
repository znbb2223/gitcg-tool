import assert from 'node:assert/strict';
import getData from '@gi-tcg/data';
import {Game,CURRENT_VERSION,createCardEntity,EntryStatus,ActionValidity,exposeState,serializeGameStateLog,deserializeGameStateLog} from '@gi-tcg/core';
import {createAi,playChecked,readPosition,stateFeatures} from '@gi-tcg/ai';
const data=getData(CURRENT_VERSION);
function fixture(who){
  const decks=[0,1].map(()=>({characters:[1301,1101,1201],cards:Array.from({length:15},(_,i)=>332001+i).flatMap(id=>[id,id]),noShuffle:true}));
  const s=Game.createInitialState({data,decks,randomSeed:52});
  Object.assign(s,{phase:'action',roundNumber:2,prevPhase:'action',currentTurn:who});
  for(const p of s.players){
    p.activeCharacterId=p.characters[0].id;
    for(const c of p.characters){ c.entryStatus=EntryStatus.Settled; }
    p.dice=[3,3,3,8];p.hands=p.pile.splice(6,2);
    for(const card of p.hands){card.entryStatus=EntryStatus.Settled;}
  }
  s.players[who].characters[0].variables.energy=3;
  return s;
}
async function observe(s){
  const who=s.currentTurn;
  let result;
  const copy=deserializeGameStateLog(data,JSON.parse(JSON.stringify(serializeGameStateLog([{state:s,canResume:true}]))))[0].state;
  const game=new Game(copy,{resumeAtActionRequest:true,stopBeforeAction:()=>!!result});
  game.players[1-who].io=createAi({who:1-who,data});
  game.players[who].io=createAi({who,data,selectAction:async(req,ctx)=>{
    result=ctx.position;
    assert.equal(result,ctx.position);
    assert.deepEqual(result,readPosition(exposeState(who,game.state),who,req.action));
    assert.deepEqual(result.options.filter(a=>a.legal).map(a=>a.index),ctx.heuristicScores.map(a=>a.index));
    assert.deepEqual(JSON.parse(JSON.stringify(result)),result);
    const end=req.action.findIndex(a=>a.action.$case==='declareEnd');
    return {chosenActionIndex:end,usedDice:[]};
  }});
  await playChecked(game);
  assert.ok(result);
  return result;
}
const burst=p=>p.options.find(a=>a.skill===13013);
for(const who of [0,1]){
  const s=fixture(who), me=s.players[who],enemy=s.players[1-who];
  const base=await observe(s);
  assert.ok(burst(base).legal);assert.deepEqual(burst(base).unspent,[]);
  assert.equal(base.threats.maxActiveDamage,8);
  assert.ok(base.own.hand.every(c=>c.playable));
  assert.ok(!('hand' in base.enemy) && !('dice' in base.enemy));
  const changed=fixture(who);
  changed.players[who].pile.reverse();changed.players[1-who].dice.fill(8);
  changed.players[1-who].hands=changed.players[1-who].pile.splice(0,2,...changed.players[1-who].hands);
  assert.deepEqual(await observe(changed),base);
  const old=stateFeatures(s,who);
  me.hands=me.pile.splice(6,2,...me.hands);
  assert.deepEqual(stateFeatures(s,who),old);
  const unusable=await observe(s);
  assert.ok(unusable.own.hand.every(c=>!c.playable));
  me.dice=[3,3,2,2];
  const short=await observe(s);
  assert.equal(burst(short).validity,ActionValidity.NO_DICE);
  assert.equal(burst(short).payment,null);
  assert.ok(short.own.hand.every(c=>c.tunable));
  me.dice=[3,3,3,8];me.characters[0].variables.energy=2;
  assert.equal(burst(await observe(s)).validity,ActionValidity.NO_ENERGY);
  me.characters[0].variables.energy=3;
  me.characters[0].entities.push(createCardEntity(s,106));
  me.supports.push(createCardEntity(s,322001));me.summons.push(createCardEntity(s,114011));
  me.combatStatuses.push(createCardEntity(s,111));
  const frozen=await observe(s);
  assert.ok(frozen.own.characters[0].disabled);assert.ok(!burst(frozen)?.legal);
  assert.deepEqual(frozen.own.characters.map(c=>c.shield),[1,0,0]);
  assert.equal(frozen.own.characters[0].statuses[0].effect,'frozen');
  assert.equal(frozen.own.summons[0].remaining,2);assert.equal(frozen.own.supports[0].remaining,2);
  assert.equal(frozen.own.summons[0].effect,'unknown');
  assert.equal(frozen.turn,who);
  assert.equal(frozen.own.combat[0].effect,'shield');
  assert.notEqual(base.own.hand[0].id,base.own.hand[1].id);
  assert.equal(base.own.hand[0].definitionId,base.own.hand[1].definitionId);
  me.summons[0].variables.usage=1;
  me.characters[1].entities.push(createCardEntity(s,211011));
  const equipped=await observe(s);
  assert.equal(equipped.own.summons[0].remaining,1);
  assert.deepEqual(equipped.own.characters[1].equipment.map(e=>e.definitionId),[211011]);
  assert.deepEqual(equipped.own.characters[1].statuses,[]);
  me.characters[0].entities=[];enemy.characters[0].variables.health=3;
  const lethal=await observe(s);assert.ok(lethal.threats.knockouts.includes(burst(lethal).index));
  console.log('PASS position seat',who,'payment, hand identity, hidden zones, energy, freeze, counters, lethal');
}
