// Copyright (C) 2025 Guyutongxue
// Copyright (C) 2026 Piovium Labs
//
// This program is free software: you can redistribute it and/or modify
// it under the terms of the GNU Affero General Public License as
// published by the Free Software Foundation, either version 3 of the
// License, or (at your option) any later version.
//
// This program is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU Affero General Public License for more details.
//
// You should have received a copy of the GNU Affero General Public License
// along with this program.  If not, see <http://www.gnu.org/licenses/>.

import type { DiceType } from "@gi-tcg/typings";
import { Dice, DICE_COLOR } from "./Dice";
import { createSignal, For, onCleanup, createMemo } from "solid-js";
import { checkPointerEvent } from "../utils";
import { Button } from "./Button";
import { useUiContext } from "../hooks/context";

export interface RerollViewProps {
  shown: boolean;
  noConfirmButton?: boolean;
  dice: DiceType[];
  selectedDice: boolean[];
  onSelectDice: (selectedDice: boolean[]) => void;
  onConfirm: () => void;
}

export function RerollDiceView(props: RerollViewProps) {
  const { t } = useUiContext();
  const [selectingOn, setSelectingOn] = createSignal<boolean | null>(null);
  const [casting, setCasting] = createSignal<{ kept: DiceType[]; mask: boolean[] } | null>(null);
  let submit: number | undefined;
  onCleanup(() => window.clearTimeout(submit));
  const confirm = () => {
    if (casting() || props.noConfirmButton) { return; }
    const mask = props.dice.map((_, i) => !!props.selectedDice[i]);
    if (!mask.some(Boolean) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      props.onConfirm();
      return;
    }
    setCasting({mask, kept: props.dice.filter((_,i) => !mask[i])});
    submit = window.setTimeout(() => props.onConfirm(), 660);
  };
  const ordered = createMemo(() => {
    const cast = casting();
    if (!cast || !props.noConfirmButton) { return props.dice; }
    const rest = [...props.dice];
    for (const value of cast.kept) {
      const index = rest.indexOf(value);
      if (index < 0) { return props.dice; }
      rest.splice(index, 1);
    }
    let a = 0, b = 0;
    return cast.mask.map((roll) => roll ? rest[a++] : cast.kept[b++]);
  });
  const position = (i: number) => {
    const cast = casting();
    const n = ordered().length;
    const cols = Math.ceil(n / 2);
    const pitch = Math.min(20.3, 104 / cols);
    const keep = cast && !cast.mask[i];
    const slot = keep ? cast.mask.slice(0,i).filter(v => !v).length : i;
    const row = slot % 8;
    const x = keep ? 60 + row * 2.45 - Math.floor(slot / 8) * 17 : (Math.floor(slot/2) - (cols-1)/2)*pitch;
    const y = keep ? -35 + row * 9.4 : (slot%2 ? 11 : -11.8);
    const column = keep ? 3 : Math.max(0, Math.min(3, Math.round(1.5 + x/20)));
    const pos = column + (keep ? Number(row > 3) : slot%2)*4;
    const grid = !keep && n===8;
    return { '--dx': `${grid ? (column-1.5)*(slot%2 ? 19.94 : 20.07) : x}cqh`, '--dy': `${grid ? (slot%2 ? 10.82 : -11.55) : y}cqh`, '--slot':`${pos*100/7}%`, '--size': keep ? .8 + row*.036 : Math.min(1,pitch/17), '--order':row+1, '--lag': `0ms` };
  };
  const toggleDice = (index: number) => {
    if (casting() || props.noConfirmButton) { return; }
    const rawSelectedDice = props.selectedDice;
    const selectedDice = Array.from(props.dice, (_, i) => !!rawSelectedDice[i]);
    const selected = selectedDice[index];
    let isOn = selectingOn();
    if (isOn === null) {
      isOn = !selected;
      setSelectingOn(isOn);
    }
    selectedDice[index] = isOn;
    props.onSelectDice(selectedDice);
  };
  return (
    <div
      class="reroll-view w-full h-full hidden data-[shown]:flex flex-col items-center justify-center select-none z-3 min-w-0 min-h-0"
      data-shown={props.shown}
      data-cast={casting() ? (props.noConfirmButton ? 'land' : 'roll') : 'idle'}
      onPointerUp={() => setSelectingOn(null)}
      onPointerCancel={() => setSelectingOn(null)}
    >
      <h3 class="phase-heading h-10 font-bold text-3xl text-white/80">
        {t("view.rerollDiceTitle")}
        <span class="hidden">{t("view.rerollDiceHint")}</span>
      </h3>
      <div class="reroll-grid h-42 my-12 grid grid-rows-2 grid-flow-col gap-2">
        <For keyed={false} each={ordered()}>
          {(dice, index) => (
            <Dice
              type={dice()}
              selected={props.selectedDice[index]}
              class="reroll-die cursor-pointer w-20 h-20"
              style={position(index)}
              data-flight={casting() ? (casting()?.mask[index] ? 'throw' : 'keep') : 'start'}
              data-element={DICE_COLOR[dice()]}
              data-reroll={props.selectedDice[index] ? "yes" : "no"}
              onPointerDown={(e) => {
                if (checkPointerEvent(e)) {
                  toggleDice(index);
                  if (e.target.hasPointerCapture(e.pointerId)) {
                    // https://w3c.github.io/pointerevents/#implicit-pointer-capture
                    // Touchscreen may implicitly capture pointer
                    e.target.releasePointerCapture(e.pointerId);
                  }
                }
              }}
              onPointerEnter={(e) => {
                if (checkPointerEvent(e)) {
                  toggleDice(index);
                }
              }}
            />
          )}
        </For>
      </div>
      <Button
        class="visible data-[hidden]:invisible"
        data-hidden={props.noConfirmButton}
        onClick={confirm}
      >
        {t("view.confirmButton")}
      </Button>
    </div>
  );
}
