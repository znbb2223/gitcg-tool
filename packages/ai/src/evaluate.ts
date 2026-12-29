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
 * 一个"看着能打"的启发式评估器。
 *
 * 引擎在 `rpc("action")` 里会把所有候选动作连同样式化的结算预览（preview）
 * 一起发过来，所以 AI 不需要真的把局面模拟一遍——直接读预览里的伤害、
 * 击杀、元素反应就能做出相当合理的决策。
 */

import { CARD_PRIORS, CHARACTER_PRIORS } from "./data/experience-priors";
import { checkDice, chooseDiceValue } from "@gi-tcg/utils";
import type { GameData } from "@gi-tcg/core/data";
import { prioritizeSurvival } from "./survival";
import type { EndPlan } from './end-phase';
import {
  DiceType,
  PbReactionType,
  PbDamageType,
  PbEntityType,
  PbDiceRequirementType,
  PbModifyDirection,
  type Action,
  CHARACTER_TAG_DISABLE_SKILL,
  ActionValidity,
  type PbDiceRequirement,
  type PbGameState,
} from "@gi-tcg/typings";

/** 一次动作对某个护盾的影响：吸掉多少层、有没有直接打碎 */
export interface ShieldHit {
  chip: number;
  broken: number;
}

export interface PreviewSummary {
  /** Public preview after immunity/revival, not simply a damage packet reaching zero. */
  finishes: boolean;
  loses: boolean;
  activeHealth: number;
  activeKnockout: boolean;
  selfDamage: number;
  selfKills: number;
  activeDamage: number;
  /** 对敌方角色造成的伤害总和（已扣过护盾/减伤，引擎预览给的就是结算后的值） */
  damage: number;
  /** 预览中直接击杀的敌方角色数 */
  kills: number;
  /** 触发元素反应的次数 */
  reactions: number;
  /** 敌方身上的负面变化（挂元素、生成负面实体）估计值 */
  debuffs: number;
  /** 自己这边新增的实体（召唤物/支援/装备等）数量 */
  created: number;
  /** 自己的回复量 */
  healed: number;
  /** 敌方护盾的消耗，按护盾牌定义 id 分组——判断这面盾会不会自己消失得查数据 */
  shieldHits: Map<number, ShieldHit>;
  /** 我方新获得的护盾点数 */
  shieldGain: number;
  /** 穿透伤害量：无视护盾与减伤，对面叠盾时格外值钱 */
  piercing: number;
}

/** 引擎里 `shield N` 属性写的就是这个变量，护盾被消耗时它按 DECREASE 变化 */
const SHIELD_VAR_NAME = "shield";

/** 牌库里只要带这些变量，护盾就会自己消失（回合结束或次数用尽），不用急着拆 */
const TEMPORARY_SHIELD_VARS = ["duration", "usage"];

/** 只用到"按 id 查实体定义"的能力，避免把整个 GameData 拖进评分器 */
export interface ShieldDataSource {
  characters?: GameData["characters"];
  entities: {
    get(definitionId: number): { varConfigs?: Record<string, unknown> } | undefined;
  };
}

/** 护盾实体 id → 归属玩家；预览里的变量变化只带 entityId，得靠局面反查是谁的盾 */
function collectShieldOwners(state: PbGameState): Map<number, 0 | 1> {
  const owners = new Map<number, 0 | 1>();
  for (const who of [0, 1] as const) {
    const player = state.player[who];
    if (!player) {
      continue;
    }
    const entities = [
      ...player.character.flatMap((character) => character.entity),
      ...player.combatStatus,
    ];
    for (const entity of entities) {
      if (entity.variableName === SHIELD_VAR_NAME) {
        owners.set(entity.id, who);
      }
    }
  }
  return owners;
}

/** 某个玩家当前生效的护盾总层数（角色身上的 + 出战状态上的） */
function totalShieldOf(player: PbGameState["player"][number]): number {
  const shields = [
    ...player.character.flatMap((character) => character.entity),
    ...player.combatStatus,
  ].filter((entity) => entity.variableName === SHIELD_VAR_NAME);
  return shields.reduce((sum, entity) => sum + (entity.variableValue ?? 0), 0);
}

/**
 * 这面盾会不会自己消失。钟离「玉璋护盾」这类只有 `shield` 变量的盾，
 * 只能打到 0 才消失；带 duration/usage 的盾会自己到期，拆它就没那么值钱。
 * 没有牌库数据时按"只能打破"处理（当前版本数据里 29 面盾全是这种）。
 */
function isTemporaryShield(
  data: ShieldDataSource | undefined,
  definitionId: number,
): boolean {
  const variables = data?.entities.get(definitionId)?.varConfigs;
  return variables
    ? TEMPORARY_SHIELD_VARS.some((name) =>
        Object.keys(variables).some((key) => key.startsWith(name)),
      )
    : false;
}

function bumpShieldHit(
  hits: Map<number, ShieldHit>,
  definitionId: number,
  chip: number,
  broken: number,
): Map<number, ShieldHit> {
  const previous = hits.get(definitionId) ?? { chip: 0, broken: 0 };
  const next = new Map(hits);
  next.set(definitionId, {
    chip: previous.chip + chip,
    broken: previous.broken + broken,
  });
  return next;
}

/** 训练出的人类胜率先验；缺数据返回 null */
export function cardPrior(cardId: number): number | null {
  return CARD_PRIORS[cardId] ?? null;
}
export function characterPrior(characterId: number): number | null {
  return CHARACTER_PRIORS[characterId] ?? null;
}

/** 费用折算成"骰子当量"，能量和秘传额外加权 */
export function costWeight(cost: readonly PbDiceRequirement[]): number {
  return cost.reduce((sum, req) => {
    const weight =
      req.type === PbDiceRequirementType.ENERGY || req.type === PbDiceRequirementType.SPECIAL_ENERGY
        ? 1.5
        : req.type === PbDiceRequirementType.LEGEND
          ? 2.5
          : 1;
    return sum + req.count * weight;
  }, 0);
}

/** 把 action.preview 归纳成几个关键指标 */
export function summarizePreview(
  action: Action,
  who: 0 | 1,
  state: PbGameState,
): PreviewSummary {
  const enemyWho = 1 - who;
  const enemyCharacterIds = new Set(
    state.player[enemyWho]?.character.map((c) => c.id) ?? [],
  );
  const shieldOwners = collectShieldOwners(state);
  const hp = new Map(state.player.flatMap(p => p.character.map(c => [c.id, c.health] as const)));
  const defeated = new Set<number>();
  const active = state.player[who].activeCharacterId;

  const result = action.preview.reduce<PreviewSummary>(
    (summary, preview) => {
      const mutation = preview.mutation;
      if (!mutation) {
        return summary;
      }
      switch (mutation.$case) {
        case "damage": {
          const { targetId, value, causeDefeated, reactionType, healKind, damageType } =
            mutation.value;
          const before = hp.get(targetId);
          if (before === undefined) { return summary; }
          if (healKind !== 0 || damageType === PbDamageType.HEAL) {
            hp.set(targetId,before + value);
            if (value > 0) { defeated.delete(targetId); }
            return enemyCharacterIds.has(targetId)
              ? summary
              : { ...summary, healed: summary.healed + value };
          }
          const actual = Math.min(before,value);
          hp.set(targetId,before - actual);
          if (causeDefeated) { defeated.add(targetId); }
          if (!enemyCharacterIds.has(targetId)) {
            return {...summary,selfDamage:summary.selfDamage+actual};
          }
          return {
            ...summary,
            damage: summary.damage + actual,
            activeDamage: summary.activeDamage + (state.player[enemyWho].activeCharacterId === targetId ? actual : 0),
            reactions: summary.reactions + (reactionType !== 0 ? 1 : 0),
            piercing:
              summary.piercing + (damageType === PbDamageType.PIERCING ? actual : 0),
          };
        }
        case "applyAura": {
          return enemyCharacterIds.has(mutation.value.targetId)
            ? { ...summary, debuffs: summary.debuffs + 0.6 }
            : summary;
        }
        case "createEntity": {
          const { who: ownerWho, entity } = mutation.value;
          // 护盾状态：按层数计价，比"多了一个实体"更贴近实战收益
          const gainedShield =
            ownerWho === who && entity?.variableName === SHIELD_VAR_NAME
              ? (entity.variableValue ?? 0)
              : 0;
          if (ownerWho === enemyWho) {
            return { ...summary, debuffs: summary.debuffs + 0.6 };
          }
          return ownerWho === who
            ? {
                ...summary,
                // 饱腹限制下一次进食，不是新增的战力。
                created: summary.created + (entity?.definitionId === 303300 ? 0 : 1),
                shieldGain: summary.shieldGain + gainedShield,
              }
            : summary;
        }
        case "removeEntity": {
          const { who: ownerWho, entity } = mutation.value;
          if (ownerWho !== enemyWho || entity?.variableName !== SHIELD_VAR_NAME) {
            return summary;
          }
          // 破盾：永久盾只有打碎才过得去，值得单独记一笔
          return {
            ...summary,
            shieldHits: bumpShieldHit(summary.shieldHits, entity.definitionId, 0, 1),
          };
        }
        case "modifyEntityVar": {
          const { entityId, entityDefinitionId, variableName, direction, oldValue, variableValue } =
            mutation.value;
          if (hp.has(entityId)) {
            if (variableName === 'health') { hp.set(entityId,variableValue); }
            if (variableName === 'alive') {
              if (variableValue) { defeated.delete(entityId); }
              else { defeated.add(entityId); }
            }
          }
          // 敌方护盾被吃掉多少层：拆盾本身是有效进展，不该当成"白打"
          if (
            variableName !== SHIELD_VAR_NAME ||
            direction !== PbModifyDirection.DECREASE ||
            shieldOwners.get(entityId) !== enemyWho
          ) {
            return summary;
          }
          const chip = Math.max(oldValue - variableValue, 0);
          return chip > 0
            ? {
                ...summary,
                shieldHits: bumpShieldHit(summary.shieldHits, entityDefinitionId, chip, 0),
              }
            : summary;
        }
        default:
          return summary;
      }
    },
    {
      finishes:false,
      loses:false,
      activeHealth:0,
      activeKnockout:false,
      selfDamage: 0,
      selfKills: 0,
      activeDamage: 0,
      damage: 0,
      kills: 0,
      reactions: 0,
      debuffs: 0,
      created: 0,
      healed: 0,
      shieldHits: new Map<number, ShieldHit>(),
      shieldGain: 0,
      piercing: 0,
    },
  );
  const living = (seat:number) => state.player[seat].character.filter(c => !c.defeated && c.health>0);
  const mine = living(who), theirs = living(enemyWho);
  const down = (id:number) => defeated.has(id) && hp.get(id)===0;
  result.kills = theirs.filter(c=>down(c.id)).length;
  result.selfKills = mine.filter(c=>down(c.id)).length;
  result.activeHealth = active===undefined ? 0 : hp.get(active) ?? 0;
  const enemyActive=state.player[enemyWho].activeCharacterId;
  result.activeKnockout = enemyActive!==undefined && down(enemyActive);
  const wiped = (seat:number) => state.player[seat].character.every(c => hp.get(c.id)===0);
  result.finishes = result.kills>0 && wiped(enemyWho) && !wiped(who);
  result.loses = result.selfKills>0 && wiped(who) && !wiped(enemyWho);
  return result;
}


export interface AiWeights {
  damage: number;
  kills: number;
  debuffs: number;
  created: number;
  healed: number;
  cardValue: number;
  /** 每点被打掉的敌方护盾（拆盾给后续伤害开路） */
  shieldChip: number;
  /** 每打碎一个敌方护盾（永久盾只有打碎才过得去） */
  shieldBreak: number;
  /** 每点我方获得的护盾（护盾吸收的伤害等价于回血） */
  shieldGain: number;
  /** 每点穿透伤害的额外加成；只在对面有盾时生效 */
  piercing: number;
  /** 卡牌胜率先验的权重（来自训练经验库） */
  cardPrior: number;
  /** 角色胜率先验的权重（换人、选谁出战） */
  charPrior: number;
  /** 骰子经济：己方骰子比对方多时更激进（每多 1 个骰子的加成） */
  diceEcon: number;
  /** 场面差：场面落后时，铺召唤物/支援更值钱（每落后 1 个单位的加成） */
  boardPressure: number;
}

export const DEFAULT_AI_WEIGHTS: AiWeights = {
  damage: 1.1,
  kills: 12,
  debuffs: 0.4,
  created: 0.45,
  healed: 0.5,
  cardValue: 0.7,
  shieldChip: 0.6,
  shieldBreak: 1,
  shieldGain: 0.3,
  piercing: 0.3,
  cardPrior: 0.6,
  charPrior: 0.4,
  diceEcon: 0.05,
  boardPressure: 0.12,
};

export interface ScoreContext {
  endPlan?: EndPlan;
  who: 0 | 1;
  state: PbGameState;
  actions?: readonly Action[];
  /** 噪声幅度；平手时用来制造一点随机性 */
  noise?: number;
  rng?: () => number;
  /** 可配置的评分权重（AI 设置页） */
  weights?: Partial<AiWeights>;
  /** 牌库数据：用来判断对面上的是"只能打破"的盾还是"会自己到期"的盾 */
  data?: ShieldDataSource;
  /** 作者攻略里点名优先出的牌：给一点出牌加成（不改变其他评分） */
  authorCards?: ReadonlySet<number>;
  /** 上面那批牌的加成幅度 */
  authorBonus?: number;
  /** 本地对局经验：单卡胜率先验（cardId → -0.3..0.3 的加成） */
  cardPriors?: ReadonlyMap<number, number>;
}

export interface ScoredAction {
  index: number;
  score: number;
  reason: string;
}

// Preserve the last live copy. A winning conversion is still allowed even
// when its only payment is a talent, a legend or a generated combo card.
function tuningLoss(ctx: ScoreContext, removed: number) {
  const me = ctx.state.player[ctx.who];
  const card = me.handCard.find(c => c.id === removed);
  if (!card || me.handCard.some(c => c.id !== removed && c.definitionId === card.definitionId)) { return 0; }
  const id = card.definitionId;
  if (card.definitionCost.some(r => r.type === DiceType.Legend) || ctx.authorCards?.has(id)) { return 1.8; }
  if (id === 111161 || id === 111163) {
    return me.character.some(c => !c.defeated && c.definitionId === 1116) ? 1.3 : 0;
  }
  if (me.character.some(c => !c.defeated && Math.floor(id / 10) === 20000 + c.definitionId)) {
    return 1.1;
  }
  if (id === 333003 && me.character.some(c => !c.defeated && c.health <= 3)) { return 1; }
  if (id === 332005 && me.character.some(c => c.defeated)) { return 0.9; }
  return 0;
}

// A support slot is not free when it displaces a live source of cards or
// stored resources. Give immediate/triggered effects a chance independently.
function supportAdjustment(ctx: ScoreContext, id: number, targets: readonly number[]) {
  const me = ctx.state.player[ctx.who];
  const nextRound = [321003, 321011, 321035, 322008, 322014].includes(id);
  // Standard rules end on the step to round 15: round 14 is the last action phase.
  if (nextRound && ctx.state.roundNumber >= 14) { return -6; }
  const last = me.character.filter(c => !c.defeated);
  if (nextRound && last.length === 1 && last[0].health <= 3 && !ctx.state.player[1-ctx.who].declaredEnd) { return -2; }
  const replaced = me.support.find(e => targets.includes(e.id));
  if (!replaced) {
    if (id === 322002 && (last.length < 2 || me.support.some(e => e.definitionId === id))) { return -3; }
    return id === 321003 && me.handCard.length <= 4 ? 0.55 : 0;
  }
  if (replaced.definitionId === id) { return -3; }
  const equipmentInHand = me.handCard.some(c => c.definitionId >= 310000 && c.definitionId < 320000);
  if (replaced.definitionId === 321013 && !equipmentInHand) { return -0.1; }
  const invested = replaced.variableName === 'count' && (replaced.variableValue ?? 0) > 0;
  const draws = replaced.definitionId === 321001 || (replaced.definitionId === 321016 && me.handCard.length <= 3);
  return invested || draws ? -2.5 : -1.15;
}

/**
 * 给一个候选动作打分。分数越高越想执行。
 * 权重是拍脑袋定的，但每一项都有明确理由，方便后续调参。
 */
export function scoreAction(
  action: Action,
  ctx: ScoreContext,
  summary = summarizePreview(action,ctx.who,ctx.state),
): { score: number; reason: string } {
  const { who, state } = ctx;
  const me = state.player[who];
  const enemy = state.player[1 - who];
  const cost = costWeight(action.requiredCost);
  const myActive = me?.character.find((c) => c.id === me.activeCharacterId);
  const notes: string[] = [];

  // 局面层面的三个系数：抢血、卡差、节奏
  const weights = { ...DEFAULT_AI_WEIGHTS, ...(ctx.weights ?? {}) };
  const enemyHp = enemy?.character.reduce(
    (sum, character) => sum + Math.max(character.health, 0),
    0,
  ) ?? 30;
  const myHp = me?.character.reduce(
    (sum, character) => sum + Math.max(character.health, 0),
    0,
  ) ?? 30;
  /** 对面血越少，打伤害越值钱；我们自己血少时要更谨慎地换血 */
  const raceFactor = enemyHp <= 15 ? 1.35 : enemyHp <= 22 ? 1.18 : 1.0;
  const caution = myHp <= 12 ? 0.9 : 1.0;
  /** 手牌少的时候别乱甩牌，卡差会崩 */
  const cardPressure = (me?.handCard.length ?? 0) <= 2 ? -0.35 : 0;
  /** 快速行动不交节奏 */
  const speedBonus = action.isFast ? 0.25 : 0;
  /**
   * 骰子经济：己方骰子比对方多时，进攻更划算（对面没资源反击）；
   * 少于对方时保守一点，避免把骰子浪费在收益不确定的动作上。
   */
  const diceGap =
    (me?.dice.length ?? 0) - (enemy?.dice.length ?? 0);
  const diceEcon =
    1 + Math.max(-0.15, Math.min(0.25, diceGap * weights.diceEcon));
  /**
   * 场面差：对面召唤物/支援更多时，自己铺场的边际价值更高（追平场面）；
   * 自己场面领先时，铺场收益递减，不如直接打伤害。
   */
  // 注意：预览局面里字段名是 summon/support（单数），不是 summons/supports
  const boardGap =
    (enemy?.summon?.length ?? 0) +
    (enemy?.support?.length ?? 0) -
    ((me?.summon?.length ?? 0) + (me?.support?.length ?? 0));
  const boardPressure =
    1 + Math.max(-0.2, Math.min(0.45, boardGap * weights.boardPressure));
  // 攻略里的"斩杀线"：把对面出战角色压到 3 血以内，下一动就很危险
  const enemyActive = enemy?.character.find(
    (character) => character.id === enemy.activeCharacterId,
  );
  const pressureBonus =
    enemyActive && summary.activeDamage > 0 && enemyActive.health - summary.activeDamage <= 3
      ? 0.8
      : 0;
  /** 对面有盾时，穿透伤害是唯一能稳定推进的伤害来源 */
  const enemyShield = enemy ? totalShieldOf(enemy) : 0;
  // 永久盾（只能打到 0）拆一点就是一点进展；会自己到期的盾拆了纯亏节奏，只给零头
  let shieldChip = 0;
  let shieldBreak = 0;
  let shieldScore = summary.shieldGain * weights.shieldGain;
  for (const [definitionId, hit] of summary.shieldHits) {
    const temporary = isTemporaryShield(ctx.data, definitionId);
    shieldChip += hit.chip;
    shieldBreak += hit.broken;
    shieldScore += temporary
      ? hit.chip * weights.shieldChip * 0.25
      : hit.chip * weights.shieldChip + hit.broken * weights.shieldBreak;
  }
  if (enemyShield > 0) {
    shieldScore += summary.piercing * weights.piercing;
  }
  if (shieldChip > 0) {
    notes.push(`拆盾${shieldChip}`);
  }
  if (shieldBreak > 0) {
    notes.push(`破盾${shieldBreak}`);
  }
  if (summary.piercing > 0 && enemyShield > 0) {
    notes.push(`穿透${summary.piercing}`);
  }

  const score = (() => {
    const act = action.action;
    if (!act) {
      return 0;
    }
    switch (act.$case) {
      case "useSkill": {
        const damageScore =
          summary.damage * weights.damage * raceFactor * caution * diceEcon +
          summary.kills * weights.kills +
          action.preview.reduce((sum,{mutation:m}) => {
            if (m?.$case !== "damage" || !m.value.reactionType || !enemy.character.some(c=>c.id===m.value.targetId)) { return sum; }
            // Damage already includes melt/vaporize. Control needs a live target and a turn left.
            if (m.value.reactionType === PbReactionType.FROZEN && !enemy.declaredEnd && !m.value.causeDefeated) { return sum+2; }
            if (m.value.reactionType === PbReactionType.OVERLOADED && !enemy.declaredEnd && enemyActive?.energy) { return sum+1; }
            return sum+0.4;
          },0) +
          pressureBonus +
          summary.debuffs * (weights.debuffs / 0.4) * 0.4 +
          summary.created * (weights.created / 0.45) * 0.3 * boardPressure +
          summary.healed * weights.healed -
          cost * 0.12 +
          shieldScore +
          // 伤害全被护盾吃掉不等于白打：至少拆了盾，不能再按"空过"罚分
          (summary.damage === 0 && cost > 0 && shieldChip === 0 && !summary.healed && !summary.created ? -0.8 : 0) +
          // 伤害被护盾吃掉时，能挂状态/铺召唤物的技能仍然有价值
          (summary.damage === 0 &&
          (summary.debuffs > 0 || summary.created > 0)
            ? 0.6
            : 0);
        notes.push(
          `伤害${summary.damage}`,
          ...(summary.kills ? [`击杀${summary.kills}`] : []),
          `费${cost}`,
        );
        return damageScore;
      }
      case "playCard": {
        if (act.value.willBeEffectless) {
          notes.push("无效果");
          return -8;
        }
        const value =
          summary.damage * (weights.damage / 1.1) * raceFactor * caution +
          summary.kills * weights.kills +
          summary.debuffs * (weights.debuffs / 0.4) * 0.4 +
          summary.created * (weights.created / 0.45) * 0.45 * boardPressure +
          summary.healed * (weights.healed / 0.5) * 0.5 +
          shieldScore +
          // 经验库先验：历史胜率高的牌，同等条件下优先
          ((cardPrior(act.value.cardDefinitionId) ?? 0.5) - 0.5) * weights.cardPrior +
          // 本地经验：打过的对局里胜率高的牌，轻微加权（幅度受 cardPriors 限制）
          (ctx.cardPriors?.get(act.value.cardDefinitionId) ?? 0) +
          // 作者攻略点名优先出的牌：轻微加权，不盖过斩杀/清场判断
          (ctx.authorCards?.has(act.value.cardDefinitionId) ? (ctx.authorBonus ?? 0.35) : 0) +
          // 打牌基础分：装备/支援/事件即使没有即时收益，也有长期价值。
          (action.preview.length === 0 ? weights.cardValue : weights.cardValue * 0.5) +
          cardPressure +
          speedBonus -
          cost * 0.1;
        notes.push(`出牌${act.value.cardDefinitionId}`, `费${cost}`);
        if (me.handCard.some(c => c.id === act.value.cardId && c.type === PbEntityType.SUPPORT)) {
          return value + supportAdjustment(ctx, act.value.cardDefinitionId, act.value.targetIds);
        }
        return value;
      }
      case "switchActive": {
        const switchTo = me?.character.find(
          (c) => c.id === act.value.characterId,
        );
        const activeHp = myActive?.health ?? 0;
        const targetHp = switchTo?.health ?? 0;
        const priorBonus =
          (characterPrior(act.value.characterDefinitionId) ?? 0.5) * weights.charPrior -
          0.5 * weights.charPrior;
        notes.push(`换人${activeHp}→${targetHp}`);
        // 攻略共识：主动切人要花 1 个骰子，收益不到 1 骰就别切；
        // 只有"保核心/躲斩杀"这种收益明确的操作才值得
        if (switchTo && (switchTo.tags & CHARACTER_TAG_DISABLE_SKILL)) { return -3; }
        if (myActive && (myActive.tags & CHARACTER_TAG_DISABLE_SKILL) && me.dice.length >= cost + 3) {
          return 2 + speedBonus;
        }
        if (activeHp <= 4 && targetHp > activeHp && !enemy.declaredEnd && enemy.dice.length >= 3) {
          return 1.4 - cost * 0.1 + priorBonus + speedBonus;
        }
        if (targetHp <= 2) {
          return -2 - cost * 0.1;
        }
        // 满血空切没有收益：对面没在斩杀线上时，硬切只是浪费一次行动
        if (activeHp > 4 && targetHp <= activeHp) {
          return -1.6 - cost * 0.1;
        }
        return -0.9 - cost * 0.1 + priorBonus;
      }
      case "elementalTuning": {
        const {removedCardId,targetDice} = act.value;
        const card = me.handCard.find(c => c.id === removedCardId);
        const matching = me.dice.filter(d => d === targetDice || d === 8).length;
        const unlock = ctx.actions?.some(a => {
          if (a.action?.$case !== "useSkill" || a.validity !== ActionValidity.NO_DICE) { return false; }
          const dice = a.requiredCost.filter(r => r.type <= PbDiceRequirementType.ALIGNED);
          return dice.every(r => r.type === 0 || Number(r.type) === targetDice) &&
            dice.reduce((sum,r) => sum+r.count,0) <= me.dice.length &&
            dice.some(r => Number(r.type) === targetDice && r.count === matching + 1) &&
            a.requiredCost.every(r => r.type <= 8 || r.count <= (myActive?.energy ?? 0));
        });
        const duplicate = me.handCard.some(c => c.id !== removedCardId && c.definitionId === card?.definitionId);
        return (unlock ? 1.6 : -1.5) + (duplicate ? 0.9 : 0) - tuningLoss(ctx, removedCardId) - (ctx.cardPriors?.get(card?.definitionId ?? 0) ?? 0);
      }
      case "declareEnd": {
        const diceLeft = me?.dice.length ?? 0;
        notes.push("结束回合");
        return (enemy.declaredEnd ? 0 : 0.35) - (diceLeft >= 3 ? 0.5 : 0);
      }
      default:
        return 0;
    }
  })();

  const jitter =
    ctx.noise && ctx.rng ? (ctx.rng() - 0.5) * ctx.noise : 0;
  const net = score + jitter - summary.selfDamage * weights.damage - summary.selfKills * weights.kills;
  if (!Number.isFinite(net)) { throw new RangeError("Invalid action score"); }
  return { score: net, reason: notes.join(" ") };
}

// A one-round buff needs a concrete follow-up. Use the actual payment,
// not just the number of dice before playing the card.
function checkFollowUps(actions: readonly Action[], rows: ScoredAction[],
  previews: readonly PreviewSummary[], ctx: ScoreContext) {
  const me = ctx.state.player[ctx.who];
  const enemy = ctx.state.player[1 - ctx.who];
  const active = me.character.find(c => c.id === me.activeCharacterId);
  if (!active) { return; }
  const empty = new Set<DiceType>();
  const base = rows.map(r => r.score);
  for (const [i, row] of rows.entries()) {
    const card = actions[row.index];
    const act = card.action;
    if (act?.$case !== 'playCard' || act.value.willBeEffectless || !card.isFast) { continue; }
    const id = act.value.cardDefinitionId;
    const result = previews[i];
    if (result.damage || result.healed || result.shieldGain || result.kills) { continue; }
    const target = me.character.find(c => act.value.targetIds.includes(c.id));
    if ((id === 333005 || id === 333006) && target && target.health >= target.maxHealth) {
      row.score = -8;
      row.reason += ' 满血纯治疗';
      continue;
    }
    const wind = id === 330004;
    const burst = id === 333002;
    if (!wind && !burst && id !== 333001 && id !== 333010) { continue; }
    const left = [...me.dice] as DiceType[];
    for (const d of card.autoSelectedDice) {
      const j = left.indexOf(d as DiceType);
      if (j >= 0) { left.splice(j, 1); }
    }
    const skills = ctx.data?.characters?.get(active.definitionId)?.skills;
    if (!wind && !skills) { continue; }
    let follow = -1;
    for (const [j, next] of rows.entries()) {
      const skill = actions[next.index];
      const use = skill.action;
      const outcome = previews[j];
      if (use?.$case !== 'useSkill' || outcome.loses || outcome.selfKills) { continue; }
      if (wind) {
        if (enemy.declaredEnd || !outcome.kills || outcome.finishes || skill.isFast ||
            left.length - skill.autoSelectedDice.length < 3) { continue; }
      } else {
        if (target?.id !== active.id || !outcome.activeDamage || outcome.activeKnockout ||
            !skills?.some(s => s.id === use.value.skillDefinitionId && s.triggerOn === 'initiative' &&
              s.skillType === (burst ? 'burst' : 'normal'))) { continue; }
        const cost = new Map(skill.requiredCost.map(r => [r.type as DiceType, r.count] as const));
        if (!checkDice(cost, chooseDiceValue(cost, left, empty, empty, empty))) { continue; }
      }
      if (follow < 0 || base[j] > base[follow]) { follow = j; }
    }
    if (follow < 0) {
      row.score = -8;
      row.reason += ' 无可兑现的当回合后续';
    } else {
      row.score = Math.max(row.score, base[follow] + (burst ? 1.5 : 0.6));
      row.reason += ' 可接对应技能';
    }
  }
}

/** 给所有合法动作打分（按传入顺序返回） */
export function scoreActions(
  actions: readonly Action[],
  validIndexes: readonly number[],
  ctx: ScoreContext,
): ScoredAction[] {
  const immediate = validIndexes.map(index=>summarizePreview(actions[index],ctx.who,ctx.state));
  const scored = validIndexes.map((index,i) => {
    const { score, reason } = scoreAction(actions[index], {...ctx, actions},immediate[i]);
    return { index, score, reason };
  });
  const ranked = () => {
    checkFollowUps(actions, scored, immediate, ctx);
    const rankedActions = prioritizeSurvival(actions,scored,immediate,ctx);
    if (rankedActions.some(r=>!Number.isFinite(r.score))) { throw new RangeError('Invalid tactical score'); }
    return rankedActions;
  };
  const me = ctx.state.player[ctx.who];
  const active = me.character.find(c=>c.id===me.activeCharacterId);
  if (!active || active.defeated || (active.tags & CHARACTER_TAG_DISABLE_SKILL)) { return ranked(); }
  const blocked = actions.filter(a=>a.action?.$case === "useSkill" &&
    (a.validity===ActionValidity.NO_DICE || a.validity===ActionValidity.NO_ENERGY));
  if (!blocked.length || immediate.some(s=>s.kills && !s.selfKills)) { return ranked(); }
  const empty = new Set<DiceType>();
  const bestNow = Math.max(0,...scored.map(r=>r.score));
  const bestDamage = Math.max(0,...immediate.map(s=>s.damage));
  const previews=new Map<Action,PreviewSummary>();
  // Count physical cards, not definitions or duplicate action rows. A long
  // conversion is only a reachability estimate: return one choice and rescore
  // after every real onDispose, payment and public state change.
  const fodder=new Map<number,Set<number>>();
  for (const [i,row] of scored.entries()) {
    const option=actions[row.index],act=option.action;
    if (act?.$case!=='elementalTuning' || !option.isFast || immediate[i].selfDamage || immediate[i].selfKills) { continue; }
    const card=me.handCard.find(c=>c.id===act.value.removedCardId);
    if (!card || card.definitionCost.some(r=>r.type===DiceType.Legend) || ctx.authorCards?.has(card.definitionId)) { continue; }
    const target=act.value.targetDice;
    const ids=fodder.get(target)??new Set<number>();
    ids.add(card.id);
    fodder.set(target,ids);
  }
  for (const [i,row] of scored.entries()) {
    const option=actions[row.index];
    const act=option.action;
    if (!option.isFast || immediate[i].selfDamage || !act) { continue; }
    if (act.$case!=='elementalTuning' && (act.$case!=='playCard' || act.value.willBeEffectless)) { continue; }
    const left=me.dice.slice() as DiceType[];
    for (const die of option.autoSelectedDice) {
      const index=left.indexOf(die as DiceType);
      if (index<0) { throw new Error("Missing payment die"); }
      left.splice(index,1);
    }
    let energy=active.energy;
    if (act.$case==='playCard') {
      for (const {mutation:m} of option.preview) {
        if (m?.$case==='switchActive' && m.value.who===ctx.who) { energy=-1;break; }
        if (m?.$case==='modifyEntityVar' && m.value.entityId===active.id && m.value.variableName==='energy') {
          energy=m.value.variableValue;
        }
      }
      if (energy<=active.energy) { continue; }
    } else { left.push(act.value.targetDice as DiceType); }
    for (const skill of blocked) {
      const need=skill.requiredCost.find(r=>r.type===DiceType.Energy || r.type===DiceType.SpecialEnergy)?.count ?? 0;
      if (energy<need || (act.$case==='playCard' && active.energy>=need)) { continue; }
      const cost=new Map(skill.requiredCost.map(r=>[r.type as DiceType,r.count] as const));
      const pays=(dice:DiceType[])=>checkDice(cost,chooseDiceValue(cost,dice,empty,empty,empty));
      const future=previews.get(skill)??summarizePreview(skill,ctx.who,ctx.state);
      previews.set(skill,future);
      let steps=1;
      if (!pays(left)) {
        if (act.$case!=='elementalTuning') { continue; }
        const target=act.value.targetDice as DiceType;
        const ids=fodder.get(target);
        if (!ids?.has(act.value.removedCardId) || ids.size<2) { continue; }
        const limit=Math.min(ids.size,future.finishes?4:2);
        const trial=[...left];
        let reachable=false;
        while (steps<limit) {
          const replace=trial.findIndex(d=>d!==DiceType.Omni && d!==target);
          if (replace<0) { break; }
          trial[replace]=target;
          steps++;
          if (pays(trial)) { reachable=true; break; }
        }
        if (!reachable) { continue; }
      }
      if (future.selfKills || (!need && !future.kills && (!future.reactions || future.damage<=bestDamage))) { continue; }
      if (need && !future.kills && (bestDamage>=5 || (skill.preview.length && future.damage<=bestDamage && !future.healed && !future.created))) { continue; }
      // Resource reachability is only a prior. The next RPC rechecks the actual effects.
      const discard=act.$case==='elementalTuning' ? me.handCard.find(c=>c.id===act.value.removedCardId) : null;
      const protectedCost = discard ? tuningLoss(ctx, discard.id) : 0;
      const duplicate=discard && me.handCard.some(c=>c.id!==discard.id && c.definitionId===discard.definitionId);
      const bonus=(future.kills?3:1.5)-(steps-1)*0.4+(duplicate?0.9:0)-protectedCost;
      row.score=Math.max(row.score,bestNow+bonus);
    }
  }
  return ranked();
}

/** 在所有合法动作里挑分数最高的一个 */
export function pickAction(
  actions: readonly Action[],
  validIndexes: readonly number[],
  ctx: ScoreContext,
): ScoredAction {
  const scored = scoreActions(actions,validIndexes,ctx);
  const best = scored.reduce<ScoredAction | null>(
    (acc, cur) => (acc === null || cur.score > acc.score ? cur : acc),
    null,
  );
  return best ?? { index: validIndexes[0] ?? 0, score: 0, reason: "" };
}
