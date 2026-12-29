// Copyright (C) 2026 Piovium Labs
//
// This program is free software: you can redistribute it and/or modify
// it under the terms of the GNU Affero General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// This program is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU Affero General Public License for more details.
//
// You should have received a copy of the GNU Affero General Public License
// along with this program.  If not, see <http://www.gnu.org/licenses/>.

/**
 * 基于真实对局推演的搜索。
 *
 * 做法：把当前局面序列化一份，针对若干个候选动作各开若干局"影子对局"，
 * 用一个廉价策略往后推进若干步（或整局），再用局面评估/胜负给候选动作打分。
 * 这就是最朴素的 rollout 搜索；因为引擎能从任意局面恢复（一次往返 ~0.2 ms），
 * 所以可以放心地在一个思考预算里跑掉几百条线。
 */

import {
  ActionValidity,
  createRpcResponse,
  type Action,
  type ActionRequest,
  type PbDiceType,
  type RpcRequest,
  type RpcResponse,
} from "@gi-tcg/typings";
import { DiceType } from "@gi-tcg/typings";
import {
  Game,
  createCardEntity,
  deserializeGameStateLog,
  serializeGameStateLog,
  exposeState,
  type PlayerState,
  type EntityState,
  type GameState,
} from "@gi-tcg/core";
import type { GameData } from "@gi-tcg/core/data";
import { decisionActions, decisionLog, decisionState } from "./observation";
import { readPosition } from "./position";
import { planPayments } from "./payment";
import { isPayable, createAi } from "./player";
import { costWeight, scoreActions } from "./evaluate";
import { DECK_LIBRARY, type LibraryDeck } from "./data/deck-library";
import { identityOf } from "./deck-identity";
import { poolOf } from "./pools";
import { memoryKey, type DecisionMemory } from "./memory";
import { getValueOptions, valueOf, type ValueOptions } from "./value";

export interface SearchCandidateStat {
  index: number;
  key: string;
  rollouts: number;
  wins: number;
  losses: number;
  draws: number;
  cutoffs: number;
  /** 平均得分：胜 +1 / 平 0 / 负 -1（截断的线用局面评估代替） */
  average: number;
  /** 候选的静态启发式分，用于平手时排序 */
  heuristic: number;
}

export interface SearchOptions {
  who: 0 | 1;
  data: GameData;
  /** 当前真实局面（内部状态，含完整信息） */
  state: GameState;
  /** 思考预算，毫秒 */
  budgetMs: number;
  /** Evaluation only: equal sample count per candidate, independent of clock speed. */
  worldsPerCandidate?: number;
  /** 随机源：推演策略的抖动，以及候选顺序 */
  rng?: () => number;
  /** 最多尝试几个候选动作 */
  maxCandidates?: number;
  /**
   * 每条线最多推进多少个动作（双方各算一个动作）。
   * 0 或不传表示一直下到分出胜负。
   */
  maxActions?: number;
  /** 决策记忆：命中且置信度高时直接复用，顺便压缩思考预算 */
  memory?: DecisionMemory;
  /**
   * 明牌模式：推演时直接使用真实隐藏信息（对手手牌、牌堆顺序）。
   * 默认 false，即"真实模式"——只按公开信息做确定性化采样。
   */
  perfectInformation?: boolean;
  /** 启发式先验分（index → score），用于融合排序与剪枝 */
  heuristicScores?: Map<number, number>;
  /** Deprecated: only perfectInformation=true permits private data. */
  realisticHidden?: boolean;
  cachedBudgetMs?: number;
  skipRolloutPreview?: boolean;
  /** 局面价值配置：查表 / 神经网络 / 旧版线性的开关 */
  valueOptions?: ValueOptions;
  log?: (message: string) => void;
}

export interface DeterminizeOptions {
  /** 见 `SearchOptions.realisticHidden` */
  realisticHidden?: boolean;
}

export interface SearchResult {
  chosenActionIndex: number;
  usedDice: PbDiceType[];
  candidates: SearchCandidateStat[];
  rollouts: number;
  elapsedMs: number;
  /** 是否命中了后台预计算的缓存（命中后仍会复核，但预算更短） */
  cacheHit?: boolean;
  /** 是否直接来自记忆（0 ms 出招） */
  cached: boolean;
}

// Only the public lineup selects a pool, never the opponent's true deck.
const candidatesByRules = new WeakMap<GameData, Map<string, LibraryDeck[]>>();
const samplingDecks = DECK_LIBRARY.filter(d => poolOf(identityOf(d.characters,d.cards)) === "train");
const genericIds = [...new Set(samplingDecks.flatMap(d => d.cards))].filter(id => id >= 332000 && id < 334000);
function matchingDecks(data: GameData, enemy: PlayerState) {
  const ids = enemy.characters.map(c => c.definition.id);
  const key = ids.join(",");
  const cache = candidatesByRules.get(data) ?? new Map<string, LibraryDeck[]>();
  candidatesByRules.set(data, cache);
  const cached = cache.get(key);
  if (cached) { return cached; }
  const exact = samplingDecks.filter(d => d.characters.join(",") === key);
  const same = exact.length ? exact : samplingDecks.filter(d => d.characters.every(id => ids.includes(id)));
  const pool = same.filter(d => d.cards.every(id => data.entities.has(id)));
  cache.set(key,pool);
  return pool;
}

/** Sample from a projected state. Initial decks are unordered knowledge, not future draws. */
export function sampleWorld(view: GameState, who: 0 | 1, rng: () => number): GameState {
  const random = 1 + Math.floor(rng() * 2147483646);
  const world = {...view, iterators:{id:view.iterators.id,random},config:{...view.config,randomSeed:random}};
  const sample = (p: PlayerState): PlayerState => {
    const mine = p.who === who;
    const decks = mine ? [] : matchingDecks(view.data,p);
    const guess = decks.length ? decks[Math.floor(rng()*decks.length)] : null;
    const initialPile = mine ? [...p.initialPile] : guess ? guess.cards.map(id => view.data.entities.get(id)!) :
      // Unknown lineup: generic events only. Do not recover hidden cards even if no deck matches.
      shuffle(genericIds.flatMap(id => {
        const def = view.data.entities.get(id);
        return def?.type === "eventCard" && id >= 332000 && id < 334000 ? [def] : [];
      }),rng).slice(0,30);
    if (!initialPile.length && (p.hands.length || p.pile.length)) { throw new Error("No simulation card pool"); }
    const pool = [...initialPile];
    const known = [...p.characters.flatMap(c => c.entities),...p.supports,...(mine ? p.hands : [])];
    for (const card of known) {
      const index = pool.findIndex(d => d.id === card.definition.id);
      if (index >= 0) { pool.splice(index,1); }
    }
    shuffleInPlace(pool,rng);
    const draw = () => createCardEntity(world, (pool.pop() ?? initialPile[Math.floor(rng()*initialPile.length)]).id);
    const hands = mine ? p.hands : Array.from({length:p.hands.length}, draw);
    const pile = Array.from({length:p.pile.length}, draw);
    const dice = mine || view.config.publicDice ? p.dice : p.dice.map(() => (1 + Math.floor(rng()*8)) as DiceType);
    return {...p, initialPile, hands, pile, dice};
  };
  return {...world,players:[sample(view.players[0]),sample(view.players[1])]};
}

export function determinizeState(state: GameState, who: 0 | 1, rng: () => number, _options: DeterminizeOptions = {}) {
  Object.assign(state, sampleWorld(decisionState(state,who),who,rng));
}

/** 32 位小 rng，给推演用 */
function makeRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: T[], rng: () => number): T[] {
  shuffleInPlace(items, rng);
  return items;
}

function shuffleInPlace<T>(items: T[], rng: () => number) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
}

/** 推演时用到的局面信息（只取推演策略需要的那一点） */
export interface RolloutContext {
  enemyCharacterIds: Set<number>;
  health: Map<number, number>;
}

function rolloutContext(state: GameState, side: 0 | 1): RolloutContext {
  const enemy = state.players[1 - side];
  return {
    enemyCharacterIds: new Set(enemy.characters.map((c) => c.id)),
    health: new Map(enemy.characters.map((c) => [c.id, c.variables.health])),
  };
}

/** 推演策略用的评分：能打死就优先打死，其余看伤害/费用 */
function rolloutPriority(action: Action, ctx: RolloutContext | null): number {
  if (action.action?.$case === "declareEnd") {
    return -1000;
  }
  if (action.preview.length === 0) {
    // 跳过预览的推演：按动作类型和费用粗排，够用即可
    const kind = action.action?.$case;
    const base =
      kind === "useSkill" ? 6 : kind === "playCard" ? 5 : kind === "switchActive" ? 3 : 1;
    const cost = (action.requiredCost ?? []).reduce((sum, req) => sum + req.count, 0);
    return base - cost * 0.2;
  }
  const summary = action.preview.reduce(
    (acc, preview) => {
      const mutation = preview.mutation;
      if (mutation?.$case !== "damage" || mutation.value.healKind !== 0) {
        return acc;
      }
      const { targetId, value, causeDefeated } = mutation.value;
      const isEnemy = ctx ? ctx.enemyCharacterIds.has(targetId) : true;
      if (!isEnemy) {
        return acc;
      }
      const health = ctx?.health.get(targetId);
      const lethal = causeDefeated || (health !== undefined && value >= health);
      return {
        damage: acc.damage + value,
        kills: acc.kills + (lethal ? 1 : 0),
        reactions: acc.reactions + (mutation.value.reactionType !== 0 ? 1 : 0),
      };
    },
    { damage: 0, kills: 0, reactions: 0 },
  );
  const creates = action.preview.filter(
    (preview) => preview.mutation?.$case === "createEntity",
  ).length;
  return (
    summary.damage * 1.1 +
    summary.kills * 12 +
    summary.reactions * 0.8 +
    creates * 0.3 -
    costWeight(action.requiredCost) * 0.12
  );
}

/** 给动作取一个稳定的"指纹"，用来在恢复后的局面里找回同一个动作 */
export function actionKey(action: Action): string {
  const act = action.action;
  switch (act?.$case) {
    case "useSkill":
      return `skill:${act.value.skillDefinitionId}:${act.value.targetIds.join(",")}`;
    case "playCard":
      return `card:${act.value.cardId}:${act.value.targetIds.join(",")}`;
    case "switchActive":
      return `switch:${act.value.characterId}`;
    case "elementalTuning":
      return `tune:${act.value.removedCardId}`;
    case "declareEnd":
      return "end";
    default:
      return "unknown";
  }
}

/**
 * 推演用的廉价策略：不读局面，只看请求本身。
 * 目标是快（约 5 ms 一个动作）而不是强——强的那部分交给搜索。
 */
export function fastReply(
  request: RpcRequest,
  pendingKey: string | null,
  rng: () => number,
  ctx: RolloutContext | null = null,
): RpcResponse {
  const payload = request.request;
  if (!payload) {
    throw new Error("empty request");
  }
  switch (payload.$case) {
    case "action": {
      const actions = decisionActions(payload.value.action);
      if (pendingKey !== null) {
        const exact = actions.findIndex((a) => isPayable(a) && actionKey(a) === pendingKey);
        if (exact >= 0) {
          return createRpcResponse("action", {
            chosenActionIndex: exact,
            usedDice: [...actions[exact].autoSelectedDice],
          });
        }
        throw new Error("Forced action unavailable");
      }
      const valid = actions.flatMap((action, index) =>
        action.validity === ActionValidity.VALID && isPayable(action) ? [index] : [],
      );
      if (!valid.length) { throw new Error("No payable reply"); }
      // 用抖动版的优先级做软最大化，保证不同的推演线不完全一样
      const best = valid.reduce((acc, index) => {
        const score = rolloutPriority(actions[index], ctx) + (rng() - 0.5) * 1.5;
        const bestScore =
          rolloutPriority(actions[acc], ctx) + (rng() - 0.5) * 1.5;
        return score > bestScore ? index : acc;
      });
      return createRpcResponse("action", {
        chosenActionIndex: best,
        usedDice: [...actions[best].autoSelectedDice],
      });
    }
    case "chooseActive":
      return createRpcResponse("chooseActive", {
        activeCharacterId: payload.value.candidateIds[0] ?? 0,
      });
    case "rerollDice":
      return createRpcResponse("rerollDice", { diceToReroll: [] });
    case "switchHands":
      return createRpcResponse("switchHands", { removedHandIds: [] });
    case "selectCard":
      return createRpcResponse("selectCard", {
        selectedDefinitionId: payload.value.candidateDefinitionIds[0] ?? 0,
      });
    case "selectOption":
      return createRpcResponse("selectOption", { selectedIndex: 0 });
  }
}

/**
 * 谁更占优，返回 [-1, 1]。
 *
 * 具体算法在 `value.ts`：手工特征（默认）→ 可选叠加历史胜率查表 → 可选叠加小神经网络，
 * 三层都能单独开关，用 `configureValue` 配置。
 */
export function evaluateState(state: GameState, who: 0 | 1): number {
  return valueOf(state, who);
}

/**
 * 对当前局面做一次有时间上限的搜索，返回要执行的动作。
 *
 * 预算分配是"轮流给每个候选一次推演"，候选多时也不会把时间全花在第一手上。
 */
/** 后台预计算好的决策：局面指纹 → 推荐动作 */
const precomputed = new Map<string, { actionKey: string; at: number }>();
let cacheHitCount = 0;
/** 取走并清零「后台预计算命中」计数（实验统计用） */
export function takeCacheHitCount(): number {
  const value = cacheHitCount;
  cacheHitCount = 0;
  return value;
}
const PRECOMPUTE_TTL_MS = 5 * 60_000;

/** 记录后台算好的一手（供下一回合命中） */
export function recordPrecomputed(state: GameState, actionKeyValue: string): void {
  const key = JSON.stringify(serializeGameStateLog([{ state, canResume: true }]));
  precomputed.set(key, { actionKey: actionKeyValue, at: Date.now() });
  if (precomputed.size > 64) {
    const oldest = [...precomputed.entries()].sort((a, b) => a[1].at - b[1].at)[0];
    if (oldest) precomputed.delete(oldest[0]);
  }
}

function lookupPrecomputed(stateKey: string): string | null {
  const hit = precomputed.get(stateKey);
  if (!hit) return null;
  if (Date.now() - hit.at > PRECOMPUTE_TTL_MS) {
    precomputed.delete(stateKey);
    return null;
  }
  return hit.actionKey;
}


/**
 * 后台预计算：从当前局面出发，模拟「我方这一手 → 对手最可能的回应」，
 * 到达我方下一个决策点后跑一次短搜索，把结论写进缓存。
 * 前台轮到那个局面时，就能用更短的时间复核。
 */
export async function precomputeLine(
  request: ActionRequest,
  options: SearchOptions & { ourActionKey?: string },
): Promise<{ recorded: boolean }> {
  const { who, data, state } = options;
  const budgetMs = options.budgetMs ?? 2000;
  const wanted = options.ourActionKey ?? null;
  if (wanted === null || options.perfectInformation !== true) {
    return { recorded: false };
  }
  const serialized = JSON.stringify(
    serializeGameStateLog([{ state, canResume: true }]),
  );
  const restored = deserializeGameStateLog(data, JSON.parse(serialized))[0].state;
  const game = new Game(restored, { silent: true, skipPreview: true, resumeAtActionRequest: true });
  const rng = makeRng(Math.floor(Math.random() * 0x7fffffff));
  let forced = false;
  const captured: {state?: GameState; request?: ActionRequest} = {};
  for (const seat of [0, 1]) {
    game.players[seat].io = {
      notify: () => {},
      rpc: async (rpcRequest: RpcRequest) => {
        if (rpcRequest.request?.$case === "action") {
          const body = rpcRequest.request.value;
          if (seat === who && !forced) {
            // 我方这一手按前台选定的动作走
            const index = body.action.findIndex((action) => actionKey(action) === wanted);
            if (index >= 0) {
              forced = true;
              return createRpcResponse("action", {
                chosenActionIndex: index,
                usedDice: [...body.action[index].autoSelectedDice],
              });
            }
          }
          if (seat === who && forced && !captured.state) {
            // 再次轮到我方 → 这就是要预计算的局面
            captured.state = game.state;
            captured.request = rpcRequest.request.value;
          }
        }
        return fastReply(rpcRequest, null, rng);
      },
    };
  }
  await game.start().catch(() => void 0);
  const {state:capturedState,request:capturedRequest} = captured;
  if (!capturedState || !capturedRequest) {
    return { recorded: false };
  }
  const result = await searchBestAction(capturedRequest, {
    ...options,
    state: capturedState,
    budgetMs,
    memory: undefined,
    cachedBudgetMs: undefined,
  });
  const chosen = capturedRequest.action[result.chosenActionIndex];
  if (!chosen) {
    return { recorded: false };
  }
  recordPrecomputed(capturedState, actionKey(chosen));
  return { recorded: true };
}

export async function searchBestAction(
  request: ActionRequest,
  options: SearchOptions,
): Promise<SearchResult> {
  const startedAt = Date.now();
  const { who, data, budgetMs } = options;
  const open = options.perfectInformation === true;
  const state = open ? options.state : decisionState(options.state,who);
  const value = {...getValueOptions(),...options.valueOptions};
  // Unversioned custom priors/tables/weights are not interchangeable with
  // the default evaluator. Bypass reuse rather than guessing their identity.
  const memory = open || value.table || value.nn || value.onSample || options.heuristicScores
    ? undefined : options.memory;
  const rng = options.rng ?? Math.random;
  // 公共随机数：同一"推演序号"在所有候选上使用同一个种子，
  // 比较候选时面对的是同一批随机世界，方差小很多。
  const baseSeed = Math.floor(rng() * 0x7fffffff);
  const maxCandidates = options.maxCandidates ?? 8;
  const maxActions = options.maxActions ?? 0;
  const log = options.log ?? (() => {});
  const input = open ? request.action : decisionActions(request.action);
  const view = exposeState(who,state);
  const actions = planPayments(readPosition(view,who,input),input);

  const validIndexes = actions.flatMap((action, index) =>
    action.validity === ActionValidity.VALID && isPayable(action) ? [index] : [],
  );
  if (!validIndexes.length || state.phase !== "action" || state.currentTurn !== who) {
    throw new Error("Not a playable action decision");
  }
  const serialized = decisionLog(state,who,true);
  const worlds = options.worldsPerCandidate;
  if (worlds !== undefined && (!Number.isSafeInteger(worlds) || worlds < 1 || !options.rng || options.memory)) {
    throw new RangeError("Fixed search needs positive worlds, seeded RNG and no memory");
  }
  const cachedKey = open && worlds === undefined ? lookupPrecomputed(serialized) : null;
  const cachedIndex = cachedKey === null
    ? -1
    : actions.findIndex((action) => actionKey(action) === cachedKey);
  if (cachedIndex >= 0) {
    cacheHitCount += 1;
  }
  const scores = scoreActions(actions,validIndexes,{who,state:view,data});
  const priors = new Map(scores.map(({index,score}) => {
    const value = options.heuristicScores?.get(index) ?? score;
    if (!Number.isFinite(value)) { throw new RangeError("Invalid action prior"); }
    return [index,value + (index === cachedIndex ? 4 : 0)] as const;
  }));
  const priorOf = (index: number) => priors.get(index)!;
  const heuristicOrder = [...validIndexes].sort((a,b) => priorOf(b)-priorOf(a));
  // Preserve the best reply in each action family before filling extra slots.
  const families = new Set<string>();
  const first = heuristicOrder.filter(index => {
    const kind = actions[index].action?.$case ?? "";
    if (families.has(kind)) { return false; }
    families.add(kind);
    return true;
  });
  const candidates = [...new Set([...first,...heuristicOrder])].slice(0,Math.max(1,maxCandidates));
  const fallbackIndex = heuristicOrder[0] ?? 0;
  const fallback = {
    chosenActionIndex: fallbackIndex,
    usedDice: [...(actions[fallbackIndex]?.autoSelectedDice ?? [])],
  };
  if (candidates.length <= 1 || (worlds === undefined && budgetMs <= 0)) {
    return {
      ...fallback,
      candidates: [],
      rollouts: 0,
      elapsedMs: Date.now() - startedAt,
      cached: false,
    };
  }

  const scope = [who,state.versionBehavior,value.mode ?? 'v2',maxActions,maxCandidates,
    budgetMs,!!options.skipRolloutPreview].join(':');
  const key = memory ? `fair65:${scope}:${memoryKey(serialized, {action:[...actions]})}` : '';
  const remembered = memory?.get(key) ?? null;
  // 见过不止一次、且上次结论足够自信：直接复用，0 ms 出招
  // 同一局面反复得出同一手（决策稳定），或搜索给出的胜率很高，就零耗时复用
  if (
    remembered && Number.isFinite(remembered.confidence) &&
    remembered.visits >= 2 &&
    (remembered.sameCount >= 2 || remembered.confidence >= 0.7)
  ) {
    const cachedIndex = actions.findIndex(
      (action) => isPayable(action) && actionKey(action) === remembered.actionKey,
    );
    if (cachedIndex >= 0) {
      const cachedAction = actions[cachedIndex];
      memory?.record(
        key,
        remembered.actionKey,
        remembered.confidence,
        budgetMs,
      );
      return {
        chosenActionIndex: cachedIndex,
        usedDice: [...cachedAction.autoSelectedDice],
        candidates: [],
        rollouts: 0,
        elapsedMs: Date.now() - startedAt,
        cached: true,
      };
    }
  }
  // 经验越多、分支越少，越不需要想那么久
  const visits = remembered?.visits ?? 0;
  // 分支越少越不用算；见过的局面也越算越快
  const branchingScale =
    candidates.length <= 2 ? 0.25 : candidates.length <= 4 ? 0.6 : 1;
  // 后台算过的局面：前台只花一小段时间复核，剩下的时间省下来
  const cachedBudget =
    cachedIndex >= 0 ? Math.min(budgetMs, options.cachedBudgetMs ?? budgetMs * 0.35) : budgetMs;
  const effectiveBudget =
    cachedBudget * (visits === 0 ? 1 : visits === 1 ? 0.6 : 0.4) * branchingScale;

  const stats: SearchCandidateStat[] = candidates.map((index) => ({
    index,
    key: actionKey(actions[index]),
    rollouts: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    cutoffs: 0,
    average: 0,
    heuristic: priorOf(index),
  }));
  const scoreSums = candidates.map(() => 0);

  /** 跑一局影子对局 */
  const playout = async (statIndex: number, rolloutIndex: number) => {
    const policyRng = makeRng(baseSeed + rolloutIndex);
    const stat = stats[statIndex];
    const projected = deserializeGameStateLog(data,JSON.parse(serialized))[0].state;
    const restored = open ? projected : sampleWorld(projected,who,makeRng(baseSeed ^ (rolloutIndex + 0x53a9)));
    let actionCount = 0;
    let cutShort = false;
    let forced = false;
    const game = new Game(restored, {
      silent: true, resumeAtActionRequest: true,
      skipPreview: options.skipRolloutPreview ?? false,
      stopBeforeAction: () => {
        cutShort = maxActions > 0 && actionCount >= maxActions;
        return cutShort;
      },
    });
    for (const side of [0,1] as const) {
      const bot = createAi({who:side,data,seed:baseSeed+rolloutIndex+side,endPhase:false});
      game.players[side].io = { notify: () => {}, rpc: async req => {
        if (req.request?.$case === "action") {
          actionCount++;
          if (!forced) {
            if (side !== who) { throw new Error("Wrong first seat"); }
            const reply = fastReply(req,stat.key,policyRng);
            if (reply.response?.$case === "action") {
              reply.response.value.usedDice = [...actions[stat.index].autoSelectedDice];
            }
            forced = true;
            return reply;
          }
          if (options.skipRolloutPreview) {
            return fastReply(req,null,policyRng,rolloutContext(game.state,side));
          }
        }
        bot.notify({state:exposeState(side,game.state),mutation:[]});
        return bot.rpc(req);
      }};
    }
    let fault: Error | undefined;
    game.onIoError = error => { fault = error; };
    const winner = await game.start();
    if (fault) { throw fault; }
    if (!forced) { throw new Error("Candidate never executed"); }
    const score = cutShort
      ? valueOf(game.state, who, options.valueOptions)
      : winner === who
        ? 1
        : winner === null
          ? 0
          : -1;
    if (!Number.isFinite(score)) {
      throw new RangeError("Invalid rollout score");
    }
    stat.rollouts += 1;
    scoreSums[statIndex] += score;
    stat.average = scoreSums[statIndex] / stat.rollouts;
    if (cutShort) {
      stat.cutoffs += 1;
    } else if (winner === who) {
      stat.wins += 1;
    } else if (winner === null) {
      stat.draws += 1;
    } else {
      stat.losses += 1;
    }
  };

  const deadline = startedAt + effectiveBudget;
  let rollouts = 0;
  for (let world = 0; world < (worlds ?? 1); world++) {
    for (const index of stats.keys()) {
      if (worlds === undefined && Date.now() >= deadline) {
        break;
      }
      await playout(index, world);
      rollouts += 1;
    }
  }
  // 第二阶段：把剩余时间砸进当前前三名
  while (worlds === undefined && Date.now() < deadline) {
    const ranked = [...stats.keys()].sort(
      (a, b) => stats[b].average - stats[a].average,
    );
    const pool = ranked.slice(0, 3);
    const target = pool.reduce((acc, index) =>
      stats[index].rollouts < stats[acc].rollouts ? index : acc,
    );
    await playout(target, stats[target].rollouts);
    rollouts += 1;
  }

  // 推演结果和启发式先验加权融合，避免低预算下被噪声带偏
  const blended = stats.map((stat) => {
    if (stat.rollouts === 0) {
      return Number.NEGATIVE_INFINITY;
    }
    const prior =
      options.heuristicScores?.get(stat.index) ?? stat.heuristic;
    if (!Number.isFinite(prior)) {
      throw new RangeError("Invalid action prior");
    }
    return stat.average * 0.75 + Math.tanh(prior / 4) * 0.25;
  });
  const bestIndex = blended.reduce(
    (acc, score, index) => (score > blended[acc] ? index : acc),
    0,
  );
  const best = stats[bestIndex];
  log(
    `搜索完成：${rollouts} 条线 / ${stats.length} 个候选 / ${Date.now() - startedAt} ms，` +
      stats
        .map(
          (stat) =>
            `#${stat.index} ${(stat.average * 100).toFixed(0)}%（${stat.rollouts} 线）`,
        )
        .join(" "),
  );
  if (best.rollouts === 0) {
    return {
      ...fallback,
      candidates: stats,
      rollouts,
      elapsedMs: Date.now() - startedAt,
      cached: false,
    };
  }
  const chosen = actions[best.index];
  const elapsedMs = Date.now() - startedAt;
  memory?.record(
    key,
    actionKey(chosen),
    (best.average + 1) / 2,
    Math.max(budgetMs - elapsedMs, 0),
  );
  return {
    chosenActionIndex: best.index,
    usedDice: [...chosen.autoSelectedDice],
    candidates: stats,
    rollouts,
    elapsedMs,
    cached: false,
  };
}
