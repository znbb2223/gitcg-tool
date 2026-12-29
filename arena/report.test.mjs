import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {markdown,report} from './report.mjs';

const load = (name,round=55) => JSON.parse(readFileSync(
  `${process.env.AI_FIXTURES || 'arena/fixtures'}/r${round}/${name}.json`,'utf8'));
const ab = () => load('180-current');
const row = (...inputs) => report(inputs).comparisons[0];
const hex = n => n.toString(16).padStart(64,'0');

test('R55: independent comparisons, no fabricated metrics or one-block CI', () => {
  const result = report([load('current-current'),ab(),load('r46-current')]);
  assert.equal(result.comparisons.length,3);
  assert.equal(result.timing,null);
  assert.match(markdown(result),/样本不足/);
  for (const {estimate,byArm,blocks} of result.comparisons) {
    assert.equal(estimate.n,1);
    assert.equal(estimate.ci95,null);
    assert.equal(estimate.mean,0);
    assert.equal(byArm[0].byLineup,null);
    assert.equal(byArm[0].candidates,null);
    assert.deepEqual(blocks[0].pairs.map(p => p.delta),[0,0]);
  }
});

test('A/A requires trace, result and policy symmetry', () => {
  for (const mutate of [g => g.trace=hex(9), g => g.winner=0, g => g.policies[0]='180']) {
    const input = load('current-current');
    mutate(input.pairs[0][0]);
    assert.throws(() => row(input),/A\/A|policy/);
  }
});

test('score by actual policy seat, not array order or cached totals; A/B reversal', () => {
  const input = ab();
  input.pairs.flat().forEach((g,i) => { g.winner = [0,1,null,0][i]; });
  input.pairs[1].reverse();
  input.pairs.reverse();
  const {blocks,byArm,estimate} = row(input);
  assert.deepEqual(blocks[0].pairs.map(p => p.delta),[1,-0.5]);
  assert.equal(estimate.mean,0.25);
  assert.equal(byArm[0].asFirst.points,1);
  assert.equal(byArm[0].asSecond.points,1.5);
  assert.deepEqual(byArm[0].bySeat.map(t => t.points),[1.5,1]);
  input.arms.reverse();
  assert.equal(row(input).estimate.mean,-0.25);
  assert.deepEqual(row(input).byArm,byArm.reverse());
});

test('draws count for both arms and never as losses', () => {
  const input = ab();
  for (const g of input.pairs.flat()) { g.winner = null; }
  const {estimate,byArm} = row(input);
  assert.equal(estimate.mean,0);
  for (const arm of byArm) {
    assert.deepEqual([arm.wins,arm.draws,arm.losses,arm.points],[0,4,0,2]);
  }
});

test('incomplete games, pairs and entire scheduled blocks never enter scoring', () => {
  const half = ab();
  half.pairs[0].pop();
  assert.equal(row(half).audit.missingPairs,1);
  assert.equal(row(half).audit.discardedGames,3);
  assert.equal(row(half).estimate.mean,null);
  half.pairs.shift();
  assert.equal(row(half).audit.missing,1);
  assert.equal(row(half).audit.observedGames,2);
  const planned = load('180-current',56);
  planned.plannedBlocks = 2;
  assert.equal(row(planned).audit.missingPairs,2);
  assert.equal(row(planned).estimate.n,1);
});

test('exclude failed mirrors and unbalanced blocks, count unique failed games separately', () => {
  for (const category of ['illegal','payment','timeout','engine','io','aborted']) {
    const input = ab();
    Object.assign(input.pairs[1][0],{status:'excluded',category});
    const {audit,byArm,estimate,blocks} = row(input,input);
    assert.equal(audit.errors[category],1);
    assert.equal(audit.excludedPairs,1);
    assert.equal(audit.errorRate,0.25);
    assert.equal(audit.excluded,1);
    assert.equal(audit.scoredGames,0);
    assert.equal(byArm[0].games,0);
    assert.equal(estimate.n,0);
    assert.equal(blocks[0].pairs[0].delta,0);
    assert.equal(blocks[0].pairs[1].delta,null);
  }
});

test('reject mixed provenance, invalid mirrors, inconsistent openings and conflicting duplicates', () => {
  for (const mutate of [
    x => x.pool='holdout', x => x.search=true, x => x.blunderRate=0.1,
    x => x.arms[0].source=hex(7), x => x.pairs[1][0].rules='v7.2.0',
    x => x.pairs[0][0].engine='unknown', x => x.pairs[0][0].actualFirst=1,
    x => x.pairs[1][0].policies.reverse(), x => x.pairs[0][0].winner=-1,
    x => x.pairs[0][0].fingerprints.reverse(), x => x.pairs[0][1].seed++,
    x => x.pairs[1].forEach(g => { g.opening=hex(12); }),
    x => x.pairs[1][0].trace=hex(34), x => x.pairs.push(x.pairs[0]),
  ]) {
    const input = ab();
    mutate(input);
    assert.throws(() => row(ab(),input));
  }
  assert.throws(() => row(ab(),load('180-current',56)),/mixed schema/);
});

test('100 synthetic blocks: interval uses n=100, not 200 pairs or 400 games', () => {
  const data = ab();
  data.pairs = Array.from({length:100},(_,index) => {
    const pairs = structuredClone(data.pairs);
    for (const g of pairs.flat()) {
      Object.assign(g,{index,seed:55001+index,opening:hex(300+index),
        fingerprints:[hex(index*2),hex(index*2+1)],winner:index<60 ? g.policies.indexOf('180') : g.policies.indexOf('current')});
    }
    return pairs;
  }).flat();
  const {estimate,audit} = row(data,data);
  assert.equal(audit.duplicates,200);
  assert.equal(audit.scoredGames,400);
  assert.equal(estimate.n,100);
  assert.equal(estimate.mean,0.2);
  assert.deepEqual(estimate.ci95.map(v => v.toFixed(5)),['-0.07162','0.47162']);
  data.arms.reverse();
  assert.deepEqual(row(data).estimate.ci95,estimate.ci95.reverse().map(v => -v));
  data.pairs.slice(2,4).flat().forEach(g => { g.fingerprints[0]=hex(0); });
  assert.throws(() => row(data),/reused probe deck/);
});

test('two real blocks: re-import reversed comparison once; suppress CI for related teams', () => {
  const input = load('two-blocks',56);
  const {estimate,audit,byArm} = row(input,load('reversed',56));
  assert.equal(audit.duplicates,2);
  assert.equal(estimate.n,2);
  assert.deepEqual(estimate.ci95,[-1,1]);
  assert.equal(byArm[0].games,8);
  assert.equal(byArm[1].asFirst.games,4);
  for (const g of input.pairs.slice(2).flat()) { g.lineups[1] = [...input.pairs[0][0].lineups[0]].reverse(); }
  assert.equal(row(input).estimate.ci95,null);
  assert.match(markdown(report([input])),/可能相关/);
});

test('pooled p50/p95 nearest ranks match independent expansion by seat, stage and RPC', () => {
  const input = load('180-current',56);
  const {timing,comparisons} = report([input]);
  for (const [i,arm] of comparisons[0].byArm.entries()) {
    const samples = {};
    let candidates = 0;
    input.pairs.flat().forEach((g,j) => {
      const who = g.policies.indexOf(arm.name);
      candidates += Object.values(g.candidates[who]).reduce((s,n) => s+n,0);
      for (const [label,bins] of Object.entries(input.timingUs.flat()[j][who])) {
        for (const kind of ['all',...label.split(':')]) {
          for (const [us,n] of bins) { (samples[kind] ??= []).push(...Array(n).fill(us/1000)); }
        }
      }
    });
    assert.equal(candidates,arm.candidates.all);
    for (const [kind,x] of Object.entries(samples)) {
      x.sort((a,b) => a-b);
      assert.equal(arm.rpc[kind],x.length);
      assert.deepEqual(timing[0][i][kind],{n:x.length,p50Ms:x[Math.ceil(x.length/2)-1],p95Ms:x[Math.ceil(x.length*95/100)-1]});
    }
  }
});

test('cross-process determinism excludes time, rejects malformed telemetry', () => {
  const input = load('180-current',56);
  const repeat = load('repeat',56);
  const {timing,digest} = report([input]);
  assert.equal(report([repeat]).digest,digest);
  assert.notDeepEqual(report([repeat]).timing,timing);
  assert.deepEqual(report([input,repeat]).timing,timing);
  Object.values(input.timingUs[0][0][0])[0][0][1]++;
  assert.throws(() => row(input),/timing count/);
  repeat.pairs[0][0].candidates[0].early = -1;
  assert.throws(() => row(repeat),/candidate count/);
});

test('R56 adds metadata only; no change to R55 game traces or original referee', () => {
  for (const name of ['current-current','180-current','r46-current']) {
    const {timingUs,plannedBlocks,...input} = load(name,56);
    assert.equal(plannedBlocks,1);
    assert.equal(timingUs.length,2);
    input.pairs = input.pairs.map(pair => pair.map(({rpc,candidates,lineups,...game}) => game));
    assert.deepEqual({...input,schema:1},load(name));
  }
  assert.deepEqual(load('main',56),load('main'));
});

test('CLI fails closed for missing and excluded games while retaining diagnostics', () => {
  const run = input => spawnSync(process.execPath,['arena/report.mjs','-'],{
    cwd:new URL('..',import.meta.url),input:JSON.stringify(input),encoding:'utf8'});
  const input = load('180-current',56);
  assert.equal(run(input).status,0);
  input.pairs.pop();
  input.timingUs.pop();
  const partial = run(input);
  assert.equal(partial.status,1);
  assert.equal(JSON.parse(partial.stdout).comparisons[0].audit.missing,1);
  input.pairs[0].forEach(g => { Object.assign(g,{status:'excluded',category:'io'}); });
  input.timingUs[0] = [null,null];
  const failed = run(input);
  assert.equal(failed.status,1);
  assert.equal(JSON.parse(failed.stdout).comparisons[0].audit.errorRate,1);
});
