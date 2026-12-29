import assert from 'node:assert/strict';
import {Game,CURRENT_VERSION,createCardEntity,createRpcResponse,exposeState} from '@gi-tcg/core';
import * as ai from '@gi-tcg/ai';
import {data,setup} from './end-fixture.mjs';

const cases={
  burst:{},exact:{oppHp:8},low:{hp:1,oppHp:4},
  immediate:{oppHp:3},short:{energy:2},survive:{hp:6},tooHigh:{oppHp:9},
  dice:{diceLeft:true},hand:{hand:true},ended:{ended:true},last:{round:14},
  delayed:{prep:true},automatic:{prep:true,oppHp:3},safeAttack:{hp:3},
};

function position(who,c,perturb=false) {
  const s=setup(who,{solo:true,ended:c.ended??false,hp:c.hp??2,oppHp:c.oppHp??6,round:c.round,dice:[3,3,3]});
  const me=s.players[who],enemy=s.players[1-who];
  me.characters[0].variables.energy=c.energy??3;
  if (c.diceLeft) { enemy.dice=[4,4,4]; }
  if (c.hand) { enemy.hands=enemy.pile.splice(0,1); }
  if (c.prep) {
    const other=Game.createInitialState({data,decks:[0,1].map(()=>({characters:[1405,1103,1201],cards:[]})),randomSeed:1});
    const ch=me.characters[0];
    ch.definition=other.players[who].characters[0].definition;
    ch.variables={...other.players[who].characters[0].variables,health:c.hp??2};
    ch.entities.push(createCardEntity(s,114055));
    me.dice=[];
  }
  if (perturb) {
    me.pile.reverse();
    const all=[...enemy.hands,...enemy.pile].reverse();
    enemy.hands=all.slice(0,enemy.hands.length);
    enemy.pile=all.slice(enemy.hands.length);
    enemy.dice.fill(8);
    s.iterators={random:73327,id:-880000};
  }
  return s;
}

async function play(who,c,mode,perturb=false,omni=true) {
  const s=position(who,c,perturb);
  let first,roll=null,free=null,follow=null,probe;
  const game=new Game(s,{resumeAtActionRequest:true,stopBeforeAction:state=>state.roundNumber>s.roundNumber && free!==null});
  const bot=ai.createAi({who,data,seed:62,blunderRate:0,selectAction:async (_,ctx)=>{
    probe=ctx.initiative;
    return null;
  }});
  game.onPause=async t=>{ if (t.phase==='roll') { roll??=t.currentTurn; } };
  for (const seat of [0,1]) {
    game.players[seat].config.alwaysOmni=omni;
    game.players[seat].io={notify:seat===who?bot.notify:()=>{},rpc:async req=>{
      const body=req.request;
      if (body.$case==='rerollDice') { return createRpcResponse('rerollDice',{diceToReroll:[]}); }
      assert.equal(body.$case,'action');
      const options=body.value.action;
      const choose=i=>{
        assert.ok(i>=0 && ai.isPayable(options[i]));
        return createRpcResponse('action',{chosenActionIndex:i,usedDice:options[i].autoSelectedDice});
      };
      if (game.state.roundNumber>s.roundNumber) {
        free=seat;
        const skills=options.filter(a=>ai.isPayable(a) && a.action.$case==='useSkill');
        const skill=skills.find(a=>a.action.value.skillDefinitionId===13013)??skills.find(a=>a.action.value.skillDefinitionId===14011)??skills[0];
        if (!skill) { return ai.fastReply(req,'end',()=>0.5); }
        follow={key:ai.actionKey(skill),paid:skill.autoSelectedDice};
        return choose(options.indexOf(skill));
      }
      if (first) { return ai.fastReply(req,'end',()=>0.5); }
      const reply=mode==='bot'?await bot.rpc(req):mode==='end'?ai.fastReply(req,'end',()=>0.5):
        choose(options.findIndex(a=>a.action.$case==='useSkill' && a.action.value.skillDefinitionId===mode));
      const {chosenActionIndex,usedDice}=reply.response.value;
      first={key:ai.actionKey(options[chosenActionIndex]),paid:usedDice};
      return reply;
    }};
  }
  const winner=await ai.playChecked(game);
  return {first,roll,free,follow,winner,terminal:game.state.phase==='gameEnd',probe,
    hp:game.state.players.map(p=>p.characters[0].variables.health)};
}

const rows=[];
for (const [name,c] of Object.entries(cases)) {
  for (const who of [0,1]) {
    const actual=await play(who,c,'bot');
    const end=await play(who,c,'end');
    const attacks=c.prep?[]:await Promise.all([13011,13012].map(id=>play(who,c,id)));
    const view=exposeState(who,position(who,c));
    const original=JSON.stringify(view);
    const line=await ai.probeInitiative(view,who,data);
    assert.equal(JSON.stringify(view),original);
    const row={name,who,actual,end,attacks,line};
    rows.push(row);
    assert.equal(line.status,'conditional',name);
    assert.equal(line.dice,'synthetic-omni');
    assert.equal(line.roll,end.roll,name);
    assert.equal(line.free,end.free,name);
    assert.equal(line.winner,end.winner,name);
    assert.equal(line.terminal,end.terminal,name);
    if (['burst','exact','low'].includes(name)) {
      assert.equal(actual.first.key,'end');
      assert.ok(actual.probe.preferEnd);
      assert.deepEqual(actual.probe.end,line);
      assert.equal(actual.winner,who);
      assert.deepEqual(actual.follow.paid,[8,8,8,8]);
      assert.equal(actual.probe.attacks.length,2);
      for (const [i,attack] of attacks.entries()) {
        assert.deepEqual(attack.first.paid,[3,3,3]);
        assert.deepEqual(attack.follow.paid,[8,8,8]);
        assert.equal(attack.winner,1-who);
        for (const k of ['free','roll','winner','terminal']) {
          assert.equal(actual.probe.attacks[i][k],attack[k]);
        }
      }
      row.ordinary=await play(who,c,'bot',false,false);
      assert.deepEqual(row.ordinary.first,actual.first);
      assert.deepEqual(row.ordinary.probe,actual.probe);
      assert.equal(row.ordinary.winner,null,'ordinary dice need not support the burst');
      assert.equal(row.ordinary.free,who);
      assert.notEqual(row.ordinary.follow?.key,actual.follow.key);
    } else if (c.prep) {
      assert.equal(line.roll,who);
      assert.equal(line.free,name==='automatic'?null:1-who);
      assert.equal(line.winner,name==='automatic'?who:1-who);
    } else {
      assert.match(actual.first.key,/^skill:/,name);
      assert.ok(!actual.probe?.preferEnd,name);
    }
    if (['hand','dice','burst'].includes(name)) {
      assert.deepEqual(await play(who,c,'bot',true),actual);
      assert.deepEqual(await ai.probeInitiative(exposeState(who,position(who,c,true)),who,data),line);
    }
    if (name==='immediate') { assert.equal(actual.winner,who); assert.equal(actual.roll,null); }
    if (name==='last') { assert.equal(line.roll,null); assert.equal(line.free,null); assert.ok(line.terminal); }
    if (name==='short' || name==='tooHigh') { assert.equal(line.lethalSkill,null); }
    if (name==='safeAttack') { assert.ok(actual.probe.attacks.some(a=>!a.terminal)); }
  }
}
for (const who of [0,1]) {
  const s=position(who,{});
  const view=exposeState(who,s);
  assert.deepEqual(await ai.probeInitiative(view,1-who,data),{status:'unknown'});
  s.players[who].supports.push(createCardEntity(s,322025));
  assert.deepEqual(await ai.probeInitiative(exposeState(who,s),who,data),{status:'unknown'});
}
console.log(JSON.stringify({rules:CURRENT_VERSION,rows}));
