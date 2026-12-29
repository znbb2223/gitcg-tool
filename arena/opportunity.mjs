import assert from 'node:assert/strict';
import {CURRENT_VERSION} from '@gi-tcg/core';
import {play} from './line-fixture.mjs';

const cases={
  convert:{dice:[3,1,2,4],hand:[332001,332005,332005]},
  reverse:{dice:[3,1,2,4],hand:[332005,332005,332001],slot:2},
  four:{dice:[1,2,4,5],hand:[332001,332005,332005,332006]},
  scarce:{dice:[3,1,2,4],hand:[332001,332005]},
  only:{dice:[3,3,1,2],hand:[332001]},
  omni:{dice:[3,8,1,2],hand:[332001,332005]},
  discount:{dice:[3,1,2,4],hand:[333022,332005,332005]},
  reduced:{dice:[3,3,1,2],hand:[333022]},
  normal:{dice:[3,1,2],hand:[333001,332005,332005],oppHp:3},
  skill:{dice:[3,3,3,1,2],hand:[333011,332005],oppHp:5,energy:1},
  burst:{dice:[3,3,3,3,1,2],hand:[333002,332005],oppHp:10},
  charge:{dice:[3,3,3,3,1,2],hand:[332008,332005],energy:2},
  chargeTune:{dice:[3,3,3,1,2,4],hand:[332008,332005],energy:2},
  cryo:{lead:1104,dice:[1,2,3],hand:[332001,332005]},
  geo:{lead:1602,dice:[6,1,2,4],hand:[332001,332005,332005],oppHp:4,energy:2},
  direct:{dice:[3,3,3,3,1,2],hand:[333002,332001]},
  easy:{dice:[3,1,2,4],hand:[332001,332005,332005],oppHp:2},
  noBenefit:{dice:[3,1,2,4],hand:[333005,332005,332005]},
  short:{dice:[3,1,2],hand:[332001,332005]},
  noCharge:{dice:[3,1,2,4],hand:[332001,332005],energy:1},
  insufficient:{dice:[3,1,2,4],hand:[332001]},
};

const rows=[];
for (const [name,c] of Object.entries(cases)) {
  for (const who of [0,1]) {
    const actual=await play(who,c);
    const forced=await play(who,c,'play');
    const discard=await play(who,c,'discard');
    rows.push({name,who,actual,forced,discard});
    assert.deepEqual(await play(who,c,'bot',true),actual,`${name} hidden perturbation`);
    if (['short','noCharge','insufficient'].includes(name)) {
      assert.equal(actual.winner,null);
      assert.equal(forced.winner,null);
      assert.deepEqual(actual.kept,c.hand);
      continue;
    }
    assert.equal(actual.winner,who,name);
    assert.equal(actual.hp,0);
    if (['direct','easy'].includes(name)) {
      assert.equal(actual.moves.length,1);
      assert.equal(actual.moves[0].kind,'useSkill');
      assert.deepEqual(actual.kept,c.hand);
      continue;
    }
    if (name==='noBenefit') {
      assert.equal(forced.winner,null);
      assert.equal(actual.moves.filter(m=>m.kind==='elementalTuning').length,3);
      continue;
    }
    assert.equal(actual.moves[0].kind,'playCard',name);
    assert.equal(actual.moves[0].card,name==='reverse'?332001:c.hand[0]);
    assert.equal(actual.moves.at(-1).kind,'useSkill');
    assert.equal(actual.moves.length,actual.moves[0].card===332001 && name==='four'?4:
      ['convert','reverse','scarce','discount','chargeTune','geo'].includes(name)?3:2,name);
    assert.equal(actual.kept.length,c.hand.length-actual.moves.length+1);
    assert.deepEqual(actual,forced,name);
    if (['scarce','only','reduced','skill','burst','charge','chargeTune'].includes(name)) {
      assert.equal(discard.winner,null,name);
    }
    if (['convert','four','discount','normal','omni','cryo','geo'].includes(name)) {
      assert.equal(discard.winner,who,name);
      assert.ok(actual.kept.length>discard.kept.length,name);
    }
    if (['discount','reduced'].includes(name)) {
      assert.equal(actual.moves.at(-1).paid.length,2);
      assert.equal(actual.left.length,2);
    }
    if (name==='only') {
      assert.deepEqual(actual.moves[0].paid,[1,2]);
      assert.deepEqual(actual.moves[1].paid,[3,3,8,8]);
    }
    if (name==='chargeTune') {
      assert.equal(actual.moves[1].energy,3);
      assert.equal(actual.moves[1].kind,'elementalTuning');
      assert.deepEqual(actual.moves[2].paid,[3,3,3,3]);
    }
  }
}
console.log(JSON.stringify({rules:CURRENT_VERSION,rows}));
