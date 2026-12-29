import {
  CURRENT_VERSION,
  DiceType,
  Game,
  createRpcResponse,
  exposeState,
  type GameState,
  type Version,
} from "@gi-tcg/core";
import {
  CHARACTER_TAG_DISABLE_SKILL,
  PbPhaseType,
  PbReactionType,
  type Action,
} from "@gi-tcg/typings";
import { fullData, sameAction, shadow } from "./end-phase";
import { summarizePreview, type ScoreContext } from "./evaluate";
import { decisionActions, decisionView } from "./observation";
import { isPayable } from "./position";
import { pendingCounter } from "./survival";

// Run only publicly reproducible steps up to the next skill request. Never
// inspect a real opposing hand, or assume a slow switch grants a second move.
async function probe(
  root: GameState,
  who: 0 | 1,
  first?: Action,
  switchTo?: number,
) {
  const stop = new Error("end of public line");
  let value: number | undefined;
  let count = 0,
    pauses = 0;
  const game = new Game(root, {
    silent: true,
    resumeAtActionRequest: true,
    stopBeforeAction: (s) =>
      s.currentTurn !== who || s.roundNumber !== root.roundNumber,
  });
  game.onPause = async (s, changes) => {
    if (value !== undefined || s.phase === "gameEnd") {
      return;
    }
    if (
      ++pauses > 48 ||
      s.roundNumber !== root.roundNumber ||
      changes.some(
        (m) =>
          m.type === "stepRandom" ||
          (m.type === "moveEntity" &&
            (m.from.type === "pile" ||
              m.target.type === "pile" ||
              m.target.type === "hands")) ||
          (m.type === "createEntity" &&
            (m.target.type === "pile" || m.target.type === "hands")) ||
          (m.type === "removeEntity" && m.from.type === "pile"),
      )
    ) {
      throw stop;
    }
  };
  for (const seat of [0, 1] as const) {
    game.players[seat].io = {
      notify() {},
      rpc: async (req) => {
        if (
          value !== undefined ||
          seat !== who ||
          req.request?.$case !== "action" ||
          count > 2
        ) {
          throw stop;
        }
        const options = decisionActions(req.request.value.action);
        const start = count++ === 0;
        if (
          (start && first) ||
          (!start && count === 2 && switchTo !== undefined)
        ) {
          const index = options.findIndex((a) =>
            start && first
              ? sameAction(first, a)
              : a.action?.$case === "switchActive" &&
                a.action.value.characterId === switchTo &&
                a.isFast &&
                isPayable(a),
          );
          if (index < 0) {
            throw stop;
          }
          return createRpcResponse("action", {
            chosenActionIndex: index,
            usedDice: [
              ...(start && first ? first : options[index]).autoSelectedDice,
            ],
          });
        }
        const view = decisionView(exposeState(who, game.state), who);
        const me = view.player[who];
        const active = me.character.find((c) => c.id === me.activeCharacterId);
        const target =
          switchTo ??
          (first?.action?.$case === "switchActive"
            ? first.action.value.characterId
            : undefined);
        if (!active || (target !== undefined && active.id !== target)) {
          throw stop;
        }
        for (const option of options) {
          if (option.action?.$case !== "useSkill" || !isPayable(option)) {
            continue;
          }
          const s = summarizePreview(option, who, view);
          if (s.loses || s.selfKills || pendingCounter(option, me, active, s)) {
            continue;
          }
          const control =
            !view.player[1 - who].declaredEnd &&
            view.player[1 - who].dice.length >= 3 &&
            freezes(option, view.player[1 - who].activeCharacterId);
          value = Math.max(
            value ?? 0,
            first
              ? attackValue(s) + (control ? 2 : 0)
              : s.activeKnockout
                ? 1
                : 0,
          );
        }
        // Terminate only this isolated game. Never score a synthetic pass or
        // play through another roll when the opponent already declared end.
        throw stop;
      },
    };
  }
  try {
    await game.start();
  } catch {
    return;
  }
  return value;
}

function attackValue(s: ReturnType<typeof summarizePreview>) {
  return s.damage - s.selfDamage + 10 * s.kills + (s.finishes ? 20 : 0);
}

function freezes(a: Action, target: number | undefined) {
  if (target === undefined) { return false; }
  return a.preview.some(
    ({ mutation: m }) =>
      m?.$case === "damage" &&
      m.value.targetId === target &&
      m.value.reactionType === PbReactionType.FROZEN,
  );
}

export async function planTempo(
  actions: readonly Action[],
  pool: readonly number[],
  best: number,
  ctx: ScoreContext,
  version: Version = CURRENT_VERSION,
) {
  const { who, state, data } = ctx;
  const me = state.player[who],
    other = who === 0 ? 1 : 0,
    enemy = state.player[other];
  const active = me.character.find((c) => c.id === me.activeCharacterId);
  if (
    !active ||
    !fullData(data) ||
    state.phase !== PbPhaseType.ACTION ||
    state.currentTurn !== who ||
    ctx.endPlan?.initiative?.preferEnd ||
    me.dice.length < 1 ||
    active.tags & CHARACTER_TAG_DISABLE_SKILL
  ) {
    return;
  }
  const choice = actions[best].action;
  if (choice?.$case !== "useSkill" && choice?.$case !== "declareEnd") {
    return;
  }
  const direct = summarizePreview(actions[best], who, state);
  if (
    direct.kills ||
    direct.loses ||
    direct.selfKills ||
    freezes(actions[best], enemy.activeCharacterId) ||
    (ctx.endPlan?.end.status === "estimated" && ctx.endPlan.end.winner === who)
  ) {
    return;
  }
  const switches = pool.filter(
    (i) => actions[i].action?.$case === "switchActive",
  );
  const guard = pool.find((i) => {
    const a = actions[i].action;
    return (
      a?.$case === "playCard" &&
      a.value.cardDefinitionId === 333003 &&
      !a.value.willBeEffectless &&
      a.value.targetIds.includes(active.id)
    );
  });
  const exposed =
    !enemy.declaredEnd &&
    enemy.dice.length >= 3 &&
    active.health <= 4 &&
    (switches.length || guard !== undefined);
  const setup = pool.find((i) => {
    const a = actions[i].action;
    return (
      a?.$case === "playCard" &&
      a.value.cardDefinitionId === 332006 &&
      !a.value.willBeEffectless
    );
  });
  const lines = switches.filter(
    (i) =>
      me.dice.length >= actions[i].autoSelectedDice.length + 3 &&
      (actions[i].isFast || enemy.declaredEnd || setup !== undefined),
  );
  if (!exposed && !lines.length) {
    return;
  }
  let root: GameState;
  try {
    root = shadow(state, who, data, version);
  } catch {
    return;
  }
  let plan: { index: number; reason: string } | undefined;
  let threshold = attackValue(direct) + 1;
  for (const i of lines.slice(0, 2)) {
    const a = actions[i].action;
    if (
      a?.$case !== "switchActive" ||
      summarizePreview(actions[i], who, state).selfKills
    ) {
      continue;
    }
    const first = actions[i].isFast || enemy.declaredEnd ? i : setup;
    if (first === undefined) {
      continue;
    }
    const next = await probe(
      root,
      who,
      actions[first],
      first === i ? undefined : a.value.characterId,
    );
    if (next !== undefined && next > threshold) {
      threshold = next;
      plan = { index: first, reason: "切换后可接更高伤害的技能" };
    }
  }
  if (plan || !exposed || direct.activeDamage >= 5) {
    return plan;
  }
  // Conditional upper bound on a reply with the publicly known dice count.
  // No enemy cards are played; a possible kill is not a guaranteed one.
  const foe = root.players[other];
  const players = [...root.players] as [typeof foe, typeof foe];
  players[other] = { ...foe, dice: foe.dice.map(() => DiceType.Omni) };
  if (!(await probe({ ...root, players, currentTurn: other }, other))) {
    return;
  }
  if (
    guard !== undefined &&
    me.dice.length >=
      actions[guard].autoSelectedDice.length +
        actions[best].autoSelectedDice.length
  ) {
    const follow = await probe(root, who, actions[guard]);
    if (follow !== undefined && follow >= attackValue(direct)) {
      return { index: guard, reason: "先减伤，仍可进攻" };
    }
  }
  if (active.health > 2 || direct.damage >= 4) {
    return;
  }
  let safest = active.health + 3;
  for (const i of switches) {
    const a = actions[i].action;
    if (a?.$case !== "switchActive") {
      continue;
    }
    const target = me.character.find((c) => c.id === a.value.characterId);
    if (
      !target ||
      target.health <= safest ||
      target.tags & CHARACTER_TAG_DISABLE_SKILL
    ) {
      continue;
    }
    const result = summarizePreview(actions[i], who, state);
    if (result.selfKills || result.selfDamage || result.loses) {
      continue;
    }
    safest = target.health;
    plan = { index: i, reason: "可能被下一击击倒，保护残血角色" };
  }
  return plan;
}
