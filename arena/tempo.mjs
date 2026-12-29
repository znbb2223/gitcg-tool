import { Game, createCardEntity, EntryStatus } from "@gi-tcg/core";
import { createAi, playChecked } from "@gi-tcg/ai";
import { data } from "./end-fixture.mjs";
import assert from "node:assert/strict";
const cases = {
  tune: { hand: [213011, 321013], dice: [3, 3, 2], aura: 2 },
  skirk: {
    team: [1116, 1405, 1101],
    hand: [111161, 321014, 322002],
    dice: [8, 4, 4, 4, 4, 4],
    special: 2,
  },
  talentOnly: { hand: [213011], dice: [3, 3, 2], aura: 2, hp: 5, solo: true },
  support: {
    hand: [321003],
    dice: [8],
    supports: [321001, 322009, 321013, 323004],
  },
  late: { hand: [321003], dice: [8], round: 14 },
  newSupport: { hand: [321003], dice: [8] },
  safe: { dice: [3, 3, 3, 8], mine: 2, enemy: [8, 8, 8] },
  guard: { hand: [333003], dice: [3, 3, 3, 8], mine: 2, enemy: [8, 8, 8] },
  lethal: { dice: [3, 3, 3, 8], mine: 2, enemy: [8, 8, 8], hp: 3, solo: true },
  fast: { dice: [8, 8, 8, 8], aura: 3, fast: true, hp: 5 },
  chain: { dice: [8, 8, 8, 8], aura: 3, hand: [332006], hp: 5 },
  slow: { dice: [8, 8, 8, 8], aura: 3, hp: 5, enemy: [8, 8, 8] },
  ended: { dice: [8, 8, 8, 8], aura: 3, hp: 5, ended: true },
  noDice: { dice: [8, 8, 8], aura: 3, fast: true, hp: 5 },
  switchBurst: {
    team: [1103, 1301, 1201],
    dice: [8, 8, 8, 8, 8],
    fast: true,
    sub: 3,
    hp: 7,
  },
  lateForced: { hand: [321003, 321013, 322014], dice: [8], round: 14 },
  subReaction: { dice: [8, 8, 8, 8], aura: 3, fast: true, hp: 8 },
  live: { hand: [321003, 321013, 322014], dice: [8] },
  lowHp: { dice: [3, 3, 3, 8], mine: 2, enemy: [8, 8] },
  freeze: {
    dice: [8, 8, 8, 8],
    aura: 2,
    fast: true,
    hp: 9,
    enemy: [8, 8, 8],
    mine: 2,
  },
  noSwap: { dice: [8, 8, 8, 8], fast: true, hp: 8 },
  noLoop: { dice: [8, 8, 8, 8], ended: true },
  control: {
    team: [1301, 1103, 1201],
    dice: [8, 8, 8, 8],
    aura: 2,
    fast: true,
    hp: 10,
    enemy: [8, 8, 8],
  },
  freezeSwap: {
    team: [1401, 1103, 1201],
    dice: [8, 8, 8, 8],
    aura: 2,
    fast: true,
    hp: 10,
    enemy: [8, 8, 8],
  },
  keepFreeze: {
    team: [1103, 1301, 1201],
    dice: [8, 8, 8, 8],
    aura: 2,
    fast: true,
    hp: 10,
    enemy: [8, 8, 8],
  },
  shield: { dice: [3, 3, 3, 8], mine: 2, enemy: [8, 8, 8], shield: true },
  pressure: { dice: [3, 3, 3, 8], mine: 2, enemy: [8, 8, 8], hp: 3 },
  beforeLast: { round: 13, hand: [321003, 321013, 322014], dice: [8] },
  replace: {
    hand: [321003, 322002, 321014],
    dice: [8],
    supports: [321001, 322009, 321013, 323004],
  },
  noUpgrade: {
    hand: [321003, 321003, 321003],
    dice: [8],
    supports: [321001, 322009, 321003, 323004],
  },
};
async function run(who, c, flip) {
  const decks = [0, 1].map((i) => ({
    characters: i === who ? (c.team ?? [1301, 1103, 1201]) : [1301, 1401, 1101],
    cards: Array(30).fill(332001),
    noShuffle: true,
  }));
  const s = Game.createInitialState({ data, decks, randomSeed: 67 });
  Object.assign(s, {
    currentTurn: who,
    phase: "action",
    prevPhase: "action",
    roundNumber: c.round ?? 2,
  });
  for (const p of s.players) {
    p.activeCharacterId = p.characters[0].id;
    for (const ch of p.characters) ch.entryStatus = EntryStatus.Settled;
  }
  const me = s.players[who],
    op = s.players[1 - who];
  const make = (id) => createCardEntity(s, id);
  me.dice = c.dice.slice();
  me.hands = (c.hand ?? []).map(make);
  me.supports = (c.supports ?? []).map(make);
  me.characters[0].variables.health = c.mine ?? 10;
  me.characters[1].variables.energy = c.sub ?? 0;
  if (c.shield) {
    const e = make(111);
    e.variables.shield = 3;
    me.combatStatuses.push(e);
  }
  if (c.special) me.characters[0].variables.serpentsSubtlety = c.special;
  if (c.fast) me.combatStatuses.push(make(303206));
  op.dice = (c.enemy ?? [1]).map((d) => (flip ? 2 : d));
  op.hands = [make(flip ? 332004 : 332001)];
  op.declaredEnd = !!c.ended;
  op.characters[0].variables.aura = c.aura ?? 0;
  op.characters[0].variables.health = c.hp ?? 10;
  if (c.solo)
    for (const ch of op.characters.slice(1))
      Object.assign(ch.variables, { health: 0, alive: 0 });
  const bot = createAi({ who, data, seed: 66 }),
    moves = [];
  const game = new Game(s, {
    resumeAtActionRequest: true,
    stopBeforeAction: (t) =>
      moves.length >= 4 ||
      t.currentTurn !== who ||
      t.roundNumber !== s.roundNumber,
  });
  game.players[1 - who].io = createAi({ who: 1 - who, data, seed: 2 });
  game.players[who].io = {
    notify: bot.notify,
    rpc: async (req) => {
      const r = await bot.rpc(req);
      if (req.request.$case === "action") {
        const a =
            req.request.value.action[r.response.value.chosenActionIndex].action,
          v = a.value,
          p = game.state.players[who];
        moves.push(
          v.skillDefinitionId ??
            (v.cardDefinitionId
              ? `card${v.cardDefinitionId}:${v.targetIds.map((id) => [...p.supports, ...p.characters].find((e) => e.id === id)?.definition.id)}`
              : v.removedCardId
                ? `tune${p.hands.find((h) => h.id === v.removedCardId).definition.id}`
                : v.characterDefinitionId
                  ? `swap${v.characterDefinitionId}`
                  : a.$case),
        );
      }
      return r;
    },
  };
  await playChecked(game);
  return {
    moves,
    hp: game.state.players[1 - who].characters[0].variables.health,
    winner: game.state.winner === who,
    alive: game.state.players[who].characters.filter((c) => c.variables.alive)
      .length,
  };
}

// Assert the action prefix and engine result, not a heuristic score. Alternate
// the seat and perturb only hidden resources, holding the observable state fixed.
const expected = {
  tune: ["tune321013", 13012],
  skirk: ["tune321014", "tune322002", 11163],
  talentOnly: ["tune213011", 13012],
  support: ["declareEnd"],
  late: ["declareEnd"],
  newSupport: ["declareEnd"],
  safe: ["swap1201"],
  guard: ["card333003:1301", 13012],
  lethal: [13012],
  fast: ["swap1103", 11032],
  chain: ["card332006:", "swap1103", 11032],
  slow: [13012],
  ended: ["swap1103", 11032],
  noDice: [13012],
  switchBurst: ["swap1301", 13013],
  lateForced: ["declareEnd"],
  subReaction: ["swap1103", 11032],
  live: ["card321003:"],
  lowHp: [13012],
  freeze: [13012],
  noSwap: [13012],
  noLoop: [13012, "declareEnd"],
  control: [13012],
  freezeSwap: ["swap1103", 11032],
  keepFreeze: [11032],
  shield: [13012],
  pressure: [13012],
  beforeLast: ["card321003:"],
  replace: ["card321003:321013"],
  noUpgrade: ["declareEnd"],
};
for (const [name, c] of Object.entries(cases)) {
  const base = await run(0, c, false);
  const prefix = expected[name];
  assert.deepEqual(base.moves.slice(0, prefix.length), prefix, name);
  if (["chain", "fast", "switchBurst", "pressure", "ended"].includes(name)) {
    assert.equal(base.hp, 0, name);
  }
  if (["lethal", "talentOnly"].includes(name)) {
    assert.equal(base.winner, true, name);
  }
  for (const [seat, hidden] of [
    [1, false],
    [0, true],
    [1, true],
  ]) {
    assert.deepEqual(await run(seat, c, hidden), base, name);
  }
  console.log(name, JSON.stringify(base));
}
console.log(
  "PASS",
  Object.keys(cases).length,
  "scenarios × 2 seats × 2 hidden variants",
);
