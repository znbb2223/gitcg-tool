import assert from 'node:assert/strict';
import {Game,Aura} from '@gi-tcg/core';
import * as ai from '@gi-tcg/ai';
import {data,setup} from './end-fixture.mjs';
const cases={plain:[1301,0],melt:[1301,Aura.Cryo],vapor:[1301,Aura.Hydro],overload:[1301,Aura.Electro],freeze:[1104,Aura.Hydro],conduct:[1104,Aura.Electro],swirl:[1501,Aura.Pyro],crystal:[1602,Aura.Pyro],burn:[1301,Aura.Dendro],charge:[1401,Aura.Hydro],bloom:[1201,Aura.Dendro],quicken:[1401,Aura.Dendro]};
async function run(who,name){
  const [lead,aura]=cases[name];
  const s=setup(who,{lead,hp:10,oppHp:10,dice:[8,8,8],ended:false});
  s.players[1-who].characters[0].variables.aura=aura;
  const bot=ai.createAi({who,data,seed:65,blunderRate:0});
  const row={name,who};
  const g=new Game(s,{resumeAtActionRequest:true,stopBeforeAction:()=>!!row.skill});
  g.players[1-who].io=ai.createAi({who:1-who,data});
  g.players[who].io={notify:bot.notify,rpc:async req=>{
    const reply=await bot.rpc(req),r=reply.response.value;
    const a=req.request.value.action[r.chosenActionIndex];
    assert.equal(a.action.$case,'useSkill');
    row.skill=a.action.value.skillDefinitionId;
    row.paid=r.usedDice;
    return reply;
  }};
  await ai.playChecked(g);
  const p=g.state.players[who],q=g.state.players[1-who];
  const ids=es=>es.map(e=>e.definition.id);
  row.damage=q.characters.map((c,i)=>s.players[1-who].characters[i].variables.health-c.variables.health);
  row.aura=q.characters.map(c=>c.variables.aura);
  row.status=ids(q.characters[0].entities);
  row.active=q.characters.findIndex(c=>c.id===q.activeCharacterId);
  row.team=ids(p.combatStatuses);row.summons=ids(p.summons);row.energy=p.characters[0].variables.energy;
  return row;
}
const rows=[];
const damage={plain:3,melt:5,vapor:5,overload:5,freeze:4,conduct:4,swirl:3,crystal:2,burn:4,charge:2,bloom:2,quicken:2};
for(const [name,[lead]] of Object.entries(cases)){
  for(const who of [0,1]){
    const r=await run(who,name);
    const splash=Number(['swirl','conduct','charge'].includes(name));
    assert.deepEqual(r.damage,[damage[name],splash,splash]);
    assert.deepEqual(r.aura,name==='plain'?[3,0,0]:name==='swirl'?[0,3,3]:[0,0,0]);
    assert.equal(r.active,name==='overload'?1:name==='swirl'?2:0);
    assert.deepEqual(r.status,name==='freeze'?[106]:[]);
    assert.deepEqual(r.team,({freeze:[111041],conduct:[111041],crystal:[111,116021],bloom:[116],quicken:[117]})[name]??[]);
    assert.deepEqual(r.summons,({burn:[115],charge:[114011],quicken:[114011],bloom:[112011]})[name]??[]);
    assert.equal(r.energy,1);assert.equal(r.skill,lead*10+2);assert.deepEqual(r.paid,[8,8,8]);
    rows.push(r);
  }
}
console.log(JSON.stringify(rows));
