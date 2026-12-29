import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {faultCounts} from './faults.mjs';

const seats = [0, 1];
const hash = /^[0-9a-f]{64}$/;
const isHash = value => typeof value === 'string' && hash.test(value);
const key = JSON.stringify;
const digest = value => createHash('sha256').update(key(value)).digest('hex');
const phases = ['switchHands', 'chooseActive', 'rerollDice', 'action', 'selectCard', 'selectOption'];
const two = xs => Array.isArray(xs) && xs.length === 2;
const natural = x => Number.isSafeInteger(x) && x >= 0;
const count = () => ({games:0, wins:0, draws:0, losses:0, points:0});

function add(result, score) {
  result.games++;
  result[score === 1 ? 'wins' : score === 0 ? 'losses' : 'draws']++;
  result.points += score;
}

// Each independent unit contributes one bounded mean in [-1,1]. No normal
// approximation or zero-width interval when observed blocks are identical.
function estimate(blocks, measured) {
  const n = blocks.length;
  const mean = n ? blocks.reduce((s,b) => s + b.delta, 0) / n : null;
  const teams = new Set();
  let repeated = false;
  if (measured) {
    for (const block of blocks) {
      for (const team of new Set(block.lineups.map(ids => [...ids].sort((a,b) => a-b).join('-')))) {
        if (teams.has(team)) { repeated = true; }
        teams.add(team);
      }
    }
  }
  const radius = n >= 2 && !repeated ? Math.sqrt(2 * Math.log(40) / n) : null;
  return {n, mean, repeatedLineup:measured ? repeated : null, ci95:radius === null ? null :
    [Math.max(-1, mean - radius), Math.min(1, mean + radius)],
    status:n < 2 ? 'insufficient-blocks' : repeated ? 'correlated-lineups' : 'conditional-on-independence'};
}

// Timings are frequency tables, not a list of decisions. Pool frequencies
// before taking nearest ranks; averaging per-game percentiles is incorrect.
function percentiles(hist) {
  const bins = [...hist].sort(([a],[b]) => a-b);
  const n = bins.reduce((s,[,freq]) => s+freq, 0);
  function rank(p) {
    let left = Math.ceil(n*p/100);
    for (const [us,freq] of bins) {
      left -= freq;
      if (left <= 0) { return us/1000; }
    }
    return null;
  }
  return {n, p50Ms:rank(50), p95Ms:rank(95)};
}

function checkMetrics(game, timing) {
  assert.ok(two(game.lineups) && game.lineups.every(team => Array.isArray(team) &&
    team.length === 3 && new Set(team).size === 3 && team.every(x => natural(x) && x > 0)), 'lineups');
  assert.ok(two(game.rpc) && two(game.candidates) && two(timing), 'missing RPC metadata');
  let requests = 0;
  for (const seat of seats) {
    const counts = game.rpc[seat];
    const expected = Object.keys(counts).filter(k => k.endsWith(':action')).map(k => k.split(':')[0]);
    assert.deepEqual(Object.keys(game.candidates[seat]).sort(),expected.sort(),'candidate stages');
    for (const [stage,n] of Object.entries(game.candidates[seat])) {
      assert.ok(natural(n) && n >= counts[`${stage}:action`], 'candidate count');
    }
    assert.deepEqual(Object.keys(timing[seat]).sort(), Object.keys(counts).sort(), 'timing phases');
    for (const [label,n] of Object.entries(counts)) {
      const [stage,kind,...rest] = label.split(':');
      assert.ok(!rest.length && ['early','middle','late'].includes(stage) && phases.includes(kind) &&
        natural(n) && n > 0, 'phase count');
      const bins = timing[seat][label];
      assert.ok(Array.isArray(bins) && bins.every(bin => two(bin) && bin.every(natural) && bin[1] > 0), 'timing bins');
      assert.equal(bins.reduce((s,[,freq]) => s+freq, 0), n, 'timing count');
      requests += n;
    }
  }
  assert.equal(requests, game.requests, 'RPC total');
}

function normalizePair(pair, times, arms, context) {
  assert.ok(Array.isArray(pair) && (two(pair) || pair.length === 1), 'pair length');
  const {index, seed, opening, fingerprints, first, lineups} = pair[0];
  assert.ok(natural(index) && index < 232 && seed === 55001 + index, 'probe schedule');
  assert.ok(seats.includes(first) && isHash(opening) && two(fingerprints) &&
    fingerprints.every(isHash) && fingerprints[0] !== fingerprints[1], 'opening identity');
  const names = arms.map(a => a.name);
  const aa = names[0] === names[1];
  const games = pair.map((g,i) => {
    assert.equal(g.rules, context.rules, 'mixed rules');
    assert.equal(g.engine, context.engine, 'mixed engine');
    for (const field of ['index','seed','opening','fingerprints','first','lineups']) {
      assert.deepEqual(g[field], pair[0][field], field);
    }
    assert.ok(two(g.policies), 'policies');
    // Same-name A/A has no seat labels: compare emits AB then BA by contract.
    const seat = aa ? i : g.policies.indexOf(names[0]);
    assert.ok(seats.includes(seat) && g.policies[seat] === names[0] && g.policies[1-seat] === names[1], 'unknown policy');
    if (g.status === 'excluded') {
      assert.ok(typeof g.category === 'string' && Object.hasOwn(faultCounts(),g.category), 'failure category');
      return {seat, error:g.category, failedSeat:g.seat ?? null};
    }
    assert.equal(g.status, 'ok');
    assert.equal(g.actualFirst, first, 'actual first');
    assert.ok([0,1,null].includes(g.winner) && isHash(g.trace) && natural(g.rounds) && g.rounds > 0 &&
      natural(g.requests) && g.requests > 0, 'game result');
    if (context.schema === 2) { checkMetrics(g, times[i]); }
    else { assert.ok(!('rpc' in g || 'lineups' in g || 'candidates' in g), 'unexpected legacy metadata'); }
    const score = g.winner === null ? 0.5 : Number(g.winner === seat);
    return {seat, score, rounds:g.rounds, requests:g.requests, trace:g.trace,
      rpc:g.rpc, candidates:g.candidates, timing:times?.[i]};
  }).sort((a,b) => a.seat-b.seat);
  if (two(games)) { assert.notEqual(games[0].seat, games[1].seat, 'not mirrored'); }
  const errors = games.filter(g => g.error).map(g => g.error);
  const status = errors.length ? 'excluded' : two(games) ? 'complete' : 'missing';
  if (aa && status === 'complete') {
    assert.equal(games[0].trace, games[1].trace, 'A/A trace mismatch');
    assert.equal(games[0].score + games[1].score, 1, 'A/A result mismatch');
    for (const field of ['rounds','requests','rpc','candidates']) {
      assert.deepEqual(games[0][field], games[1][field], 'A/A metadata mismatch');
    }
  }
  const a = status === 'complete' ? games[0].score + games[1].score : null;
  const result = {first, actualFirst:status === 'complete' ? first : null, status, errors,
    a, b:a === null ? null : 2-a, delta:a === null ? null : a-1};
  return {identity:{index, seed, opening, fingerprints, lineups:lineups ?? null}, games, result,
    checksum:digest(games.map(({timing,...outcome}) => outcome))};
}

function summarize({arms, groups, duplicates}, measured) {
  const byArm = arms.map(arm => ({...arm, ...count(), bySeat:seats.map(count),
    asFirst:count(), asSecond:count(), byLineup:measured ? {} : null, rpc:measured ? {} : null,
    candidates:measured ? {all:0,early:0,middle:0,late:0} : null}));
  const hist = arms.map(() => new Map());
  const workload = {rounds:0, requests:0};
  const audit = {complete:0, missing:0, excluded:0, duplicates, missingPairs:0,
    excludedPairs:0, observedGames:0, failedGames:0, errors:faultCounts()};
  const blocks = [...groups.values()].sort((a,b) => a.index-b.index).map(({pairs,...identity}) => {
    const results = seats.map(first => {
      const pair = pairs[first];
      if (!pair || pair.games.length < 2) { audit.missingPairs++; }
      if (!pair) { return {first, status:'missing', delta:null}; }
      audit.observedGames += pair.games.length;
      audit.failedGames += pair.result.errors.length;
      if (pair.result.errors.length) { audit.excludedPairs++; }
      for (const error of pair.result.errors) { audit.errors[error]++; }
      return {...pair.result, checksum:pair.checksum};
    });
    const status = results.some(p => p.status === 'excluded') ? 'excluded' :
      results.some(p => p.status === 'missing') ? 'missing' : 'complete';
    audit[status]++;
    const block = {...identity, status, pairs:results, a:null, b:null, delta:null};
    if (status !== 'complete') { return block; }
    for (const {games,result} of pairs) {
      for (const game of games) {
        workload.rounds += game.rounds;
        workload.requests += game.requests;
        byArm.forEach((arm,i) => {
          const seat = game.seat ^ i;
          const score = i ? 1-game.score : game.score;
          add(arm, score);
          add(arm.bySeat[seat], score);
          add(seat === result.first ? arm.asFirst : arm.asSecond, score);
          if (!measured) { return; }
          add(arm.byLineup[identity.lineups[seat].join('-')] ??= count(), score);
          for (const [stage,n] of Object.entries(game.candidates[seat])) {
            arm.candidates.all += n;
            arm.candidates[stage] += n;
          }
          for (const [label,n] of Object.entries(game.rpc[seat])) {
            for (const kind of ['all',...label.split(':')]) {
              arm.rpc[kind] = (arm.rpc[kind] ?? 0) + n;
              if (!hist[i].has(kind)) { hist[i].set(kind,new Map()); }
              const h = hist[i].get(kind);
              for (const [us,freq] of game.timing[seat][label]) { h.set(us,(h.get(us) ?? 0)+freq); }
            }
          }
        });
      }
    }
    const a = results[0].a + results[1].a;
    return {...block, a, b:4-a, delta:(a-2)/2};
  });
  const complete = blocks.filter(b => b.status === 'complete');
  audit.errorRate = audit.observedGames ? audit.failedGames/audit.observedGames : null;
  audit.scoredGames = complete.length*4;
  audit.discardedGames = audit.observedGames-audit.scoredGames;
  assert.equal(byArm[0].points + byArm[1].points, audit.scoredGames);
  assert.equal(byArm[0].wins,byArm[1].losses);
  assert.equal(byArm[0].draws,byArm[1].draws);
  const timing = measured ? hist.map(h => Object.fromEntries([...h].map(([kind,bins]) => [kind,percentiles(bins)]))) : null;
  if (measured) {
    assert.equal(byArm.reduce((n,a) => n + (a.rpc.all ?? 0),0),workload.requests);
  }
  return {summary:{byArm, audit, workload, estimate:estimate(complete,measured), blocks}, timing};
}

export function report(inputs) {
  assert.ok(inputs.length, 'usage: bash arena/run.sh report [--md] compare.json ...');
  const {schema,mode,pool,search,blunderRate} = inputs[0];
  const {rules,engine} = inputs[0].pairs?.[0]?.[0] ?? {};
  assert.ok([1,2].includes(schema) && mode === 'source-player' && pool === 'probe' &&
    search === false && blunderRate === 0 && rules === 'v7.3.0' && typeof engine === 'string' &&
    /^\d+\.\d+\.\d+$/.test(engine), 'unsupported comparison');
  const context = {schema,mode,pool,search,blunderRate,rules,engine};
  const versions = new Map();
  const comparisons = new Map();
  const schedule = new Map();
  const decks = new Map();
  for (const input of inputs) {
    for (const field of ['schema','mode','pool','search','blunderRate']) {
      assert.equal(input[field],context[field],`mixed ${field}`);
    }
    assert.ok(two(input.arms) && Array.isArray(input.pairs) && input.pairs.length, 'empty comparison');
    const arms = input.arms.map(({name,source}) => {
      assert.match(name,/^(current|180|r[4-9]\d|r[1-9]\d\d)$/);
      assert.match(source,hash);
      if (versions.has(name)) { assert.equal(versions.get(name),source,'mixed policy source'); }
      versions.set(name,source);
      return {name,source};
    });
    const id = key(arms.map(a => a.name).sort());
    if (!comparisons.has(id)) { comparisons.set(id,{arms,groups:new Map(),duplicates:0,expected:0}); }
    const comparison = comparisons.get(id);
    if (schema === 2) {
      assert.ok(natural(input.plannedBlocks) && input.plannedBlocks > 0 && input.plannedBlocks <= 232,'planned blocks');
      comparison.expected = Math.max(comparison.expected,input.plannedBlocks);
      assert.ok(Array.isArray(input.timingUs) && input.timingUs.length === input.pairs.length,'timing pairs');
    }
    const seen = new Set();
    input.pairs.forEach((pair,i) => {
      const times = schema === 2 ? input.timingUs[i] : null;
      if (schema === 2) { assert.ok(Array.isArray(times) && times.length === pair.length,'timing games'); }
      const normalized = normalizePair(pair,times,comparison.arms,context);
      const {identity, result:{first}} = normalized;
      const {index,fingerprints} = identity;
      const slot = 2*index+first;
      assert.ok(!seen.has(slot),'duplicate pair in run');
      seen.add(slot);
      if (schema === 2) { assert.ok(index < input.plannedBlocks,'unplanned block'); }
      comparison.expected = Math.max(comparison.expected,index+1);
      if (schedule.has(index)) { assert.deepEqual(schedule.get(index),identity,'inconsistent block'); }
      schedule.set(index,identity);
      for (const fp of fingerprints) {
        if (decks.has(fp)) { assert.equal(decks.get(fp),index,'reused probe deck'); }
        decks.set(fp,index);
      }
      const {groups} = comparison;
      if (!groups.has(index)) { groups.set(index,{...identity,pairs:[]}); }
      const {pairs} = groups.get(index);
      if (pairs[first]) {
        assert.equal(pairs[first].checksum,normalized.checksum,'conflicting duplicate');
        comparison.duplicates++;
      } else { pairs[first] = normalized; }
    });
  }
  const rows = [...comparisons.values()].map(c => {
    for (let index=0; index<c.expected; index++) {
      if (!c.groups.has(index)) { c.groups.set(index,{index,pairs:[]}); }
    }
    return summarize(c,schema === 2);
  });
  const result = {schema:'arena-report/1', context, method:{points:{win:1,draw:0.5,loss:0}, delta:'(A-B)/games',
    unit:'four-game block', ci95:'two-sided Hoeffding, independent blocks, clipped [-1,1]',
    stages:schema === 2 ? {early:'1-2',middle:'3-5',late:'6+'} : null,
    timing:schema === 2 ? 'successful RPC, nearest rank, ms; complete blocks only' : null}, comparisons:rows.map(r => r.summary)};
  return {...result, digest:digest(result), timing:schema === 2 ? rows.map(r => r.timing) : null};
}

export function markdown({context,comparisons,digest,timing}) {
  const lines = ['# 七圣召唤 AI 2.0｜多版本镜像评测', '',
    `${context.rules} · 引擎 ${context.engine} · 开发池 · 源码基础牌手 · 无搜索、无主动失误`, '',
    '胜 1、平 0.5、负 0。差值 =（A 分 − B 分）/ 局数，正值偏向 A。每对交换策略座位，两种初始行动权合为一组。仅完整组计入汇总。', '',
    '95% 区间采用双侧 Hoeffding 界，要求各四局组独立，限于 [−1, 1]。固定开发场景只检验评测流程，不能据此推断总体棋力。', '',
    '比较的是同一裁判下的源码基础牌手，不是历史 APK 或搜索 Worker。先后手按实际首动核对。'];
  for (const [i,{byArm,audit,estimate,blocks,workload}] of comparisons.entries()) {
    const ci = estimate.ci95?.map(x => x.toFixed(4)).join(', ');
    const unavailable = estimate.repeatedLineup ? '跨组阵容重复，可能相关，未估计' : '样本不足';
    lines.push('',`## A ${byArm[0].name} / B ${byArm[1].name}`, '',
      `完整 ${audit.complete} 组，缺失 ${audit.missing} 组，异常 ${audit.excluded} 组；缺失 ${audit.missingPairs} 对，异常 ${audit.excludedPairs} 对，重复忽略 ${audit.duplicates} 对。`,
      `异常率 ${(audit.errorRate*100).toFixed(2)}%（${audit.failedGames}/${audit.observedGames}），计分 ${audit.scoredGames} 局。故障局：${Object.entries(audit.errors).map(([k,n]) => `${k} ${n}`).join('，')}。`, '',
      `平均组差：${estimate.mean?.toFixed(4) ?? '无有效组'}；95% 区间：${ci ? `[${ci}]` : unavailable}。`, '',
      `计分局合计 ${workload.rounds} 回合、${workload.requests} 次 RPC。`, '',
      '|版本|胜/平/负|得分|先手得分/局|后手得分/局|', '|---|---|---|---|---|');
    for (const [j,a] of byArm.entries()) {
      lines.push(`|${j ? 'B' : 'A'} ${a.name}|${a.wins}/${a.draws}/${a.losses}|${a.points}|${a.asFirst.points}/${a.asFirst.games}|${a.asSecond.points}/${a.asSecond.games}|`);
    }
    lines.push('', '|组索引|座0先手对差|座1先手对差|A:B|组差|', '|---|---|---|---|---|');
    for (const b of blocks) {
      const row = b.pairs.map(p => p.delta ?? p.status);
      lines.push(`|${b.index}|${row.join('|')}|${b.a === null ? '—' : `${b.a}:${b.b}`}|${b.delta ?? b.status}|`);
    }
    if (timing) {
      lines.push('', '计算量按送入牌手的候选动作项数统计，不等同搜索节点数或 CPU 用量。', '',
        '|候选项|合计|前期|中期|后期|','|---|---|---|---|---|');
      for (const [j,{candidates:c}] of byArm.entries()) {
        lines.push(`|${j ? 'B' : 'A'}|${c.all}|${c.early}|${c.middle}|${c.late}|`);
      }
      lines.push('', '成功 RPC 耗时（毫秒，最近秩法；early 第1–2回合，middle 第3–5回合，late 第6回合起）。', '',
        '|阶段或请求类型|A 次数 / p50 / p95|B 次数 / p50 / p95|','|---|---|---|');
      for (const kind of ['all','early','middle','late',...phases]) {
        const cells = timing[i].map(h => h[kind] ? `${h[kind].n} / ${h[kind].p50Ms} / ${h[kind].p95Ms}` : '—');
        if (cells.some(c => c !== '—')) { lines.push(`|${kind}|${cells.join('|')}|`); }
      }
      lines.push('', '|有序阵容 ID|A 胜/平/负|B 胜/平/负|','|---|---|---|');
      for (const team of Object.keys(byArm[0].byLineup)) {
        const cells = byArm.map(a => a.byLineup[team]).map(t => `${t.wins}/${t.draws}/${t.losses}`);
        lines.push(`|${team}|${cells.join('|')}|`);
      }
    } else { lines.push('', '旧记录未提供耗时、候选量、阶段及阵容，无法检查跨组阵容相关性。'); }
    lines.push('', ...byArm.map((a,j) => `- ${j ? 'B' : 'A'} 源码：\`${a.source}\``));
  }
  return [...lines, '', `确定性报告摘要（不含耗时）：\`${digest}\``].join('\n');
}

if (import.meta.main) {
  const paths = process.argv.slice(2);
  const md = paths[0] === '--md';
  if (md) { paths.shift(); }
  const output = report(paths.map(path => JSON.parse(readFileSync(path === '-' ? 0 : path,'utf8'))));
  console.log(md ? markdown(output) : JSON.stringify(output,null,2));
  if (output.comparisons.some(({audit}) => audit.missingPairs || audit.excludedPairs)) { process.exitCode = 1; }
}
