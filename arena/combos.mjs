import assert from 'node:assert/strict';
import getData from '@gi-tcg/data';
import {Game,CURRENT_VERSION,createCardEntity,EntryStatus,Aura} from '@gi-tcg/core';
import {createAi,playChecked} from '@gi-tcg/ai';
const data=getData(CURRENT_VERSION);
const tests=[
  ['charge',{energy:2,dice:[3,3,3,3,2,2],hand:[332008]},8,0],
  ['transfer',{energy:1,dice:[3,3,3,3,2],hand:[332009],donors:true},8,0],
  ['short',{energy:2,dice:[3,3,3,2],hand:[332008]},3,3],
  ['save burst',{energy:3,dice:[3,3,3,3],hp:3},3,3],
  ['tune burst',{energy:3,dice:[3,3,3,2],hand:[332005]},8,0],
  ['double tune',{energy:3,dice:[3,3,2,2],hand:[332005,332005]},8,0],
  ['melt',{dice:[3,3,2],hand:[332005],aura:Aura.Cryo},5,1],
  ['no discard',{dice:[3,3,2],hand:[332005],hp:2},2,1],
  ['no energy',{energy:1,dice:[3,3,3,2],hand:[332005]},3,2],
  ['no spare dice',{energy:2,dice:[3,3,3,3,2],hand:[332008]},3,3],
  ['direct melt',{energy:2,dice:[3,3,3,3,2,2],hand:[332008],hp:5,aura:Aura.Cryo},5,3],
];
for(const who of [0,1]){
  for(const [name,{energy=0,dice,hand=[],aura=0,hp=10,donors=false},damage,remaining] of tests){
    const cards=Array.from({length:15},(_,i)=>332001+i).flatMap(id=>[id,id]);
    const s=Game.createInitialState({data,randomSeed:54,decks:[0,1].map(()=>({characters:[1301,1101,1201],cards,noShuffle:true}))});
    Object.assign(s,{phase:'action',roundNumber:2,prevPhase:'action',currentTurn:who});
    for(const p of s.players){
      p.activeCharacterId=p.characters[0].id;
      for(const c of p.characters){c.entryStatus=EntryStatus.Settled;}
      p.dice=[3,3,3];
    }
    const me=s.players[who];me.dice=[...dice];me.characters[0].variables.energy=energy;
    if(donors){for(const c of me.characters.slice(1)){c.variables.energy=1;}}
    me.hands=hand.map(id=>createCardEntity(s,id));
    Object.assign(s.players[1-who].characters[0].variables,{health:hp,aura});
    const moves=[];
    const game=new Game(s,{resumeAtActionRequest:true,stopBeforeAction:st=>st.currentTurn!==who||moves.length>=4});
    game.players[1-who].io=createAi({who:1-who,data,seed:54});
    const bot=createAi({who,data,seed:54});
    game.players[who].io={notify:bot.notify,rpc:async req=>{
      const reply=await bot.rpc(req);
      if(req.request.$case==='action'){
        const act=req.request.value.action[reply.response.value.chosenActionIndex].action;
        moves.push(act.value.skillDefinitionId??act.value.cardDefinitionId??act.$case);
      }
      return reply;
    }};
    await playChecked(game);
    const actual=[hp-game.state.players[1-who].characters[0].variables.health,game.state.players[who].characters[0].variables.energy];
    const passed=actual[0]===damage && actual[1]===remaining && (name!=='no discard'||game.state.players[who].hands.length===1);
    console.log(passed?'PASS':'FAIL',who,name,moves,actual);
    if(!passed){process.exitCode=1;}
    assert.ok(moves.length>0);
  }
}
