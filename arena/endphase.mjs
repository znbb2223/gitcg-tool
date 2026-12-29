import assert from 'node:assert/strict';
import {data,setup} from './end-fixture.mjs';
import {Game,CURRENT_VERSION,Aura,exposeState} from '@gi-tcg/core';
import * as ai from '@gi-tcg/ai';

const cases={
  chain:{hp:3,enemy:[114011,113021]},
  reverseChain:{hp:3,enemy:[113021,114011]},
  frost:{hp:2,enemy:[111051]},
  frostmelt:{hp:4,aura:Aura.Pyro,enemy:[111051]},
  piercing:{hp:1,enemy:[111011]},
  spentShield:{hp:3,shield:1,enemy:[114011,113021]},
  surviveShield:{hp:2,shield:1,enemy:[111051]},
  barrier:{hp:2,barrier:true,enemy:[111051]},
  barrierShort:{hp:1,barrier:true,enemy:[111051]},
  cathedralFirst:{hp:1,support:321006,enemy:[114011],ended:false},
  cathedralLate:{hp:1,support:321006,enemy:[114011]},
  selfStatus:{hp:1,status:113072,food:true},
  ownFirst:{hp:1,oppHp:1,solo:true,own:[303211],enemy:[114011],ended:false,dice:[3,3,3],frozen:true},
  otherFirst:{hp:1,oppHp:1,solo:true,own:[303211],enemy:[114011],frozen:true},
  healSummon:{hp:2,own:[112011],enemy:[111051],ended:false},
  lastRound:{hp:2,enemy:[111051],shield:1,round:14},
  lastLethal:{hp:2,solo:true,enemy:[111051],round:14},
  handSave:{hp:2,solo:true,enemy:[111051],food:true},
  noDanger:{hp:1,ended:false},
  direct:{hp:1,oppHp:3,enemy:[111051],solo:true,dice:[3,3,3]},
  paidHeal:{hp:1,enemy:[111051],food:true,paid:true,solo:true},
  healStatus:{hp:1,status:303305,enemy:[303211],ended:false},
  initiativeWin:{hp:1,oppHp:2,oppSolo:true,enemy:[114011],own:[111051],ended:false,dice:[2]},
  hiddenReply:{hp:1,oppHp:2,oppSolo:true,enemy:[114011],own:[111051],ended:false,dice:[2],reply:true},
  notLast:{hp:1,oppHp:2,enemy:[114011],own:[111051],ended:false,dice:[2]},
  reactionShield:{hp:4,enemy:[114011,113021],shield:1},
  remainingUse:{hp:2,enemy:[111051],lastUse:true},
};

async function real(who,c,chooseBot,perturb=false) {
  const state=setup(who,c);
  if (perturb) {
    const opp=state.players[1-who];
    opp.dice.fill(8);
    const all=[...opp.hands,...opp.pile].reverse();
    opp.hands=all.slice(0,opp.hands.length);
    opp.pile=all.slice(opp.hands.length);
    state.players[who].pile.reverse();
    state.iterators={random:67777,id:-955555};
  }
  const game=new Game(state,{resumeAtActionRequest:true,stopBeforeAction:s=>s.roundNumber>state.roundNumber});
  let first, plan, alternative;
  const bot=ai.createAi({who,data,seed:60,blunderRate:0,selectAction:async (req,ctx)=>{
    plan=ctx.endForecast;
    if (plan?.status==='estimated') { assert.equal(ctx.position.threats.endDanger,plan.hp[who][0]===0); }
    return null;
  }});
  for (const seat of [0,1]) {
    game.players[seat].io={notify:seat===who?bot.notify:()=>{},rpc:async req=>{
      if (req.request.$case!=='action') { return ai.fastReply(req,null,()=>0.5); }
      const reply=chooseBot && !first ? await bot.rpc(req) : ai.fastReply(req,'end',()=>0.5);
      const {chosenActionIndex,usedDice}=reply.response.value;
      const option=req.request.value.action[chosenActionIndex];
      assert.ok(ai.isPayable(option));
      if (!first) {
        assert.equal(seat,who);
        first={key:ai.actionKey(option),paid:usedDice};
        if (chooseBot && ['switchActive','playCard'].includes(option.action.$case)) {
          const view=exposeState(who,game.state);
          alternative=await ai.forecastEndPhase(view,who,data,{...option,autoSelectedDice:usedDice});
          const invalid=structuredClone(option);
          if (invalid.action.$case==='switchActive') { invalid.action.value.characterId=1; }
          else { invalid.action.value.targetIds=[1]; }
          assert.deepEqual(await ai.forecastEndPhase(view,who,data,invalid),{status:'unknown',reason:'invalid-action'});
        }
      }
      return reply;
    }};
  }
  const winner=await ai.playChecked(game);
  const after=game.state;
  return {first,winner,terminal:after.phase==='gameEnd',next:after.phase==='gameEnd'?null:after.currentTurn,
    hp:after.players.map(p=>p.characters.map(ch=>ch.variables.health)),round:after.roundNumber,
    active:after.players.map(p=>p.activeCharacterId),plan,alternative};
}

function matches(actual,estimate,name) {
  assert.equal(estimate.status,'estimated',`${name}: ${estimate.reason}`);
  for (const k of ['winner','terminal','next','round','hp','active']) {
    assert.deepEqual(estimate[k],actual[k],`${name}: ${k}`);
  }
}

const escape=new Set(['chain','reverseChain','frost','frostmelt','spentShield','barrierShort',
  'cathedralLate','healSummon','reactionShield','remainingUse','notLast']);
const results=[];
for (const [name,c] of Object.entries(cases)) {
  for (const who of [0,1]) {
    const end=await real(who,c,false), chosen=await real(who,c,true);
    const state=setup(who,c);
    const view=exposeState(who,state);
    const original=JSON.stringify(view);
    const forecast=await ai.forecastEndPhase(view,who,data);
    assert.equal(JSON.stringify(view),original);
    matches(end,forecast,name);
    assert.equal(forecast.opponent,c.ended===false?'assume-end':'already-ended');
    if (['noDanger','ownFirst','otherFirst','lastLethal'].includes(name)) {
      assert.equal(chosen.plan,undefined,name);
    } else { assert.deepEqual(chosen.plan,forecast,name); }
    if (chosen.alternative) { matches(chosen,chosen.alternative,name); }
    if (escape.has(name)) {
      assert.equal(end.hp[who][0],0,name);
      assert.match(chosen.first.key,/^switch:/,name);
      assert.deepEqual(chosen.first.paid,[2]);
      assert.ok(chosen.hp[who].every(v=>v>0),name);
    }
    if (['selfStatus','handSave','paidHeal'].includes(name)) {
      assert.match(chosen.first.key,/^card:/);
      assert.deepEqual(chosen.first.paid,c.paid?[2]:[]);
      assert.equal(end.hp[who][0],0);
      assert.equal(chosen.hp[who][0],1);
    }
    if (['surviveShield','barrier','cathedralFirst','healStatus','noDanger'].includes(name)) {
      assert.equal(chosen.first.key,'end',name);
      assert.ok(chosen.hp[who][0]>0 && chosen.next===(c.ended===false?who:1-who));
    }
    if (name==='piercing') {
      assert.deepEqual(end.hp[who],[0,9,11]);
      assert.equal(chosen.first.key,'end',name);
    }
    if (['ownFirst','initiativeWin'].includes(name)) {
      assert.equal(chosen.first.key,'end',name);
      assert.equal(chosen.winner,who,name);
    }
    if (['otherFirst','lastLethal'].includes(name)) { assert.equal(end.winner,1-who); }
    if (name==='lastRound') { assert.ok(end.terminal && end.winner===null && end.next===null); }
    if (name==='direct') { assert.equal(chosen.winner,who); assert.equal(end.winner,1-who); }
    if (name==='hiddenReply') {
      assert.equal(forecast.opponent,'assume-end');
      const altered=await real(who,c,true,true);
      assert.deepEqual(altered.plan,chosen.plan);
      assert.deepEqual(altered.first,chosen.first);
      assert.notEqual(chosen.first.key,'end','do not assume an opponent with dice passes');
    }
    results.push({name,who,end,chosen,forecast});
  }
}
for (const who of [0,1]) {
  const view=exposeState(who,setup(who,{hp:3,support:322025}));
  assert.deepEqual(await ai.forecastEndPhase(view,who,data),{status:'unknown',reason:'random'});
  const fallback=await real(who,{hp:3,support:322025},true);
  assert.deepEqual(fallback.plan,{status:'unknown',reason:'random'});
  assert.equal(fallback.first.key,'end');
  assert.deepEqual(await ai.forecastEndPhase(view,1-who,data),{status:'unknown',reason:'not-action'});
  view.player[who].support[0].definitionId=999999999;
  assert.deepEqual(await ai.forecastEndPhase(view,who,data),{status:'unknown',reason:'unsupported'});
}
console.log(JSON.stringify({rules:CURRENT_VERSION,results,unknownChecks:8}));
