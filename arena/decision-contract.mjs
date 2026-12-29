import assert from 'node:assert/strict';
import { deckKey } from '../packages/ai/src/deck-identity.ts';
import { poolOf } from '../packages/ai/src/pools.ts';

// Pure validator for future records. No collector, persistence or model calls.
function fields(object, names) {
  assert.deepEqual(Object.keys(object).sort(),names.split(' ').sort());
}
function integer(n,min=0) { assert.ok(Number.isSafeInteger(n) && n>=min); }
function amounts(list,max) {
  assert.ok(Array.isArray(list));
  for(const n of list){ integer(n,1); assert.ok(n<=max); }
}
export function validateDecision(row) {
  fields(row,'version match step seat view actions chosen label');
  assert.equal(row.version,1);
  const {match,view,actions,label}=row;
  fields(match,'id rules engine policy source partition decks first winner status seed information');
  for(const text of [match.id,match.rules,match.engine,match.policy]) { assert.match(text,/\S/); }
  assert.equal(match.status,'complete');
  assert.equal(match.information,'fair');
  assert.ok(['human-human','human-ai','ai-ai','evaluation'].includes(match.source));
  assert.ok([0,1,null].includes(match.winner));
  assert.ok([0,1].includes(match.first) && [0,1].includes(row.seat));
  integer(match.seed);integer(row.step);
  assert.equal(match.decks.length,2);
  for(const deck of match.decks){
    fields(deck,'characters cards');
    const key=deckKey(deck.characters,deck.cards);
    assert.ok(key);assert.equal(poolOf(key),match.partition);
  }
  if(match.source==='evaluation'){assert.notEqual(match.partition,'train');}
  // Only view and actions are input. Decks, future outcome and teacher stay outside.
  fields(view,'round dice hand enemyDiceCount enemyHandCount board');
  integer(view.round,1);integer(view.enemyDiceCount);integer(view.enemyHandCount);
  amounts(view.dice,8);amounts(view.hand,Number.MAX_SAFE_INTEGER);
  assert.equal(view.board.length,2);
  for(const team of view.board){
    assert.ok(Array.isArray(team) && team.length>0);
    for(const c of team){
      fields(c,'id health energy aura active');
      integer(c.id,1);integer(c.health);integer(c.energy);integer(c.aura);
      assert.equal(typeof c.active,'boolean');
    }
    assert.equal(team.filter(c=>c.active).length,1);
  }
  const keys=new Set();
  for(const a of actions){
    fields(a,'key dice');assert.match(a.key,/^(end|(?:skill|card|switch|tune):-?\d+(?::-?\d+(?:,-?\d+)*)?:?)$/);
    assert.ok(!keys.has(a.key));keys.add(a.key);
    amounts(a.dice,8);
    const left=[...view.dice];
    for(const die of a.dice){const i=left.indexOf(die);assert.ok(i>=0);left.splice(i,1);}
    if(a.key==='end'){assert.equal(a.dice.length,0);}
  }
  assert.ok(keys.has(row.chosen));
  if(label!==null){
    fields(label,'teacher worlds depth scores');assert.match(label.teacher,/\S/);
    integer(label.worlds,1);integer(label.depth,1);
    assert.ok(Array.isArray(label.scores) && label.scores.length>0);
    const tested=new Set();
    for(const score of label.scores){
      fields(score,'key wins losses draws cutoffs average');
      assert.ok(keys.has(score.key) && !tested.has(score.key));tested.add(score.key);
      const counts=[score.wins,score.losses,score.draws,score.cutoffs];
      counts.forEach(n=>integer(n));assert.equal(counts.reduce((x,y)=>x+y),label.worlds);
      assert.ok(Number.isFinite(score.average) && Math.abs(score.average)<=1);
      assert.ok(Math.abs(score.average*label.worlds-score.wins+score.losses)<=score.cutoffs+1e-8);
    }
    assert.ok(tested.has(row.chosen));
  }
  return {view,actions};
}
