import assert from 'node:assert/strict';
import {Game, CURRENT_VERSION, createCardEntity, createRpcRequest, exposeState, DiceType, Aura, EntryStatus} from '@gi-tcg/core';
import getData from '@gi-tcg/data';
import * as ai from '@gi-tcg/ai';
const data=getData(CURRENT_VERSION);
const {Pyro:P,Hydro:H,Cryo:C,Omni:O}=DiceType;
const hp=(s,seat=1)=>s.players[seat].characters[0].variables.health;
const main=s=>s.players[0].characters[0];
function fixture(lead=1301){
  const decks=[[lead,1101,1201],[1401,1302,1102]].map(characters=>({characters,cards:Array.from({length:15},(_,i)=>332001+i).flatMap(id=>[id,id]),noShuffle:true}));
  const s=Game.createInitialState({data,decks,randomSeed:48,versionBehavior:CURRENT_VERSION});
  Object.assign(s,{phase:'action',roundNumber:2,prevPhase:'action'});
  for(const p of s.players){
    p.activeCharacterId=p.characters[0].id;
    for (const c of p.characters){ c.entryStatus=EntryStatus.Settled; }
    p.dice=[P,P,P,P];
  }
  return s;
}
const bot=()=>ai.createAi({who:0,data,seed:48,blunderRate:0});
async function decide(s,kind,value={},player=bot()){
  player.notify({state:exposeState(0,s),mutation:[]});
  return (await player.rpc(createRpcRequest(kind,value))).response.value;
}
async function step(s){
  let action;
  const game=new Game(s,{resumeAtActionRequest:true,stopBeforeAction:()=>!!action});
  for(const who of [0,1]){
    const player=ai.createAi({who,data,seed:48,blunderRate:0});
    game.players[who].io={notify:player.notify,rpc:async req=>{
      const reply=await player.rpc(req);
      if(req.request.$case==='action'){
        assert.equal(who,0);
        action=req.request.value.action[reply.response.value.chosenActionIndex];
        assert.ok(ai.isPayable(action));
      }
      return reply;
    }};
  }
  await ai.playChecked(game);
  return {state:game.state,action};
}
const tests={
  async forcedReplacement(s){
    const [active,frozen,ready]=s.players[0].characters;
    Object.assign(active.variables,{alive:0,health:0});
    frozen.entities.push(createCardEntity(s,106));
    ready.variables.health=8;
    assert.equal((await decide(s,'chooseActive',{candidateIds:[frozen.id,ready.id]})).activeCharacterId,ready.id);
  },
  async melt(s){
    s.players[1].characters[0].variables.aura=Aura.Cryo;
    const {state}=await step(s);
    assert.equal(hp(s)-hp(state),5);
    assert.equal(state.players[1].characters[0].variables.aura,Aura.None);
  },
  async charging(s){
    main(s).variables.energy=2;
    const {state}=await step(s);
    assert.equal(main(state).variables.energy,3);
    assert.equal(hp(s)-hp(state),3);
  },
  async omniBurst(s){
    main(s).variables.energy=3;s.players[0].dice=[P,P,P,O];
    const {state}=await step(s);
    assert.equal(hp(s)-hp(state),8);assert.equal(state.players[0].dice.length,0);
  },
  async frozenBurst(s){
    main(s).variables.energy=3;main(s).entities.push(createCardEntity(s,106));
    assert.equal(ai.stateFeatureMap(s,0).myBurstReady,0);
    const {state}=await step(s);
    assert.notEqual(state.players[0].activeCharacterId,main(s).id);
    assert.equal(main(state).variables.energy,3);
  },
  async noWaste(s){
    s.players[0].dice=[H];s.players[0].hands=[createCardEntity(s,332005)];
    const {state}=await step(s);
    assert.ok(state.players[0].declaredEnd);assert.equal(state.players[0].hands.length,1);
  },
  async summonFinish(s){
    s.players[0].dice=[];s.players[1].declaredEnd=true;
    s.players[0].summons.push(createCardEntity(s,114011));
    const [target,...rest]=s.players[1].characters;target.variables.health=1;
    for (const c of rest){Object.assign(c.variables,{alive:0,health:0});}
    const {state}=await step(s);assert.equal(state.winner,0);assert.equal(state.roundNumber,2);
  },
  async fastChain(s){
    main(s).entities.push(createCardEntity(s,106));
    s.players[0].combatStatuses.push(createCardEntity(s,303206));
    s.players[0].dice=[O,O,O,O];
    const first=await step(s);assert.equal(first.state.currentTurn,0);
    const second=await step(first.state);
    assert.equal(second.state.currentTurn,1);assert.equal(second.state.players[0].dice.length,0);
    assert.ok(hp(second.state)<hp(s));
  },
  async mulligan(s){
    const hands=s.players[0].hands=[213011,332006,332006,332005,332005].map(id=>createCardEntity(s,id));
    assert.deepEqual((await decide(s,'switchHands')).removedHandIds,[hands[0].id]);
  },
  async lead(s){
    s.players[0].dice=[];s.players[0].activeCharacterId=0;
    const [a,b]=s.players[0].characters;
    b.variables.energy=2;
    assert.equal((await decide(s,'chooseActive',{candidateIds:[a.id,b.id]})).activeCharacterId,b.id);
  },
  async reroll(s){
    const p=s.players[0],player=bot();p.dice=[P,P,P,P,H,O];
    assert.deepEqual((await decide(s,'rerollDice',{},player)).diceToReroll,[H]);
    p.activeCharacterId=p.characters[1].id;p.dice=[P,C,O];
    assert.deepEqual((await decide(s,'rerollDice',{},player)).diceToReroll,[P]);
  },
  async tune(s){
    const p=s.players[0];p.dice=[P,P,H];
    p.hands=[332005,332005,213011].map(id=>createCardEntity(s,id));
    const {state,action}=await step(s);
    assert.equal(action.action.$case,'elementalTuning');
    assert.equal(state.currentTurn,0);
    assert.deepEqual(state.players[0].dice,[P,P,P]);
    assert.ok(state.players[0].hands.some(c=>c.definition.id===213011));
  },
  async reaction(s){
    s.players[1].characters[0].variables.aura=Aura.Hydro;
    const {state}=await step(s);assert.equal(hp(s)-hp(state),5);
    assert.equal(state.players[1].characters[0].variables.aura,Aura.None);
  },
  async burst(s){
    assert.equal(ai.stateFeatureMap(s,0).myBurstReady,0);
    main(s).variables.energy=3;
    assert.equal(ai.stateFeatureMap(s,0).myBurstReady,1);
    const {state}=await step(s);assert.equal(hp(s)-hp(state),8);assert.equal(main(state).variables.energy,0);
  },
  async switch(s){
    main(s).variables.health=1;s.players[0].dice=[H];
    const {state,action}=await step(s);
    assert.equal(action.action.$case,'switchActive');assert.equal(state.currentTurn,1);
    assert.notEqual(state.players[0].activeCharacterId,main(s).id);
  },
  async fastSwitch(s){
    main(s).entities.push(createCardEntity(s,106));
    s.players[0].combatStatuses.push(createCardEntity(s,303206));
    const {state,action}=await step(s);
    assert.equal(action.action.$case,'switchActive');assert.ok(action.isFast);assert.equal(state.currentTurn,0);
  },
  async lethal(s){
    const [enemy,...rest]=s.players[1].characters;enemy.variables.health=3;
    for(const c of rest){c.variables.health=0;c.variables.alive=0;}
    const {state}=await step(s);assert.equal(state.winner,0);
  },
  async shield(s){
    s.players[1].combatStatuses.push(createCardEntity(s,111));
    const {state}=await step(s);assert.equal(hp(s)-hp(state),2);assert.equal(state.players[1].combatStatuses.length,0);
  },
  async summon(s){
    s.players[0].summons.push(createCardEntity(s,114011));
    s.players[0].dice=[];s.players[1].declaredEnd=true;
    const {state}=await step(s);assert.equal(hp(s)-hp(state),1);
    assert.equal(state.players[0].summons[0].variables.usage,1);
    assert.equal(state.roundNumber,3);assert.equal(state.currentTurn,1);
  },
  async initiative(s){
    s.players[0].dice=[P];s.players[1].dice=[];
    const {state,action}=await step(s);assert.equal(action.action.$case,'declareEnd');
    assert.ok(state.players[0].declaredEnd);assert.equal(state.players[0].dice.length,1);
  },
};
const additions={
  async retainCheap(s){
    s.players[0].hands=[332004,332005,332006,332007,332008].map(id=>createCardEntity(s,id));
    assert.deepEqual((await decide(s,'switchHands')).removedHandIds,[]);
  },
  async forcedDice(s){
    const [active,cryo,hydro]=s.players[0].characters;
    Object.assign(active.variables,{alive:0,health:0});s.players[0].dice=[H,H,O];
    assert.equal((await decide(s,'chooseActive',{candidateIds:[cryo.id,hydro.id]})).activeCharacterId,hydro.id);
  },
  async alignedReroll(s){
    s.players[0].dice=[P,H,H,H,O,C];s.players[0].hands=[createCardEntity(s,322001)];
    assert.deepEqual((await decide(s,'rerollDice')).diceToReroll,[C]);
  },
  async payMixed(s){
    s.players[0].dice=[P,H,C];
    const {state}=await step(s);
    assert.equal(hp(s)-hp(state),2);assert.equal(state.players[0].dice.length,0);
    assert.equal(main(state).variables.energy,1);
  },
  async keepOmni(s){
    s.players[0].dice=[P,P,P,O];
    const {state}=await step(s);
    assert.equal(hp(s)-hp(state),3);assert.deepEqual(state.players[0].dice,[O]);
  },
  async tuneThenMelt(s){
    const p=s.players[0];p.dice=[P,P,H];p.hands=[332005,332005].map(id=>createCardEntity(s,id));
    s.players[1].characters[0].variables.aura=Aura.Cryo;
    const first=await step(s);assert.equal(first.state.currentTurn,0);
    const {state}=await step(first.state);
    assert.equal(hp(s)-hp(state),5);assert.equal(state.players[0].hands.length,1);
  },
  async overload(s){
    const [target,next]=s.players[1].characters;target.variables.aura=Aura.Electro;
    const {state}=await step(s);assert.equal(hp(s)-hp(state),5);
    assert.equal(state.players[1].activeCharacterId,next.id);
  },
  async burning(s){
    s.players[1].characters[0].variables.aura=Aura.Dendro;
    const {state}=await step(s);assert.equal(hp(s)-hp(state),4);
    assert.ok(state.players[0].summons.some(e=>e.definition.id===115));
  },
  async breakFreeze(s){
    s.players[1].characters[0].entities.push(createCardEntity(s,106));
    const {state}=await step(s);assert.equal(hp(s)-hp(state),5);
    assert.ok(!state.players[1].characters[0].entities.some(e=>e.definition.id===106));
  },
  async shieldReaction(s){
    s.players[1].characters[0].variables.aura=Aura.Hydro;
    const shield=createCardEntity(s,111);shield.variables.shield=2;s.players[1].combatStatuses.push(shield);
    const {state}=await step(s);assert.equal(hp(s)-hp(state),3);
    assert.equal(state.players[1].combatStatuses.length,0);
    assert.equal(state.players[1].characters[0].variables.aura,Aura.None);
  },
  async specialBurst(){
    const s=fixture(1315);main(s).variables.fightingSpirit=6;
    assert.equal(ai.stateFeatureMap(s,0).myBurstReady,1);
    const {state}=await step(s);assert.equal(hp(s)-hp(state),6);
    assert.equal(main(state).variables.fightingSpirit,0);
  },
  async specialShort(){
    const s=fixture(1315);main(s).variables.fightingSpirit=2;
    assert.equal(ai.stateFeatureMap(s,0).myBurstReady,0);
    assert.equal(ai.stateFeatureMap(s,0).myBurstEnergyGap,1/3);
    const {state}=await step(s);assert.ok(main(state).variables.fightingSpirit>=2);
  },
  async burstShortDice(s){
    main(s).variables.energy=3;s.players[0].dice=[P,P,O];
    assert.equal(ai.stateFeatureMap(s,0).myBurstDiceGap,0.25);
    const {state}=await step(s);assert.equal(hp(s)-hp(state),3);assert.equal(main(state).variables.energy,3);
  },
  async shieldSurvival(s){
    s.players[1].characters[0].variables.health=3;s.players[1].combatStatuses.push(createCardEntity(s,111));
    const {state}=await step(s);assert.equal(hp(state),1);assert.equal(state.winner,null);
    assert.equal(state.players[1].activeCharacterId,state.players[1].characters[0].id);
  },
  async killNotWin(s){
    s.players[1].characters[0].variables.health=2;
    const {state}=await step(s);assert.equal(state.winner,null);
    assert.equal(state.players[1].characters[0].variables.alive,0);
    assert.notEqual(state.players[1].activeCharacterId,state.players[1].characters[0].id);
  },
  async summonShield(s){
    s.players[0].dice=[];s.players[1].declaredEnd=true;
    s.players[0].summons.push(createCardEntity(s,114011));s.players[1].combatStatuses.push(createCardEntity(s,111));
    const {state}=await step(s);assert.equal(hp(state),hp(s));assert.equal(state.players[1].combatStatuses.length,0);
    assert.equal(state.players[0].summons[0].variables.usage,1);
  },
  async summonLastUse(s){
    s.players[0].dice=[];s.players[1].declaredEnd=true;
    const oz=createCardEntity(s,114011);oz.variables.usage=1;s.players[0].summons.push(oz);
    const {state}=await step(s);assert.equal(hp(s)-hp(state),1);assert.equal(state.players[0].summons.length,0);
  },
  async endReaction(s){
    s.players[0].dice=[];s.players[1].declaredEnd=true;
    s.players[1].characters[0].variables.aura=Aura.Pyro;
    s.players[0].summons.push(createCardEntity(s,114011));
    const {state}=await step(s);assert.equal(hp(s)-hp(state),3);
    assert.equal(state.players[1].activeCharacterId,state.players[1].characters[1].id);
  },
};
const categories={
  '留牌与选人':'mulligan lead forcedReplacement retainCheap forcedDice',
  '骰子与支付':'reroll tune noWaste alignedReroll payMixed keepOmni',
  '元素与护盾':'melt reaction shield overload burning breakFreeze shieldReaction',
  '能量与大招':'charging omniBurst frozenBurst burst specialBurst specialShort burstShortDice',
  '切换与连动':'switch fastSwitch fastChain tuneThenMelt',
  '击倒与存活':'lethal shieldSurvival killNotWin',
  '结束与先手':'summonFinish summon initiative summonShield summonLastUse endReaction',
};
const cases={...tests,...additions};
const names=Object.values(categories).flatMap(v=>v.split(' '));
assert.deepEqual([...names].sort(),Object.keys(cases).sort());
assert.equal(names.length,38);
assert.equal(CURRENT_VERSION,'v7.3.0');
const results=[];
for(const [group,list] of Object.entries(categories)){
  const ids=list.split(' ');
  for(const name of ids){
    const row={group,name,baseline:Object.hasOwn(tests,name)?50:51,pass:false};
    try {
      await cases[name](fixture());
      if(process.env.ARENA_INJECT_FAILURE===name){throw new Error('injected regression');}
      row.pass=true;
    }
    catch(error){console.error('FAIL',name,error);process.exitCode=1;}
    results.push(row);
  }
  const failed=results.filter(row=>row.group===group&&!row.pass);
  console.log(group,`${ids.length-failed.length}/${ids.length}`,failed.map(r=>r.name).join(' '));
}
console.log(JSON.stringify({version:CURRENT_VERSION,seed:48,total:results.length,passed:results.filter(r=>r.pass).length,results,
  groups:Object.fromEntries(Object.keys(categories).map(group=>{
    const rows=results.filter(row=>row.group===group);
    return [group,{total:rows.length,passed:rows.filter(r=>r.pass).length,failed:rows.filter(r=>!r.pass).map(r=>r.name)}];
  })),
  regressions:results.filter(r=>!r.pass&&r.baseline===50).map(r=>r.name),failed:results.filter(r=>!r.pass).map(r=>r.name)}));
