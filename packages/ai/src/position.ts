import {
  ActionValidity, CHARACTER_TAG_DISABLE_SKILL, PbDiceRequirementType, PbEntityType,
  type Action, type PbEntityState, type PbGameState, type PbPlayerState,
} from "@gi-tcg/typings";
import { decisionActions } from "./observation";
import { summarizePreview } from "./evaluate";
import { endDanger, pendingCounter } from "./survival";
import type { EndForecast } from './end-phase';

// The engine checks colors, modifiers, energy, targets and status restrictions.
// Count only physical dice, including the zero-cost aligned placeholder.
export function isPayable(action: Action): boolean {
  const count = action.requiredCost.reduce(
    (sum, req) => sum + (req.type <= PbDiceRequirementType.ALIGNED ? req.count : 0), 0,
  );
  return action.validity === ActionValidity.VALID && action.autoSelectedDice.length === count;
}

function entity(e: PbEntityState) {
  const counter = e.variableName ?? null;
  const remaining = e.variableValue ?? null;
  const shield = counter === "shield" ? Math.max(0, remaining ?? 0) : 0;
  const effect = shield > 0 ? "shield" : e.definitionId === 106 ? "frozen" : "unknown";
  return {
    id:e.id, definitionId:e.definitionId, type:e.type, equipment:e.equipment ?? null,
    counter, remaining, shield, effect, availableThisRound:e.hasUsagePerRound,
    attachments:e.attachment.map(a => ({id:a.id, definitionId:a.definitionId,
      counter:a.variableName ?? null, remaining:a.variableValue ?? null})),
  };
}

function board(p: PbPlayerState) {
  const combat = p.combatStatus.map(entity);
  const characters = p.character.map(c => {
    const active = c.id === p.activeCharacterId;
    const attached = c.entity.map(entity);
    const shield = [...attached,...(active ? combat : [])].reduce((n,e)=>n+e.shield,0);
    return {
      id:c.id, definitionId:c.definitionId, active, defeated:c.defeated,
      health:c.health, maxHealth:c.maxHealth, energy:c.energy, maxEnergy:c.maxEnergy,
      specialEnergy:c.specialEnergyName ?? null, aura:c.aura, shield,
      disabled:Boolean(c.tags & CHARACTER_TAG_DISABLE_SKILL),
      equipment:attached.filter(e=>e.type === PbEntityType.EQUIPMENT),
      statuses:attached.filter(e=>e.type !== PbEntityType.EQUIPMENT),
    };
  });
  return {
    characters, combat, supports:p.support.map(entity), summons:p.summon.map(entity),
    handCount:p.handCard.length, pileCount:p.pileCard.length, diceCount:p.dice.length,
    declaredEnd:p.declaredEnd, legendUsed:p.legendUsed,
  };
}

/** Decision-time facts, not a second rules engine or a win probability. */
export function readPosition(state: PbGameState, who: 0 | 1, actions: readonly Action[], end?:EndForecast) {
  const me = state.player[who];
  const active = me.character.find(c=>c.id===me.activeCharacterId && !c.defeated);
  const own = board(me);
  const enemy = board(state.player[1-who]);
  const options = decisionActions(actions).map((action,index) => {
    const act = action.action;
    const legal = isPayable(action);
    const left = [...me.dice];
    if (legal) {
      for (const die of action.autoSelectedDice) {
        const i = left.indexOf(die);
        if (i < 0) { throw new Error("Payment and visible dice disagree"); }
        left.splice(i,1);
      }
    }
    const outcome = legal && action.preview.length ? summarizePreview(action,who,state) : null;
    return {
      index, kind:act?.$case ?? "unknown", legal, validity:action.validity, fast:action.isFast,
      skill:act?.$case === "useSkill" ? act.value.skillDefinitionId : null,
      card:act?.$case === "playCard" ? act.value.cardId : act?.$case === "elementalTuning" ? act.value.removedCardId : null,
      targets:act?.$case === "switchActive" ? [act.value.characterId] :
        act?.$case === "useSkill" || act?.$case === "playCard" ? [...act.value.targetIds] : [],
      cost:action.requiredCost.map(({type,count})=>({type,count})),
      payment:legal ? [...action.autoSelectedDice] : null,
      unspent:legal ? left : null,
      tuneTo:act?.$case === "elementalTuning" ? act.value.targetDice : null,
      preview:outcome ? {
        finishes:outcome.finishes, loses:outcome.loses,
        counterRisk:active ? pendingCounter(action,me,active,outcome) : false,
        damage:outcome.damage, activeDamage:outcome.activeDamage, kills:outcome.kills,
        selfDamage:outcome.selfDamage, selfKills:outcome.selfKills, healed:outcome.healed,
        reactions:outcome.reactions, shieldGain:outcome.shieldGain,
      } : null,
    };
  });
  const legal = options.filter(a=>a.legal);
  const hand = me.handCard.map(card=>({
    ...entity(card), cost:card.definitionCost.map(({type,count})=>({type,count})),
    playable:legal.some(a=>a.kind === "playCard" && a.card === card.id),
    tunable:legal.some(a=>a.kind === "elementalTuning" && a.card === card.id),
  }));
  return {
    version:1 as const, who, round:state.roundNumber, phase:state.phase, turn:state.currentTurn,
    own:{...own,dice:[...me.dice],hand}, enemy, options,
    threats:{
      // A forced replacement can truncate a preview before later triggers.
      finishes:legal.filter(a=>a.preview?.finishes).map(a=>a.index),
      losses:legal.filter(a=>a.preview?.loses).map(a=>a.index),
      counterRisks:legal.filter(a=>a.preview?.counterRisk).map(a=>a.index),
      endDanger:active ? (end?.status==='estimated' ? end.hp[who][me.character.indexOf(active)]===0 :
        endDanger(me,state.player[1-who],active)) : false,
      knockouts:legal.filter(a=>a.preview && a.preview.kills>0).map(a=>a.index),
      selfKnockouts:legal.filter(a=>a.preview && a.preview.selfKills>0).map(a=>a.index),
      maxActiveDamage:legal.reduce((best,a)=>Math.max(best,a.preview?.activeDamage ?? 0),0),
      opponentCanRespond:!enemy.declaredEnd && state.winner === undefined,
    },
  };
}

export type DecisionPosition = ReturnType<typeof readPosition>;
