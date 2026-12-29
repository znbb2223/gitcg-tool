import assert from 'node:assert/strict';
import {Game} from '@gi-tcg/core';
import * as ai from '@gi-tcg/ai';
import {data} from './end-fixture.mjs';
const cases={fire:[1301,213011],ice:[1103,211031],water:[1201,212011],sameColor:[1301,213011],cheap:[1302,0]};
async function run(who,name,flip=false){
  const [owner,talent]=cases[name];
  const team=[name==='sameColor'?1302:1401,1101,owner];
  const hand=talent?[talent,332001,332004,talent,332005]:[332001,332004,332005,332006,332008];
  const fill=Array.from({length:12},(_,i)=>332006+i).flatMap(id=>[id,id]);
  const decks=[0,1].map(i=>({noShuffle:true,characters:i===who?team:[1301,1103,1201],cards:i===who?[...hand,332003,...fill]:[332001,332001,332002,332002,332003,332003,...fill]}));
  if(flip){decks[1-who].cards.reverse();}
  const s=Game.createInitialState({data,decks,randomSeed:65});
  s.currentTurn=who;
  const bot=ai.createAi({who,data,seed:65,blunderRate:0});
  const row={name,who};
  const game=new Game(s,{stopBeforeAction:()=>!!row.action});
  for(const i of [0,1]){
    game.players[i].config.alwaysOmni=true;
    game.players[i].io={notify:i===who?bot.notify:()=>{},rpc:async req=>{
      const body=req.request,p=game.state.players[i];
      if(i!==who){return ai.fastReply(req,'end',()=>0.5);}
      if(body.$case==='action'){
        const options=body.value.action;
        const j=options.findIndex(a=>ai.isPayable(a) && (talent?a.action.$case==='playCard' && a.action.value.cardDefinitionId===talent:a.action.$case==='useSkill'));
        assert.ok(j>=0,JSON.stringify([row,p.dice,options.map(a=>[ai.actionKey(a),a.validity])]));
        const reply=await bot.rpc(req),choice=reply.response.value;
        const a=options[choice.chosenActionIndex];
        if(talent){assert.equal(choice.chosenActionIndex,j);}
        else{assert.equal(a.action.$case,'useSkill');}
        row.action=ai.actionKey(a);row.paid=choice.usedDice;
        return reply;
      }
      const r=await bot.rpc(req);
      if(body.$case==='switchHands'){
        row.removed=r.response.value.removedHandIds.map(id=>p.hands.findIndex(c=>c.id===id));
      }
      if(body.$case==='chooseActive'){
        row.lead=p.characters.find(c=>c.id===r.response.value.activeCharacterId).definition.id;
        row.kept=p.hands.map(c=>c.definition.id);
      }
      return r;
    }};
  }
  await ai.playChecked(game);
  const p=game.state.players[who],ch=p.characters.find(c=>c.id===p.activeCharacterId);
  row.equipped=ch.entities.map(e=>e.definition.id);row.energy=ch.variables.energy;
  row.hp=game.state.players[1-who].characters.map(c=>c.variables.health);
  return row;
}
const rows=[];
for(const [name,[owner,talent]] of Object.entries(cases)){
  for(const who of [0,1]){
    const r=await run(who,name);
    assert.deepEqual(await run(who,name,true),r);
    assert.deepEqual(r.removed,talent?[3]:[]);
    assert.equal(r.lead,talent?owner:1101);
    if(talent){
      assert.equal(r.kept.filter(id=>id===talent).length,1);
      assert.deepEqual(r.equipped,[talent]);
      assert.equal(r.hp[0],name==='water'?9:7);
      assert.equal(r.energy,1);
      assert.deepEqual(r.paid,[8,8,8]);
    }
    rows.push(r);
  }
}
console.log(JSON.stringify(rows));
