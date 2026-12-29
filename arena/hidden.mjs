import assert from 'node:assert/strict';
import getData from '@gi-tcg/data';
import {Game, CURRENT_VERSION, exposeState, DiceType} from '@gi-tcg/core';
import * as ai from '@gi-tcg/ai';
import {decisionView,decisionActions} from '../packages/ai/src/observation.ts';
import {actionKey,precomputeLine,recordPrecomputed,takeCacheHitCount} from '../packages/ai/src/search.ts';
import {createMemory,createMemoryAdapter} from '../packages/ai/src/memory.ts';

const data = getData(CURRENT_VERSION);
const seats = [0,1];
const effects = [332004,332044,300008,300009];
const decks = [[1101,1201,1301],[1401,1501,1601]].map(characters => ({characters,noShuffle:true,
  cards:[...effects,...Array.from({length:13},(_,i) => 332001+i).flatMap(id => [id,id])]}));

function fixture(who) {
  const state = Game.createInitialState({data,decks,randomSeed:723});
  return {...state,currentTurn:who,phase:'action',prevPhase:'roll',roundNumber:2,
    players:state.players.map((p,i) => {
      const n = i === who ? 4 : 6;
      return {...p,activeCharacterId:p.characters[0].id, hands:p.pile.slice(0,n),pile:p.pile.slice(n),
        dice:[1,1,1,1,4,4,4,4]};
    })};
}

// Mutate independent copies. No action or preview from the control game is reused.
function perturb(state,who,kind) {
  const me = state.players[who], opp = state.players[1-who];
  switch (kind) {
    case 'pile': me.pile.reverse(); break;
    case 'hand': {
      const cards = [...opp.pile,...opp.hands];
      opp.hands = cards.slice(0,6);
      opp.pile = cards.slice(6);
      break;
    }
    case 'dice': opp.dice.fill(DiceType.Omni); break;
    case 'ids': {
      let next = -910000;
      for (const zone of [me.pile,opp.pile,opp.hands]) {
        zone.forEach((c,i) => { zone[i] = {...c,id:next--}; });
      }
      break;
    }
    case 'allocator': state.iterators = {...state.iterators,id:-899999}; break;
    case 'future': state.iterators = {...state.iterators,random:839297}; break;
    case 'visible': me.dice = [1]; break;
    default: assert.fail(kind);
  }
  return state;
}

async function step(state,who,card) {
  let request;
  const game = new Game(state,{resumeAtActionRequest:true,stopBeforeAction:() => !!request});
  for (const seat of seats) {
    game.players[seat].io = {notify:() => {},rpc:async r => {
      assert.equal(seat,who);
      assert.equal(r.request.$case,'action');
      assert.ok(!request);
      request = r.request.value;
      const action = card && request.action.find(a => a.action?.$case === 'playCard' && a.action.value.cardDefinitionId === card);
      if (card) { assert.ok(action && ai.isPayable(action),`unplayable ${card}`); }
      return ai.fastReply(r,card ? actionKey(action) : 'end',() => 0.2);
    }};
  }
  await ai.playChecked(game);
  assert.ok(request && game.state.phase === 'action' && game.state.winner === null);
  return {request,after:game.state};
}

async function observe(state,who) {
  const {request} = await step(state,who);
  const view = decisionView(exposeState(who,state),who);
  const original = JSON.stringify(request);
  const actions = decisionActions(request.action);
  assert.deepEqual(decisionActions(actions),actions);
  const bot = ai.createAi({data,who,seed:290,delayMs:0,blunderRate:0});
  bot.notify({state:exposeState(who,state),mutation:[]});
  const answer = await bot.rpc({request:{$case:'action',value:request}});
  assert.equal(JSON.stringify(request),original);
  return {state,request,view,actions,answer,projection:ai.decisionLog(state,who)};
}

function stream() {
  let x = 7901;
  return () => ((x = (Math.imul(1664525,x)+1013904223) >>> 0) / 4294967296);
}

async function evaluate({state,request},who) {
  const options = {data,state,who,budgetMs:0,maxActions:2};
  const {elapsedMs,...search} = await ai.searchBestAction(request,{...options,rng:stream(),
    maxCandidates:24,worldsPerCandidate:2});
  assert.ok(search.candidates.length >= 6);
  for (const stat of search.candidates) {
    assert.equal(stat.rollouts,2);
    assert.equal(stat.rollouts,stat.wins+stat.draws+stat.losses+stat.cutoffs);
    assert.ok(Number.isFinite(stat.average));
  }
  for (const card of effects) {
    const a = request.action.find(a => a.action?.value.cardDefinitionId === card);
    assert.ok(search.candidates.some(c => c.key === actionKey(a)));
  }
  const {rollouts,winRate} = await ai.ponderPosition({...options,who,state:{...state,currentTurn:1-who},
    rng:stream(),fixedRollouts:2});
  assert.equal(rollouts,2);
  assert.ok(Number.isFinite(winRate));
  return {search,ponder:{rollouts,winRate}};
}

async function checkMemory(control,cases,who) {
  const options = {who,data,budgetMs:1,maxActions:1};
  const memory = createMemoryAdapter(createMemory());
  let key;
  const inspect = {get(k) { key=k; throw new Error('key probe'); },record:assert.fail};
  const probe = async ({request,state},overrides={}) => {
    await assert.rejects(ai.searchBestAction(request,{...options,...overrides,state,memory:inspect}),/key probe/);
    return key;
  };
  const stable = await probe(control);
  assert.ok(stable);
  assert.equal(await probe({...control,request:{action:[...control.request.action].reverse()}}),stable);
  for (const overrides of [{budgetMs:2},{maxActions:2},{valueOptions:{mode:'v1'}},{skipRolloutPreview:true}]) {
    assert.notEqual(await probe(control,overrides),stable);
  }
  memory.record(stable,'end',1,0);
  memory.record(stable,'end',1,0);
  for (const {request,state} of cases) {
    const hit = await ai.searchBestAction(request,{...options,state,memory});
    assert.equal(hit.cached,true);
    assert.equal(actionKey(request.action[hit.chosenActionIndex]),'end');
    assert.deepEqual(hit.usedDice,[]);
  }
  const {state,request} = control;
  const created = control.actions.flatMap(a=>a.preview).find(p=>p.mutation?.$case==='createEntity').mutation;
  const id = state.iterators.id;
  assert.ok(created.value.entity.id > 0);
  const synthetic = {...control.actions[0],preview:[
    {mutation:{$case:'modifyEntityVar',value:{entityId:id}}},
    {mutation:{$case:'createEntity',value:{...created.value,entity:{...created.value.entity,id}}}},
    {mutation:{$case:'damage',value:{sourceId:id,targetId:state.players[1-who].activeCharacterId}}},
  ]};
  const [change,creation,damage] = decisionActions([synthetic])[0].preview.map(p=>p.mutation.value);
  assert.equal(change.entityId,creation.entity.id);
  assert.equal(damage.sourceId,creation.entity.id);
  assert.equal(damage.targetId,state.players[1-who].activeCharacterId);
  assert.notEqual(await probe(await observe(perturb(fixture(who),who,'visible'),who)),stable);
  assert.deepEqual(await precomputeLine(request,{...options,state,ourActionKey:'end'}),{recorded:false});
  takeCacheHitCount();
  recordPrecomputed(ai.decisionState(state,who),'end');
  await ai.searchBestAction(request,{...options,state,budgetMs:0});
  assert.equal(takeCacheHitCount(),0);
  await ai.searchBestAction(request,{...options,state:ai.decisionState(state,who),budgetMs:0,perfectInformation:true,memory:inspect});
  assert.equal(takeCacheHitCount(),1);
  await assert.rejects(ai.ponderPosition({...options,state,fixedRollouts:1}),/seeded RNG/);
  await assert.rejects(ai.ponderPosition({...options,state,fixedRollouts:0,rng:stream()}),/positive/);
  // A real multi-target food card: a different legal target must not alias.
  const meal = fixture(who);
  const me = meal.players[who];
  me.hands[0] = {...me.hands[0],definition:data.entities.get(333001)};
  const food = await observe(meal,who);
  const targets = food.request.action.filter(a => a.action?.value.cardDefinitionId===333001 && ai.isPayable(a));
  assert.ok(targets.length >= 2 && actionKey(targets[0]) !== actionKey(targets[1]));
  const subset = a => ({state:meal,request:{action:[a,food.actions.find(x=>actionKey(x)==='end')]}});
  assert.notEqual(await probe(subset(targets[0])),await probe(subset(targets[1])),'cache ignores legal target');
}

for (const who of seats) {
  const control = await observe(fixture(who),who);
  const base = await evaluate(control,who);
  const cases = [];
  const differences = {};
  for (const kind of ['pile','hand','dice','ids','allocator','future']) {
    const alt = await observe(perturb(fixture(who),who,kind),who);
    cases.push(alt);
    assert.notEqual(ai.decisionLog(control.state,who,true),ai.decisionLog(alt.state,who,true),kind);
    assert.notEqual(control.request,alt.request);
    differences[kind] = control.request.action.filter((a,i) => JSON.stringify(a)!==JSON.stringify(alt.request.action[i])).length;
    if (['pile','hand','ids','allocator'].includes(kind)) { assert.ok(differences[kind] > 0,kind); }
    for (const field of ['view','projection','actions','answer']) {
      assert.deepEqual(alt[field],control[field],`${kind}: ${field}`);
    }
    assert.deepEqual(await evaluate(alt,who),base,kind);
  }
  const visible = await observe(perturb(fixture(who),who,'visible'),who);
  assert.notEqual(visible.projection,control.projection);
  assert.notDeepEqual(visible.actions.filter(ai.isPayable),control.actions.filter(ai.isPayable));
  const open = perturb(fixture(who),who,'dice');
  open.config = {...open.config,publicDice:true};
  assert.deepEqual(decisionView(exposeState(who,open),who).player[1-who].dice,open.players[1-who].dice);
  assert.notEqual(ai.decisionLog(open,who),control.projection);
  for (const card of effects) {
    const state = fixture(who);
    const me = state.players[who], enemy = state.players[1-who];
    const {after,request} = await step(state,who,card);
    const mine = after.players[who], other = after.players[1-who];
    const act = request.action.find(a => a.action?.value.cardDefinitionId === card);
    assert.ok(act.preview.some(p=>p.mutation.$case==='moveEntity'));
    assert.deepEqual(decisionActions([act])[0].preview,[]);
    const ids = zone => zone.map(c=>c.id);
    if (card === 332004) { assert.deepEqual(ids(mine.hands.slice(-2)),ids(me.pile.slice(0,2))); }
    if (card === 332044) {
      assert.deepEqual(ids(mine.hands).sort(),ids(enemy.hands).sort());
      assert.equal(other.hands.length,6);
    }
    if (card === 300008) {
      assert.equal(other.hands.length,5);
      assert.ok(ids(enemy.hands).includes(other.pile.at(-1).id));
    }
    if (card === 300009) {
      assert.deepEqual(ids(mine.hands),ids(me.pile.slice(0,4)));
      assert.deepEqual(ids(mine.pile.slice(-3)).sort(),ids(me.hands.slice(0,3)).sort());
    }
  }
  await checkMemory(control,cases,who);
  console.log(JSON.stringify({who,differences,hiddenCases:cases.length,unchanged:true,
    candidates:base.search.candidates.length,rollouts:base.search.rollouts,ponder:base.ponder.rollouts,
    effects,cache:'pass',visible:'pass'}));
}
