import assert from 'node:assert/strict';
import {Game,CURRENT_VERSION,createCardEntity,createRpcResponse,createRpcRequest,exposeState} from '@gi-tcg/core';
import * as ai from '@gi-tcg/ai';
import {data,setup} from './end-fixture.mjs';

const cases={
  burst:{round:true},exact:{round:true,oppHp:8},low:{round:true,oppHp:4,hp:1},
  aligned:{round:true,draw:[322001,322001]},
  talent:{round:true,draw:[211011,211011]},
  triple:{dice:[3,1,2,4,5],hand:[332005,332005,332006]},
  omniThree:{dice:[8,2,4,5],hand:[332005,332005,332006]},
  four:{dice:[1,2,4,5],hand:[332005,332005,332006,332006]},
  one:{dice:[3,3,8,1],hand:[332005]},
  two:{dice:[3,8,1,2],hand:[332005,332005]},
  direct:{dice:[3,3,3,8,2],hand:[332005,332005]},
  cheaper:{dice:[3,3,3,1],hand:[332005],oppHp:3},
  shortCards:{dice:[3,1,2,4],hand:[332005,332005]},
  shortDice:{dice:[3,8,1],hand:[332005,332005]},
  shortEnergy:{dice:[3,3,8,1],hand:[332005],energy:2},
  keepLegend:{dice:[3,1,2,4],hand:[332005,332005,330001]},
  spare:{dice:[3,1,2,4],hand:[330001,332005,332005,332006]},
  noFinish:{dice:[3,1,2,4],hand:[332005,332005,332006],oppHp:9},
  cryo:{lead:1104,dice:[3,2,4],hand:[332005,332005,332006]},
  electro:{lead:1403,dice:[4,2,3,5],hand:[332005,332005,332006],oppHp:4},
  geo:{lead:1602,dice:[8,1,2,3],hand:[332005,332005,332006],oppHp:4,energy:2},
};

function position(who,c,perturb=false) {
  const s=setup(who,{lead:c.lead,solo:true,hp:c.hp??2,oppHp:c.oppHp??6,dice:c.dice??[3,3,3],ended:false});
  const me=s.players[who],enemy=s.players[1-who];
  me.characters[0].variables.energy=c.energy??3;
  me.hands=(c.hand??[]).map(id=>createCardEntity(s,id));
  if (c.draw) { me.pile.splice(0,2,...c.draw.map(id=>createCardEntity(s,id))); }
  if (perturb) {
    me.pile=[...me.pile.slice(0,2),...me.pile.slice(2).reverse()];
    enemy.pile.reverse();
    if (!c.round) { s.iterators={random:61729,id:-977777}; }
  }
  return s;
}

async function play(who,c,reroll=true,perturb=false) {
  const s=position(who,c,perturb);
  const target=s.roundNumber+(c.round?1:0);
  const moves=[];
  let first,rolled,returned;
  const bot=ai.createAi({who,data,seed:62,blunderRate:0});
  const game=new Game(s,{resumeAtActionRequest:true,stopBeforeAction:t=>t.roundNumber>=target &&
    (t.currentTurn!==who || t.roundNumber>target || moves.length>=8)});
  for (const seat of [0,1]) {
    game.players[seat].io={notify:seat===who?bot.notify:()=>{},rpc:async req=>{
      const body=req.request;
      if (body.$case==='rerollDice') {
        if (seat!==who) { return createRpcResponse('rerollDice',{diceToReroll:[]}); }
        rolled=[...game.state.players[who].dice];
        const reply=reroll?await bot.rpc(req):createRpcResponse('rerollDice',{diceToReroll:[]});
        returned=reply.response.value.diceToReroll;
        return reply;
      }
      assert.equal(body.$case,'action');
      if (seat!==who) { return ai.fastReply(req,'end',()=>0.5); }
      const reply=await bot.rpc(req);
      const {chosenActionIndex,usedDice}=reply.response.value;
      const option=body.value.action[chosenActionIndex];
      assert.ok(ai.isPayable(option));
      const act=option.action,p=game.state.players[who];
      if (game.state.roundNumber<target) { first=ai.actionKey(option); return reply; }
      const discard=act.$case==='elementalTuning'?p.hands.find(e=>e.id===act.value.removedCardId).definition.id:null;
      moves.push({key:ai.actionKey(option),discard,paid:usedDice,dice:[...p.dice],hand:p.hands.map(e=>e.definition.id)});
      return reply;
    }};
  }
  const winner=await ai.playChecked(game);
  const p=game.state.players[who];
  return {first,rolled,returned,moves,winner,hp:game.state.players[1-who].characters[0].variables.health,
    left:p.dice,kept:p.hands.map(e=>e.definition.id),energy:p.characters[0].variables.energy};
}

async function rollChoice(who,dice,energy,turn,hidden=false) {
  const s=position(who,{hand:[322001,211011],dice,energy});
  Object.assign(s,{phase:'roll',currentTurn:turn});
  const enemy=s.players[1-who];
  enemy.hands=enemy.pile.splice(0,2);
  enemy.dice=[1,2,3,4,5,6,7,8];
  if (hidden) {
    enemy.dice.fill(8);
    enemy.hands=enemy.pile.splice(0,2,...enemy.hands);
    s.players[who].pile.reverse();
    s.iterators={random:75117,id:-900000};
  }
  const bot=ai.createAi({who,data});
  bot.notify({state:exposeState(who,s),mutation:[]});
  return (await bot.rpc(createRpcRequest('rerollDice',{}))).response.value.diceToReroll;
}

const rows=[];
for (const [name,c] of Object.entries(cases)) {
  for (const who of [0,1]) {
    const actual=await play(who,c);
    const hold=c.round?await play(who,c,false):undefined;
    rows.push({name,who,actual,hold});
    assert.deepEqual(await play(who,c,true,true),actual,`${name} hidden perturbation`);
    const {moves,kept,winner,energy}=actual;
    const tunes=moves.filter(m=>m.discard!==null);
    const target=c.lead?Math.floor(c.lead/100)%10:3;
    assert.equal(new Set(tunes.map(m=>m.key)).size,tunes.length);
    for (const [i,m] of moves.entries()) {
      const dice=[...m.dice];
      for (const d of m.paid) {
        assert.ok(dice.includes(d));
        dice.splice(dice.indexOf(d),1);
      }
      if (m.discard!==null) {
        assert.ok(m.paid.length===1 && ![8,target].includes(m.paid[0]));
        assert.notEqual(m.discard,330001);
        dice.push(target);
        const hand=[...m.hand];
        assert.ok(hand.includes(m.discard));
        hand.splice(hand.indexOf(m.discard),1);
        assert.deepEqual(moves[i+1].hand,hand);
      }
      assert.deepEqual(dice.sort(),[...(moves[i+1]?.dice??actual.left)].sort());
    }
    if (c.round) {
      assert.equal(actual.first,'end');
      assert.deepEqual(actual.returned,actual.rolled.filter(d=>d!==8 && d!==3));
      assert.equal(tunes.length,1);
      if (['burst','exact','low'].includes(name)) {
        assert.equal(hold.winner,who);
        assert.deepEqual(hold.moves.map(m=>m.key.split(':')[0]),['card','tune','skill']);
        assert.deepEqual(hold.moves[0].paid,[1,2]);
        assert.equal(hold.moves[1].discard,332001);
        assert.equal(hold.moves[2].key,'skill:13013:');
        assert.deepEqual(hold.moves[2].paid,[3,8,8,8]);
        assert.equal(hold.kept.length,0);
        assert.equal(kept.length,1);
      } else { assert.equal(hold.winner,null); }
      assert.equal(hold.first,'end');
      assert.equal(hold.returned.length,0);
      assert.deepEqual(hold.rolled,actual.rolled);
    }
    if (['shortCards','shortDice','shortEnergy','keepLegend','noFinish'].includes(name)) {
      assert.equal(winner,null,name);
      assert.equal(tunes.length,0,name);
      assert.deepEqual(kept,c.hand,name);
      continue;
    }
    assert.equal(winner,who,name);
    assert.equal(actual.hp,0);
    if (name==='cheaper') {
      assert.equal(moves[0].key,'skill:13012:');
      assert.deepEqual(kept,c.hand);
      continue;
    }
    const cost=c.lead===1104?3:4;
    const available=moves[0].dice.filter(d=>d===8 || d===target).length;
    assert.equal(tunes.length,Math.max(0,cost-available),name);
    assert.equal(moves.at(-1).key,`skill:${c.lead??1301}3:`);
    assert.equal(moves.at(-1).paid.length,cost);
    assert.ok(moves.at(-1).paid.every(d=>d===8 || d===target));
    assert.equal(energy,0);
    if (name==='spare') { assert.deepEqual(kept,[330001]); }
  }
}
const controls=[];
for (const who of [0,1]) {
  for (const [dice,energy,turn,expected] of [
    [[3,3,8,1,1,1,2,5],3,who,[1,1,1,2,5]],
    [[3,3,8,1,1,1,2,5],2,who,[2,5]],
    [[3,3,8,1,1,1,2,5],3,1-who,[2,5]],
    [[3,3,3,8,1,1,1,2],3,who,[2]],
  ]) {
    const returned=await rollChoice(who,dice,energy,turn);
    assert.deepEqual(returned,expected);
    assert.deepEqual(await rollChoice(who,dice,energy,turn,true),returned);
    controls.push({who,dice,energy,turn,returned});
  }
}
console.log(JSON.stringify({rules:CURRENT_VERSION,rows,controls}));
