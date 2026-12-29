import { checkDice, chooseDiceValue } from "@gi-tcg/utils";
import {
  CHARACTER_TAG_BARRIER, CHARACTER_TAG_DISABLE_SKILL, DiceType, PbAuraType,
  type Action, type PbCharacterState, type PbEntityState, type PbPlayerState,
} from "@gi-tcg/typings";
import type { PreviewSummary, ScoreContext, ScoredAction } from "./evaluate";

// Narrow public threats, not a second damage engine. A hint icon alone does
// not promise a hit (some summons heal, have a condition or target standby).
function publicHit(effect: PbEntityState, aura: PbAuraType, onSkill: boolean) {
  if (effect.variableName !== 'usage' || (effect.variableValue ?? 0)<=0) { return 0; }
  const id = effect.definitionId;
  const electro = onSkill ? id === 124052 : id === 114011 || id === 114012;
  const pyro = onSkill ? id === 113063 : id === 113021;
  if (electro) {
    const bonus = aura === PbAuraType.PYRO ? 2 : aura === PbAuraType.NONE || aura === PbAuraType.ELECTRO ? 0 : 1;
    return (onSkill ? 2 : 1) + bonus;
  }
  if (pyro) {
    if (aura === PbAuraType.DENDRO) { return 3; }
    return aura === PbAuraType.NONE || aura === PbAuraType.PYRO ? 2 : 4;
  }
  return 0;
}

function protection(me: PbPlayerState, ch: PbCharacterState) {
  return [...me.combatStatus,...ch.entity].reduce((n,e) =>
    e.variableName === 'shield' ? n + Math.max(0,e.variableValue ?? 0) : n, 0);
}

// Do not add up mutually incompatible reactions or count a standby shield
// on the lead. Only a single known end hit is considered here.
export function endDanger(me: PbPlayerState, opponent: PbPlayerState, ch: PbCharacterState, health=ch.health) {
  if (ch.tags & CHARACTER_TAG_BARRIER) { return false; }
  const effective = health + protection(me,ch);
  return opponent.summon.some(e=>publicHit(e,ch.aura,false)>=effective);
}

// On an active knockout the engine preview stops at the replacement prompt.
// The real game then resumes onUseSkill, which can still kill our last unit.
export function pendingCounter(action: Action, me: PbPlayerState, active: PbCharacterState,
  summary: PreviewSummary) {
  if (action.action?.$case !== 'useSkill' || summary.finishes || !summary.activeKnockout || summary.selfDamage ||
      (active.tags & CHARACTER_TAG_BARRIER) || action.preview.some(({mutation:m}) =>
        m?.$case === 'switchActive' && me.character.some(c=>c.id===m.value.characterId))) {
    return false;
  }
  const hp = summary.activeHealth + protection(me,active);
  return hp > 0 && me.combatStatus.some(e => publicHit(e,active.aura,true) >= hp);
}

function canFollow(ctx: ScoreContext, action: Action, target: PbCharacterState) {
  if (target.tags & CHARACTER_TAG_DISABLE_SKILL) { return false; }
  const skills = ctx.data?.characters?.get(target.definitionId)?.skills;
  if (!skills) { return false; }
  const dice = [...ctx.state.player[ctx.who].dice] as DiceType[];
  for (const die of action.autoSelectedDice) {
    const i = dice.indexOf(die as DiceType);
    if (i < 0) { return false; }
    dice.splice(i,1);
  }
  const empty = new Set<DiceType>();
  return skills.some(skill => {
    if (skill.triggerOn !== 'initiative' || skill.skillType !== 'elemental' || skill.initiativeSkillConfig.hidden) { return false; }
    const cost = skill.initiativeSkillConfig.requiredCost;
    if ((cost.get(DiceType.Energy) ?? 0)>target.energy || (cost.get(DiceType.SpecialEnergy) ?? 0)>target.energy) { return false; }
    return checkDice(cost,chooseDiceValue(cost,dice,empty,empty,empty));
  });
}

export function prioritizeSurvival(actions: readonly Action[], scored: ScoredAction[],
  outcomes: readonly PreviewSummary[], ctx: ScoreContext) {
  const me = ctx.state.player[ctx.who], enemy = ctx.state.player[1-ctx.who];
  const active = me.character.find(c=>c.id===me.activeCharacterId && !c.defeated);
  if (!active || !scored.length) { return scored; }
  const alone = me.character.filter(c=>!c.defeated).length===1;
  const high = Math.max(...scored.map(r=>r.score));
  const low = Math.min(...scored.map(r=>r.score));
  const end = ctx.endPlan?.end;
  const lead = me.character.indexOf(active);
  const projected = end?.status==='estimated';
  const threatened = projected ? me.character.some((ch,i)=>!ch.defeated && end.hp[ctx.who][i]===0) : endDanger(me,enemy,active);
  const uncontested = enemy.declaredEnd || (!enemy.dice.length && !enemy.handCard.length);
  const finishing = outcomes.some(s=>s.finishes);
  const dangers = outcomes.map((s,i)=>s.loses || (alone && pendingCounter(actions[scored[i].index],me,active,s)));
  const escape = dangers.some(Boolean) && !dangers.every(Boolean);
  for (const [i,row] of scored.entries()) {
    const a = actions[row.index], act = a.action, s = outcomes[i];
    if (finishing) {
      if (s.finishes) {
        row.score += high-low+1;
        row.reason += ' 预览清场';
      }
      continue;
    }
    if (escape && dangers[i]) {
      row.score -= high-low+1;
      row.reason += ' 末人致命反击';
      continue;
    }
    if (s.selfKills || s.loses) { continue; }
    if (ctx.endPlan?.initiative?.preferEnd && act?.$case==='declareEnd') {
      row.score=high+2;
      row.reason+=' 争下轮首动（假设骰色充足）';
      continue;
    }
    if (projected && end.winner===ctx.who && uncontested && act?.$case==='declareEnd') {
      row.score=high+2;
      row.reason+=' 先结算获胜';
      continue;
    }
    const alternative=ctx.endPlan?.alternatives.get(row.index);
    // A higher headcount alone can hide sacrificing a different survivor.
    const saves = projected && alternative?.status==='estimated' && alternative.winner!==1-ctx.who &&
      alternative.hp[ctx.who][lead]>0 && end.hp[ctx.who].every((h,j)=>h<=0 || alternative.hp[ctx.who][j]>0) &&
      me.character.some((ch,j)=>!ch.defeated && end.hp[ctx.who][j]===0 && alternative.hp[ctx.who][j]>0);
    if (threatened && saves && act?.$case==='playCard' && a.isFast &&
        (!a.autoSelectedDice.length || (me.dice.length<3 && !outcomes.some(o=>o.kills)))) {
      row.score=high+2;
      row.reason+=' 结束前保命';
    }
    if (act?.$case === 'playCard' && a.isFast && s.activeHealth>active.health &&
        (escape || (!projected && threatened && !endDanger(me,enemy,active,s.activeHealth)))) {
      // A free, effective heal does not hand over the turn. Re-evaluate the
      // next RPC instead of committing to a stale attack or payment.
      if (!a.autoSelectedDice.length) {
        row.score = high+2;
        row.reason += ' 快速保命';
      }
    }
    if (act?.$case !== 'switchActive') { continue; }
    const target = me.character.find(c=>c.id===act.value.characterId && !c.defeated);
    if (!target) { continue; }
    const safe = projected ? saves : !endDanger(me,enemy,target);
    if (threatened && safe && !s.selfDamage && !outcomes.some(o=>o.kills) &&
        (enemy.declaredEnd || enemy.dice.length<3) && me.dice.length<3) {
      row.score = Math.max(row.score,high+1);
      row.reason += ' 避开结束伤害';
    }
    // Switch triggers are real damage, not a second skill. Only credit tempo
    // for a payable follow-up if the opponent cannot take the next action.
    if (s.damage>0 && !s.selfDamage) {
      const follow = (a.isFast || enemy.declaredEnd) && canFollow(ctx,a,target);
      row.score = Math.max(row.score,s.damage + (ctx.weights?.kills ?? 12)*s.kills - a.autoSelectedDice.length*0.1 + (follow ? 1 : 0));
      row.reason += follow ? ' 切换伤害且可接战技' : ' 切换伤害';
    }
  }
  return scored;
}
