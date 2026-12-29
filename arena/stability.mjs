import assert from 'node:assert/strict';
import {getEventListeners} from 'node:events';
import {createAi} from '@gi-tcg/ai';
import {play,tally} from './main.mjs';
import {faultCounts} from './faults.mjs';

const faults = [
  ['invalid','illegal'],['badPayment','payment'],['throw','io'],
  ['timeout','timeout'],['engineFault','engine'],
];
const pairs = [];
for (const [i,[policy,category]] of faults.entries()) {
  const pair = [];
  for (const seat of [0,1]) {
    const policies = seat ? ['heur',policy] : [policy,'heur'];
    const game = await play(57100+i,0,policies,0);
    assert.equal(game.status,'excluded');
    assert.equal(game.category,category);
    assert.ok(!('winner' in game));
    if (category !== 'engine') { assert.equal(game.seat,seat); }
    pair.push(game);
  }
  pairs.push(pair);
}

// Stop an actual pending RPC on each side. A late reply must not be counted,
// nor should the engine's IO forfeit be interpreted as a legitimate win.
const interrupted = [];
for (const seat of [0,1]) {
  const ctl = new AbortController();
  const pending = Promise.withResolvers();
  let actions = 0;
  const versions = new Map([['current',createAi],['r56',options => {
    const bot = createAi(options);
    return {notify:bot.notify,rpc:async req => {
      if (req.request.$case !== 'action') { return bot.rpc(req); }
      actions++;
      setImmediate(() => ctl.abort());
      return pending.promise;
    }};
  }]]);
  const policies = seat ? ['current','r56'] : ['r56','current'];
  const game = await play(57200,0,policies,0,versions,null,ctl.signal);
  assert.equal(actions,1);
  assert.equal(game.status,'excluded');
  assert.equal(game.category,'aborted');
  assert.equal(getEventListeners(ctl.signal,'abort').length,0);
  pending.reject(new Error('late RPC result'));
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(!('winner' in game));
  assert.deepEqual(await play(57200,0,policies,0,versions,null,ctl.signal),game);
  assert.equal(actions,1);
  interrupted.push(game);
}
pairs.push(interrupted);
const excluded = tally(pairs);
assert.equal(excluded.games,0);
assert.equal(excluded.excludedPairs,pairs.length);
assert.deepEqual(excluded.errors,Object.fromEntries(Object.keys(faultCounts()).map(k => [k,2])));

const first = await play(57300,0,['heur','heur']);
const repeat = await play(57300,0,['heur','heur']);
assert.equal(first.status,'ok');
assert.deepEqual(first,repeat);
assert.throws(() => tally([[first,repeat].map(g => ({...g,actualFirst:1}))]),/starting seat/);
const draw = {...first,winner:null};
const mixed = tally([...pairs,[draw,{...repeat,winner:0}]]);
assert.deepEqual([mixed.pairs,mixed.excludedPairs,mixed.games,mixed.draws],[1,6,2,1]);
assert.deepEqual(mixed.byArm.map(a => [a.games,a.wins,a.losses,a.draws]),[[2,0,1,1],[2,1,0,1]]);
console.log(JSON.stringify({excluded,mixed,recovered:first.trace,lateReplies:2,preCancelled:2}));
