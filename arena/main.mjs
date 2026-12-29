import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { poolOf, rankedPool } from '../packages/ai/src/pools.ts';
import { lineupKey } from '../packages/ai/src/deck-identity.ts';
import { decisionActions, decisionView } from '../packages/ai/src/observation.ts';
import { createHash } from 'node:crypto';
import * as ai from '@gi-tcg/ai';
import getData from '@gi-tcg/data';
import { Game, CURRENT_VERSION, CORE_VERSION, DiceType, createRpcResponse } from '@gi-tcg/core';
import { checkDice } from '@gi-tcg/utils';
import { faultCounts } from './faults.mjs';

const data = getData(CURRENT_VERSION);
assert.equal(CURRENT_VERSION, 'v7.3.0');
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const catalog = JSON.parse(readFileSync('packages/standalone/public/data/deck-library.json','utf8'));
assert.equal(catalog.version,CURRENT_VERSION.slice(1));
assert.equal(catalog.totalGames,0);
const pools = Object.fromEntries(['train','probe','holdout'].map(k => [k,rankedPool(catalog.decks,k)]));
const all = Object.values(pools).flat();
assert.equal(new Set(all.map(x=>x.key)).size,all.length);
assert.equal(all.length,catalog.decks.length);
assert.equal(all.filter(x=>x.rank===0).length,119);
const library = new Map(ai.DECK_LIBRARY.map(d=>[ai.deckKey(d),d]));
assert.equal(library.size,all.length);
for (const {key,row} of all) { assert.equal(library.get(key)?.code,row.code); }
for (const pool of Object.values(pools)) {
  assert.ok(pool.length);
  pool.slice(1).forEach(({rank,time},i)=>assert.ok(rank>pool[i].rank || (rank===pool[i].rank && time<=pool[i].time)));
}
const baseline = process.env.ARENA_BASELINE === '46';
// Keep the original fingerprint split fixed. Measure genuinely unseen teams
// separately; do not move a single holdout deck into development.
const teams = rows => new Set(rows.map(({row})=>lineupKey(row.chars)));
const knownTeams=teams([...pools.train,...pools.probe]);
const unseen=pools.holdout.filter(({row})=>!knownTeams.has(lineupKey(row.chars)));
assert.ok(unseen.length>0);
for(const {key,row} of all){
  assert.equal(poolOf(ai.deckKey({characters:row.chars,cards:[...row.cards].reverse()})),poolOf(key));
}
function rng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}
function prepare(seed, index, first=0) {
  assert.ok([0,1].includes(first));
  const decks = [0,1].map(seat => {
    const n = index * 2 + seat;
    const source = baseline ? ai.DECK_LIBRARY[n] : library.get(pools.probe[n].key);
    const cards = [...source.cards];
    if (!baseline) { cards.sort((a,b)=>a-b); }
    assert.equal(cards.length, 30);
    assert.equal(new Set(source.characters).size, 3);
    const draw = rng(seed ^ (seat ? 0x873a : 0x3157));
    for (let i = cards.length-1; i > 0; i--) {
      const j = Math.floor(draw()*(i+1));
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    return { characters: [...source.characters], cards, noShuffle: true };
  });
  return {...Game.createInitialState({ decks, data, versionBehavior: CURRENT_VERSION, randomSeed: seed }),currentTurn:first};
}
const order = state => digest(state.players.map(p => [p.characters.map(c=>c.definition.id),p.initialPile.map(c=>c.id)]));
export async function play(seed,index,policies,first=0,versions=null,metrics=null,signal=null) {
  if(versions){assert.ok(!baseline && policies.every(id=>versions.has(id)));}
  const state = prepare(seed,index,first);
  const game = new Game(state);
  const trace = [];
  const root = { seed,index,policies,opening:order(state),rules:CURRENT_VERSION,engine:CORE_VERSION,first:state.currentTurn,
    fingerprints:state.players.map(p=>digest(ai.deckKey({characters:p.characters.map(c=>c.definition.id),cards:p.initialPile.map(c=>c.id)}))) };
  if (metrics) {
    root.lineups = state.players.map(p => p.characters.map(c => c.definition.id));
  }
  const aborted = () => ({...root,status:'excluded',category:'aborted',reason:'Evaluation cancelled'});
  if (signal?.aborted) { return aborted(); }
  let failure, actualFirst;
  if (policies.includes('engineFault')) {
    game.onPause = () => { throw new Error('injected engine pause failure'); };
  }
  for (const who of [0,1]) {
    const policy = policies[who];
    const create = versions ? versions.get(policy) : ai.createAi;
    const bot = create({who,data,seed:seed+who,blunderRate:0,delayMs:0});
    const draw = rng(seed+who+3700);
    game.players[who].io = { notify: versions ? notification=>{
      if(notification.state){bot.notify({state:decisionView(notification.state,who),mutation:[]});}
    } : bot.notify, rpc: async req => {
      // Zero-delay bots can occupy the microtask queue for an entire match.
      // Yield before starting the RPC clock so SIGINT reaches the controller.
      if (signal && req.request.$case === 'action') {
        await new Promise(resolve => setImmediate(resolve));
      }
      signal?.throwIfAborted();
      const kind = req.request.$case;
      if(versions && kind==='action'){
        req={request:{$case:'action',value:{action:decisionActions(req.request.value.action)}}};
      }
      if (kind==='action') { actualFirst ??= who; }
      const decide = async () => {
        if (kind === 'action' && policy === 'invalid') { return createRpcResponse('action',{chosenActionIndex:-1,usedDice:[]}); }
        if (kind === 'action' && policy === 'throw') { throw new Error('injected RPC error'); }
        if (kind === 'action' && policy === 'timeout') { return new Promise(()=>{}); }
        if (kind === 'action' && policy === 'badPayment') {
          return createRpcResponse('action',{chosenActionIndex:req.request.value.action.findIndex(a=>a.action.$case==='declareEnd'),usedDice:[99]});
        }
        return policy === 'fast' ? ai.fastReply(req,null,draw) : bot.rpc(req);
      };
      let timer, cancel;
      const limit = kind === 'action' && policy === 'timeout' ? 5 : 30000;
      const start = performance.now();
      const expired = new Promise((_,reject)=>{
        timer=setTimeout(()=>{ failure='timeout'; reject(new Error('RPC deadline exceeded')); },limit);
        if (signal) {
          cancel = () => reject(signal.reason);
          signal.addEventListener('abort',cancel,{once:true});
        }
      });
      let reply;
      try { reply = await Promise.race([decide(),expired]); }
      catch(error) { failure ??= 'io'; throw error; }
      finally {
        clearTimeout(timer);
        if (cancel) { signal.removeEventListener('abort',cancel); }
      }
      signal?.throwIfAborted();
      const elapsed = performance.now()-start;
      if (elapsed>limit) { failure='timeout'; throw new Error('RPC over budget'); }
      if (kind === 'action') {
        const {chosenActionIndex,usedDice} = reply?.response?.value ?? {};
        const action=req.request.value.action[chosenActionIndex];
        if (reply?.response?.$case !== 'action' || !Number.isInteger(chosenActionIndex) || !action || !ai.isPayable(action)) {
          failure='illegal'; throw new Error('Invalid candidate');
        }
        const available = [...game.state.players[who].dice];
        const cost = new Map(action.requiredCost.map(c => [c.type,c.count]));
        const tuning = action.action.$case === 'elementalTuning' && action.action.value;
        if (!Array.isArray(usedDice) || !usedDice.every(die => {
          const i = available.indexOf(die);
          if (i < 0) { return false; }
          available.splice(i,1);
          return true;
        }) || !checkDice(cost,usedDice) || (tuning && !tuning.allowTuningAnyDice &&
          (usedDice[0] === DiceType.Omni || usedDice[0] === tuning.targetDice))) {
          failure='payment'; throw new Error('Invalid payment');
        }
      }
      if (metrics) {
        const round = game.state.roundNumber;
        const stage = round <= 2 ? 'early' : round <= 5 ? 'middle' : 'late';
        const label = `${stage}:${kind}`;
        const {rpc,candidates,timing} = metrics[who];
        rpc[label] = (rpc[label] ?? 0) + 1;
        if (kind === 'action') {
          candidates[stage] = (candidates[stage] ?? 0) + req.request.value.action.length;
        }
        const bins = timing[label] ??= new Map();
        const us = Math.round(elapsed*1000);
        bins.set(us,(bins.get(us) ?? 0)+1);
      }
      trace.push([who,kind,req.request.value,reply.response.value]);
      return reply;
    }};
  }
  try {
    const winner = await ai.playChecked(game);
    if (signal?.aborted) { return aborted(); }
    assert.equal(game.state.phase,'gameEnd');
    assert.ok([0,1,null].includes(winner));
    return {...root,actualFirst,status:'ok',winner,rounds:game.state.roundNumber,requests:trace.length,trace:digest(trace)};
  } catch (error) {
    if (signal?.aborted) { return aborted(); }
    return {...root,status:'excluded',category:failure ?? (error.who === undefined ? 'engine' : 'illegal'),reason:error.message,seat:error.who};
  }
}
export function tally(pairs) {
  const seen=new Set();
  const byFirst=[0,1].map(()=>({games:0,wins:0,losses:0,draws:0}));
  const totals = {pairs:0,excludedPairs:0,errors:faultCounts(),games:0,draws:0,byArm:[0,1].map(()=>({games:0,wins:0,draws:0,losses:0}))};
  for (const pair of pairs) {
    assert.equal(pair.length,2);
    for (const k of ['first','rules','engine','index','opening','seed','fingerprints']) {
      assert.deepEqual(pair[0][k],pair[1][k],k);
    }
    assert.deepEqual(pair[0].policies,[...pair[1].policies].reverse());
    const identity=JSON.stringify([pair[0].opening,pair[0].seed,pair[0].first]);
    assert.ok(!seen.has(identity),'duplicate pair');
    seen.add(identity);
    const failed=pair.filter(g=>g.status!=='ok');
    if (failed.length) {
      for (const g of failed) {
        assert.equal(g.status,'excluded');
        assert.ok(Object.hasOwn(totals.errors,g.category));
        totals.errors[g.category]++;
      }
      totals.excludedPairs++; continue;
    }
    assert.equal(pair[0].actualFirst,pair[1].actualFirst);
    assert.equal(pair[0].actualFirst,pair[0].first,'unexpected starting seat');
    assert.ok([0,1].includes(pair[0].actualFirst));
    totals.pairs++;
    pair.forEach(({winner},swap)=>{
      assert.ok([null,0,1].includes(winner));
      totals.games++;
      const starter=byFirst[pair[swap].actualFirst^swap];
      starter.games++;
      if (winner===null) { starter.draws++; }
      else if (winner===pair[swap].actualFirst) { starter.wins++; }
      else { starter.losses++; }
      if (winner===null) { totals.draws++; }
      totals.byArm.forEach((s,arm)=>{
        s.games++;
        if (winner===null) { s.draws++; }
        else if (winner===(arm^swap)) { s.wins++; }
        else { s.losses++; }
      });
    });
  }
  const sum = k => totals.byArm.reduce((n,s)=>n+s[k],0);
  assert.equal(sum('games'),2*totals.games);
  assert.equal(totals.pairs+totals.excludedPairs,pairs.length);
  assert.equal(totals.games,2*totals.pairs);
  assert.equal(sum('wins'),totals.games-totals.draws);
  assert.equal(sum('losses'),sum('wins'));
  assert.equal(sum('draws'),2*totals.draws);
  assert.equal(byFirst[0].games,totals.pairs);
  assert.equal(byFirst[1].games,totals.pairs);
  return {...totals,byFirst};
}
async function probe() {
  const game = new Game(prepare(137,0));
  let observed;
  for (const who of [0,1]) {
    game.players[who].io = ai.createAi({who,data,seed:137+who,selectAction:async(request,ctx)=>{
      if (observed) { return null; }
      const evaluate = () => ai.searchBestAction(request,{who,data,state:game.state,budgetMs:0,worldsPerCandidate:2,rng:rng(85),maxCandidates:8,maxActions:10,realisticHidden:true,skipRolloutPreview:true,valueOptions:{mode:'v2'},heuristicScores:new Map(ctx.heuristicScores.map(x=>[x.index,x.score]))});
      const first=await evaluate(), repeat=await evaluate();
      assert.deepEqual(first.candidates,repeat.candidates);
      assert.equal(first.chosenActionIndex,repeat.chosenActionIndex);
      assert.ok(first.candidates.length>1);
      for(const row of first.candidates){
        assert.equal(row.rollouts,2);
        assert.equal(row.wins+row.losses+row.draws+row.cutoffs,2);
        assert.ok(Number.isFinite(row.average));
      }
      observed={candidates:first.candidates.length,lines:first.rollouts,cutoffs:first.candidates.reduce((n,r)=>n+r.cutoffs,0),chosen:first.chosenActionIndex,stats:digest(first.candidates)};
      return first;
    }});
  }
  await ai.playChecked(game);
  assert.ok(observed?.cutoffs>0);
  return observed;
}
async function verify() {
  const openings = Array.from({length:20},()=>order(prepare(137,0)));
  assert.equal(new Set(openings).size,1);
  assert.notEqual(openings[0],order(prepare(138,0)));
  const features = ai.stateFeatures(prepare(137,0),0);
  assert.equal(features.length,44);
  assert.ok(Number.isFinite(ai.handcraftedValueV2(features)));
  assert.throws(()=>ai.handcraftedValueV2(features.slice(0,40)),RangeError);
  assert.throws(()=>ai.handcraftedValueV2(features.map(()=>NaN)),RangeError);
  const aa = await play(137,0,['heur','heur']);
  assert.equal(aa.status,'ok',aa.reason);
  const repeat=await play(137,0,['heur','heur']);
  assert.deepEqual(aa,repeat);
  const self=tally([[aa,repeat]]);
  assert.deepEqual(self.byArm[0],self.byArm[1]);
  const broken=await play(137,0,['invalid','heur']);
  const thrown=await play(138,0,['heur','throw']);
  assert.equal(broken.status,'excluded');assert.equal(broken.seat,0);
  assert.equal(thrown.status,'excluded');assert.equal(thrown.seat,1);
  const timeout=await play(139,0,['timeout','heur']);
  const payment=await play(140,0,['heur','badPayment']);
  assert.equal(payment.category,'payment');assert.equal(payment.seat,1);
  const faults=[broken,thrown,timeout,payment];
  const faultPairs=await Promise.all(faults.map(async g=>[g,await play(g.seed,g.index,[...g.policies].reverse())]));
  const failures=tally(faultPairs);
  assert.equal(failures.games,0);
  assert.deepEqual(failures.errors,{io:2,illegal:2,payment:2,timeout:2,engine:0,aborted:0});
  assert.throws(()=>tally([[aa,broken]]));
  assert.throws(()=>tally([faultPairs[0],faultPairs[0]]),/duplicate pair/);
  assert.throws(()=>tally([[aa,{...repeat,status:'excluded',category:'unknown'}]]));
  assert.equal(tally([[aa,{...repeat,status:'excluded',category:'engine'}]]).games,0);
  assert.throws(()=>tally([[aa,repeat],[aa,repeat]]),/duplicate pair/);
  for (const field of ['opening','seed','first','actualFirst','rules','engine','fingerprints','policies']) {
    assert.throws(()=>tally([[aa,{...repeat,[field]:null}]]));
  }
  assert.equal(tally([[{...aa,winner:null},{...aa,winner:null}]]).draws,2);
  const sweep=tally([[{...aa,winner:0},{...aa,winner:1}]]);
  assert.deepEqual(sweep.byArm.map(s=>s.wins),[2,0]);
  const search=await probe();
  const pairs=[];
  for(let i=0;i<3;i++) {
    for(const first of [0,1]){
      const pair=[await play(1700+i,i,['heur','fast'],first),await play(1700+i,i,['fast','heur'],first)];
      assert.ok(pair.every(g=>g.actualFirst===first),JSON.stringify(pair));
      pairs.push(pair);
    }
  }
  const totals=tally(pairs);
  assert.equal(totals.games,12,JSON.stringify(pairs));
  const fast=[];
  for(let i=0;i<20;i++) {
    const state=prepare(500000+i,i);
    const decks=state.players.map(p=>({characters:p.characters.map(c=>c.definition.id),cards:p.initialPile.map(c=>c.id),noShuffle:true}));
    fast.push(await ai.playFastGame(data,decks,500000+i,{blunderRate:0.05}));
  }
  console.log(JSON.stringify({version:CURRENT_VERSION,pool:baseline?'legacy-order':'probe',unseen:{decks:unseen.length,teams:teams(unseen).size},counts:Object.fromEntries(Object.entries(pools).map(([k,v])=>[k,v.length])),openings:openings.length,aa,excluded:[broken,thrown,timeout,payment],failures,search,pairs,totals,fastGames:fast.length,fastDigest:digest(fast)}));
}
if (process.env.ARENA_ENTRY==='main') { await verify(); }
