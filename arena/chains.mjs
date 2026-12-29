import assert from 'node:assert/strict';
import {play} from './line-fixture.mjs';
const cases={
  chargeBoost:{hand:[332008,333002],dice:[3,3,3,3,1,2,4,5],energy:2,oppHp:10},
  convertBoost:{hand:[332001,333002],dice:[3,3,1,2,4,5],oppHp:10},
  convertCharge:{hand:[332001,332008],dice:[3,3,1,2,4,5],energy:2},
  convertSkill:{hand:[332001,333011],dice:[3,1,2,4,5],energy:0,oppHp:5},
  discountCharge:{hand:[333022,332008],dice:[3,3,1,2],energy:2},
  lastChance:{hand:[332001,333002,332005],dice:[3,1,1,2,4,5],oppHp:10,enemy:[114011]},
  reverse:{hand:[333002,332001],dice:[3,3,1,2,4,5],oppHp:10},
  meltRace:{hand:[332001,333011],dice:[3,1,2,4,5],energy:0,oppHp:7,aura:1},
  shortDice:{hand:[332001,333002],dice:[3,3,1,2,4],oppHp:10},
  shortEnergy:{hand:[332001,332008],dice:[3,3,1,2,4,5],energy:1},
};
const rows=[];
for(const [name,config] of Object.entries(cases)){
  const c={...config,counter:true};
  for(const who of [0,1]){
    const actual=await play(who,c);
    const forced=await play(who,c,name==='reverse'?[332001,333002]:c.hand.slice(0,2));
    const discard=await play(who,c,'discard');
    rows.push({name,who,actual,forced,discard});
    const short=name.startsWith('short');
    assert.equal(actual.winner,short?1-who:who,name);
    assert.equal(forced.winner,actual.winner);
    assert.equal(discard.winner,1-who);
    assert.equal(discard.ownHp,0);
    if(!short){
      assert.deepEqual(await play(who,c,'bot',true),actual);
      assert.equal(actual.hp,0);
      assert.equal(actual.ownHp,2);
      assert.deepEqual(actual.moves.slice(0,2).map(m=>m.kind),['playCard','playCard']);
      assert.deepEqual(actual.moves.slice(0,2).map(m=>m.card).sort(),c.hand.slice(0,2).sort());
      const skill=actual.moves.at(-1),basic=['convertSkill','meltRace'].includes(name);
      assert.equal(skill.skill,basic?13012:13013);
      assert.equal(skill.energy,basic?0:3);
      // A terminal hit stops the engine before post-skill energy gain.
      assert.equal(actual.energy,0,name);
      assert.equal(skill.paid.length,basic?3:name==='discountCharge'?2:4);
      if(name==='lastChance'){assert.equal(actual.moves[2].kind,'elementalTuning');}
    }
  }
}
console.log(JSON.stringify(rows));
