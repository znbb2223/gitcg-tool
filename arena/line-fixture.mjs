import assert from 'node:assert/strict';
import {Game,createCardEntity,createRpcResponse} from '@gi-tcg/core';
import * as ai from '@gi-tcg/ai';
import {data,setup} from './end-fixture.mjs';

export async function play(who,c,mode='bot',perturb=false) {
  const s=setup(who,{lead:c.lead,solo:true,hp:2,oppHp:c.oppHp??6,dice:c.dice,ended:false,enemy:c.enemy});
  const me=s.players[who],enemy=s.players[1-who];
  enemy.characters[0].variables.aura=c.aura??0;
  me.characters[0].variables.energy=c.energy??3;
  me.hands=c.hand.map(id=>createCardEntity(s,id));
  enemy.hands=enemy.pile.splice(0,2);
  enemy.dice=[4,4,4];
  if (perturb) {
    me.pile.reverse();
    enemy.hands=enemy.pile.splice(0,2,...enemy.hands);
    enemy.dice.fill(8);
    enemy.pile.reverse();
    s.iterators={random:64001,id:-777777};
  }
  const moves=[];
  const bot=ai.createAi({who,data,seed:64,blunderRate:0});
  const game=new Game(s,{resumeAtActionRequest:true,stopBeforeAction:t=>(!c.counter && t.currentTurn!==who) || moves.length>=8});
  game.players[1-who].io=c.counter?ai.createAi({who:1-who,data,seed:65,blunderRate:0}):
    {notify:()=>{},rpc:async req=>ai.fastReply(req,'end',()=>0.5)};
  game.players[who].io={notify:bot.notify,rpc:async req=>{
    const body=req.request;
    if (body.$case!=='action') { return ai.fastReply(req,null,()=>0.5); }
    const options=body.value.action;
    const p=game.state.players[who];
    let reply;
    if (Array.isArray(mode) && moves.length<mode.length) {
      const i=options.findIndex(a=>ai.isPayable(a) && a.action.$case==='playCard' && a.action.value.cardDefinitionId===mode[moves.length]);
      assert.ok(i>=0,`unpayable ${mode[moves.length]}`);
      reply=createRpcResponse('action',{chosenActionIndex:i,usedDice:options[i].autoSelectedDice});
    } else if (!moves.length && !Array.isArray(mode) && mode!=='bot') {
      const id=p.hands[c.slot??0].id;
      const i=options.findIndex(a=>ai.isPayable(a) && (mode==='play'?
        a.action.$case==='playCard' && a.action.value.cardId===id:
        a.action.$case==='elementalTuning' && a.action.value.removedCardId===id));
      assert.ok(i>=0,`${mode} ${id}`);
      reply=createRpcResponse('action',{chosenActionIndex:i,usedDice:options[i].autoSelectedDice});
    } else { reply=await bot.rpc(req); }
    const {chosenActionIndex,usedDice}=reply.response.value;
    const a=options[chosenActionIndex],act=a.action;
    assert.ok(ai.isPayable(a));
    const card=act.$case==='elementalTuning'?p.hands.find(e=>e.id===act.value.removedCardId).definition.id:act.value.cardDefinitionId;
    moves.push({key:ai.actionKey(a),kind:act.$case,card,skill:act.value.skillDefinitionId,paid:usedDice,
      hand:p.hands.map(e=>e.definition.id),dice:p.dice,energy:p.characters[0].variables.energy});
    return reply;
  }};
  const winner=await ai.playChecked(game);
  const after=game.state.players[who];
  assert.ok(moves.length<8);
  return {moves,winner,kept:after.hands.map(e=>e.definition.id),left:after.dice,
    hp:game.state.players[1-who].characters[0].variables.health,
    ...(c.counter?{ownHp:after.characters[0].variables.health,energy:after.characters[0].variables.energy}:{})};
}
