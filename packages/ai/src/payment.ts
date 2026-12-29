import { checkDice, chooseDiceValue } from "@gi-tcg/utils";
import { DiceType, type Action, type PbDiceType, type PbDiceRequirement } from "@gi-tcg/typings";
import type { DecisionPosition } from "./position";

const requirement = (cost: readonly PbDiceRequirement[]) =>
  new Map(cost.map(r => [r.type as DiceType, r.count]));

// First try the engine payment, then reserve the next skill's dice and pay
// from the remainder. No exponential enumeration of equivalent die copies.
export function planPayments(position: DecisionPosition, actions: readonly Action[]) {
  const { own, options } = position;
  const dice = own.dice as DiceType[];
  const empty = new Set<DiceType>();
  const follow = options.filter(a => a.legal && a.kind === "useSkill" && a.payment?.length)
    .map(a => ({cost:requirement(a.cost), reserve:a.payment as DiceType[],
      value:1+(a.preview?.damage ?? 0)+(a.preview?.kills ?? 0)*10}));
  if (!follow.length) { return actions; }
  return actions.map((action,index) => {
    const option = options[index];
    if (!option.legal || !option.fast || option.kind !== "playCard" || !option.payment?.length) { return action; }
    const cost = requirement(option.cost);
    const available = (spent: readonly DiceType[]) => {
      const left = [...dice];
      for (const d of spent) { left.splice(left.indexOf(d),1); }
      return left;
    };
    const score = (left: DiceType[]) => {
      const best = follow.reduce((value,skill) => {
        if (skill.reserve.length > left.length || skill.value <= value) { return value; }
        const pay = chooseDiceValue(skill.cost,left,empty,empty,empty);
        return checkDice(skill.cost,pay) ? skill.value : value;
      },0);
      return best + left.filter(d=>d===DiceType.Omni).length/100;
    };
    let best = action.autoSelectedDice;
    let value = score(option.unspent as DiceType[]);
    for (const skill of follow) {
      if (skill.reserve.length + best.length > dice.length) { continue; }
      const pay = chooseDiceValue(cost,available(skill.reserve),empty,empty,empty);
      if (!checkDice(cost,pay)) { continue; }
      const next = score(available(pay));
      if (next > value) { best = pay as PbDiceType[]; value = next; }
    }
    return best === action.autoSelectedDice ? action : {...action,autoSelectedDice:best};
  });
}
