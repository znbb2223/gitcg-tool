import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {staticDecode,staticEncode} from '../packages/assets-manager/src/sharing.ts';
import {deckKey,lineupKey} from '../packages/ai/src/deck-identity.ts';
import {rankedPool,poolOf} from '../packages/ai/src/pools.ts';

const catalog = JSON.parse(readFileSync('packages/standalone/public/data/deck-library.json','utf8'));
assert.equal(catalog.version,'7.3.0');
assert.equal(catalog.totalGames,0);
const pools = ['train','probe','holdout'];
const keys = new Set(), known = new Set(), counts = {}, digests = {};
const decode = code => {
  const deck = staticDecode(code,{requireComplete:true});
  return deckKey(deck.characters,deck.cards);
};
const slots = [];
let bili = 0;
for (const pool of pools) {
  const entries = rankedPool(catalog.decks,pool);
  const ordered = entries.map(e=>e.key);
  assert.deepEqual(rankedPool([...catalog.decks].reverse(),pool).map(e=>e.key),ordered);
  digests[pool] = createHash('sha256').update(JSON.stringify(ordered)).digest('hex');
  counts[pool] = entries.length;
  let previous;
  for (const {row,key,rank,time} of entries) {
    const {chars,cards,code} = row;
    assert.ok(!keys.has(key) && poolOf(key)===pool);
    keys.add(key);
    if (previous) { assert.ok(rank>previous.rank || (rank===previous.rank && time<=previous.time)); }
    previous = {rank,time};
    if (row.bili?.length) {
      assert.equal(rank,0);
      assert.equal(time,Math.max(...row.bili.map(x=>x.ts)));
      bili++;
    }
    const reversed = staticEncode({characters:chars,cards:[...cards].reverse()});
    const offset = Buffer.from(reversed,'base64').map(x=>(x+7)%256).toString('base64');
    for (const variant of [code,reversed,offset]) { assert.equal(decode(variant),key); }
    assert.notEqual(deckKey([...chars].reverse(),cards),key);
    const different = cards.find(c=>c!==cards[0]);
    assert.ok(different);
    assert.notEqual(deckKey(chars,[different,...cards.slice(1)]),key);
    if (pool==='holdout') { slots.push(lineupKey(chars)); }
    else { known.add(lineupKey(chars)); }
  }
}
assert.equal(keys.size,catalog.decks.length);
assert.equal(bili,119);
assert.deepEqual(counts,{train:3947,probe:464,holdout:501});
const unseen = slots.filter(team=>!known.has(team));
assert.deepEqual([unseen.length,new Set(unseen).size],[257,255]);
console.log(JSON.stringify({rules:catalog.version,keys:keys.size,bili,counts,digests,
  unseen:{decks:unseen.length,teams:new Set(unseen).size},variants:keys.size*3}));
