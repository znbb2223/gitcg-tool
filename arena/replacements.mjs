import assert from 'node:assert/strict';
import {Game,Aura,CURRENT_VERSION,exposeState,createRpcResponse} from '@gi-tcg/core';
import * as ai from '@gi-tcg/ai';
import {data,setup} from './end-fixture.mjs';

const chain=[114011,113021];
const cases={
  frailFirst:{hp:1,bench:[1,5],enemy:chain},
  reactionTrap:{hp:1,bench:[4,3],aura1:Aura.Cryo,enemy:chain},
  reverseTrap:{hp:1,bench:[3,4],aura2:Aura.Hydro,enemy:chain},
  foeChoice:{hp:7,oppHp:1,foeBench:[1,5],own:chain},
  both:{hp:1,bench:[4,3],aura1:Aura.Cryo,oppHp:1,foeBench:[1,5],own:chain,enemy:chain},
  pierce:{hp:2,bench:[1,5],enemy:[111011]},
  trade:{hp:2,bench:[1,2],enemy:[111051],dice:[2]},
  lastUse:{hp:1,bench:[4,3],aura1:Aura.Cryo,enemy:chain,lastUse:true},
  reply:{hp:1,bench:[4,3],aura1:Aura.Cryo,enemy:chain,ended:false,reply:true},
  planned:{hp:1,bench:[4,3],aura1:Aura.Cryo,enemy:chain,dice:[2]},
  pierceHeal:{hp:5,bench:[1,5],enemy:[111011],food:true},
  paidBench:{hp:5,bench:[5,1],enemy:[111011],dice:[2],food:true,paid:true},
  doubleFall:{hp:1,bench:[1,2],enemy:chain},
  foeFirst:{hp:1,bench:[4,3],aura1:Aura.Cryo,oppHp:1,foeBench:[1,5],own:chain,enemy:chain,ended:false},
};

function position(who,c,perturb=false) {
  const s=setup(who,{dice:[],...c});
  const me=s.players[who],foe=s.players[1-who];
  c.bench?.forEach((h,i)=>{ me.characters[i+1].variables.health=h; });
  c.foeBench?.forEach((h,i)=>{ foe.characters[i+1].variables.health=h; });
  me.characters[1].variables.aura=c.aura1??0;
  me.characters[2].variables.aura=c.aura2??0;
  if (perturb) {
    foe.dice.fill(8);
    const all=[...foe.hands,...foe.pile].reverse();
    foe.hands=all.slice(0,foe.hands.length);
    foe.pile=all.slice(foe.hands.length);
    me.pile.reverse();
    s.iterators={random:71717,id:-987654};
  }
  return s;
}

async function play(who,c,own,enemy,perturb=false,intervene=false,switchTo,omitEntry=false) {
  const s=position(who,c,perturb);
  const game=new Game(s,{resumeAtActionRequest:true,stopBeforeAction:t=>t.roundNumber>s.roundNumber});
  const bot=ai.createAi({who,data,seed:61,blunderRate:0});
  let first,alternative,changed=false;
  const picks=[];
  for (const seat of [0,1]) {
    game.players[seat].io={notify:n=>{
      if (seat===who && !(omitEntry && n.mutation.some(m=>m.mutation?.$case==='changePhase'))) { bot.notify(n); }
    },rpc:async req=>{
      const body=req.request;
      if (body.$case==='chooseActive') {
        const ids=body.value.candidateIds;
        const id=seat===who && own==='bot' ? (await bot.rpc(req)).response.value.activeCharacterId :
          ids[ids.length===1?0:seat===who?own:enemy];
        assert.ok(ids.includes(id));
        picks.push({seat,id,ids});
        return createRpcResponse('chooseActive',{activeCharacterId:id});
      }
      if (body.$case!=='action') { return ai.fastReply(req,null,()=>0.5); }
      if (seat!==who && intervene && !changed) {
        const i=body.value.action.findIndex(a=>ai.isPayable(a) && (c.attack?
          a.action?.$case==='useSkill' && a.action.value.skillDefinitionId===14011:a.action?.$case==='switchActive'));
        assert.ok(i>=0);
        changed=true;
        return createRpcResponse('action',{chosenActionIndex:i,usedDice:body.value.action[i].autoSelectedDice});
      }
      let reply=own==='bot' && !first ? await bot.rpc(req) : ai.fastReply(req,'end',()=>0.5);
      if (!first && switchTo) {
        const id=s.players[who].characters[switchTo].id;
        const i=body.value.action.findIndex(a=>a.action?.$case==='switchActive' && a.action.value.characterId===id);
        assert.ok(i>=0);
        reply=createRpcResponse('action',{chosenActionIndex:i,usedDice:body.value.action[i].autoSelectedDice});
      }
      if (!first) {
        const {chosenActionIndex,usedDice}=reply.response.value;
        const option=body.value.action[chosenActionIndex];
        assert.ok(ai.isPayable(option));
        first={key:ai.actionKey(option),paid:usedDice};
        if (option.action.$case!=='declareEnd') {
          alternative=await ai.forecastEndPhase(exposeState(who,game.state),who,data,{...option,autoSelectedDice:usedDice});
        }
      }
      return reply;
    }};
  }
  const winner=await ai.playChecked(game);
  const t=game.state;
  assert.equal(changed,intervene);
  return {first,picks,winner,alternative,hp:t.players.map(p=>p.characters.map(ch=>ch.variables.health)),
    active:t.players.map(p=>p.activeCharacterId),summons:t.players.map(p=>p.summons.map(e=>[e.definition.id,e.variables.usage]))};
}

function match(actual,estimate) {
  assert.equal(estimate.status,'estimated');
  for (const k of ['hp','active','winner','summons']) { assert.deepEqual(actual[k],estimate[k],k); }
}

const rows=[];
for (const [name,c] of Object.entries(cases)) {
  for (const who of [0,1]) {
    const view=exposeState(who,position(who,c));
    const forecast=await ai.forecastEndPhase(view,who,data);
    const actual=await play(who,c,'bot',1);
    const paths=[await play(who,c,0,0)];
    const chooses=seat=>paths[0].picks.some(p=>p.seat===seat && p.ids.length>1);
    if (chooses(who)) { paths.push(await play(who,c,1,0)); }
    if (chooses(1-who)) {
      paths.push(await play(who,c,0,1));
      if (chooses(who)) { paths.push(await play(who,c,1,1)); }
    }
    const row={name,who,forecast,actual,paths};
    rows.push(row);
    validate(row);
    if (name==='foeFirst') {
      row.deviation=await play(who,c,'bot',0);
      assert.deepEqual(row.deviation.hp[who],[0,4,1]);
      assert.deepEqual(row.deviation.hp[1-who],[0,0,5]);
    }
    if (name==='reply') {
      assert.deepEqual(await play(who,c,'bot',1,true),actual);
      assert.deepEqual(await ai.forecastEndPhase(exposeState(who,position(who,c,true)),who,data),forecast);
      row.changed=await play(who,c,'bot',1,false,true);
      assert.deepEqual(row.changed.hp[who],[0,4,1]);
      assert.deepEqual(await play(who,c,'bot',1,true,true),row.changed);
      row.noEntry=await play(who,c,'bot',1,false,true,undefined,true);
      assert.deepEqual(row.noEntry.hp[who],[0,0,3],'no replay from a mid-skill observation');
      const flip={...c,hp:3,bench:[4,3],aura1:Aura.Pyro,aura2:Aura.Electro,enemy:[113021,111051,114011],attack:true};
      row.pass=await play(who,flip,'bot',1);
      row.attack=await play(who,flip,'bot',1,false,true);
      row.stale=await play(who,flip,1,1,false,true);
      assert.notEqual(row.pass.picks[0].id,row.attack.picks[0].id,'must change after normal attack');
      assert.equal(row.pass.picks[0].id,row.stale.picks[0].id);
      assert.deepEqual(row.pass.hp[who],[0,4,2]);
      assert.deepEqual(row.attack.hp[who],[0,0,2]);
      assert.equal(row.stale.winner,1-who);
    }
    if (name==='trade') {
      row.swaps=[];
      for (const target of [1,2]) {
        const swap=await play(who,c,0,1,false,false,target);
        assert.deepEqual(swap.first.paid,[2]);
        assert.ok(swap.hp[who][0]>0 && swap.hp[who][target]===0);
        match(swap,swap.alternative);
        row.swaps.push(swap);
      }
    }
  }
}
console.log(JSON.stringify({rules:CURRENT_VERSION,rows}));

function validate({name,who,forecast,actual,paths}) {
  assert.equal(forecast.lines,paths.length,name);
  assert.equal(forecast.opponent,cases[name].ended===false?'assume-end':'already-ended');
  const line=paths.find(p=>forecast.replacements.every(r=>p.picks.some(v=>v.ids.length>1 && v.seat===r.seat && v.id===r.id)));
  assert.ok(line);
  match(line,forecast);
  const hp=actual.hp[who];
  if (name==='pierceHeal' || name==='paidBench') {
    assert.match(actual.first.key,/^card:/);
    assert.deepEqual(actual.first.paid,name==='paidBench'?[2]:[]);
    assert.deepEqual(hp,name==='paidBench'?[4,4,2]:[4,1,4]);
    assert.ok(forecast.hp[who].includes(0));
    match(actual,actual.alternative);
  } else if (name==='trade') {
    assert.equal(actual.first.key,'end');
    assert.ok(forecast.replacements[0].tied && forecast.assumptions.includes('representative-tie'));
    assert.deepEqual(actual.hp,forecast.hp);
    assert.ok(paths.some(p=>p.active[who]===actual.active[who]));
    assert.equal(actual.active[who],actual.picks[0].ids[1],'tie keeps ordinary replacement policy');
  } else {
    assert.equal(actual.first.key,'end',name);
    match(actual,forecast);
  }
  if (name==='pierce') { assert.deepEqual(hp,[1,0,4]); }
  if (name==='trade') { assert.deepEqual(hp,[0,1,2]); }
  if (name==='doubleFall') {
    assert.deepEqual(actual.picks.map(p=>p.ids.length),[2,1]);
    assert.deepEqual(hp,[0,0,2]);
  }
  if (name==='frailFirst') { assert.deepEqual(hp,[0,1,3]); }
  if (name==='reverseTrap') { assert.deepEqual(hp,[0,1,4]); }
  if (['reactionTrap','both','foeFirst','lastUse','planned','reply'].includes(name)) {
    assert.deepEqual(hp,[0,4,1]);
    assert.deepEqual(paths[0].hp[who],[0,0,3]);
  }
  if (cases[name].foeBench) {
    assert.deepEqual(forecast.hp[1-who],[0,1,3]);
    assert.deepEqual(paths[0].hp[1-who],[0,0,5]);
    assert.ok(forecast.assumptions.includes('opponent-best-reply'));
  }
  if (name==='lastUse') { assert.deepEqual(actual.summons[1-who],[[113021,1]]); }
  if (name==='reactionTrap') { assert.deepEqual(actual.summons[1-who],[[114011,1],[113021,1]]); }
}
