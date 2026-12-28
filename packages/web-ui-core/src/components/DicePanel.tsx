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
import { For, Show, createSignal, onCleanup, onSettled } from "solid-js";
import { Dice, DiceContent } from "./Dice";

export type DicePanelState = "hidden" | "wrapped" | "visible";

export interface DiceBarProps {
  class?: string;
  dice: DiceType[];
  selectedDice: boolean[];
  state: DicePanelState;
  opp?: boolean;
  spectatorMode?: boolean;
}

export function DiceBar(props: DiceBarProps) {
  return (
    <div
      data-layout-key={props.opp ? "oppDiceBar" : "myDiceBar"}
      class={[
        "invisible data-[shown]:visible opacity-0 data-[shown]:opacity-100 grid grid-cols-1 w-7 gap-1.5 place-items-center select-none transition-all pb-2 pointer-events-none dice-shadow",
        props.class,
      ]}
      data-wrapped={props.state === "wrapped"}
      data-long-rail={props.dice.length > 10 ? "yes" : "no"}
      style={{ "--rail-count": props.dice.length }}
      data-shown={props.state !== "visible" || props.spectatorMode}
    >
      <Show when={props.dice.length > 0}>
        <div class="dice-total grid-area-[1/1] w-9 h-9 rounded-full grid place-items-center">
          <span
            class="text-white font-bold text-4.5 leading-none"
            style={{ "text-shadow": "0 1px 2px #000a" }}
          >
            {props.dice.length}
          </span>
        </div>
      </Show>

      <For keyed={false} each={props.dice}>
        {(dice, index) => (
          <DiceContent
            type={dice()}
            selected={props.state === "wrapped" && props.selectedDice[index]}
            class="w-9 h-9 m--1 max-w-9 max-h-9"
            col={1}
            row={index + 2}
          />
        )}
      </For>
    </div>
  );
}

export interface DicePanelProps extends DiceBarProps {
  disabledDiceTypes: DiceType[];
  maxSelectedCount: number | null;
  onSelectDice: (selectedDice: boolean[]) => void;
  onStateChange: (state: DicePanelState) => void;
}

function PaymentGrid(props: DicePanelProps) {
  // Keep a stroke local until release: cancellation must not change payment.
  const [preview, setPreview] = createSignal<boolean[] | null>(null);
  let draft: boolean[] | null = null;
  let stroke: { id: number; select: boolean } | undefined;
  const paint = (index: number, select: boolean, first: boolean) => {
    const limit = props.maxSelectedCount;
    if (limit === 0 || props.disabledDiceTypes.includes(props.dice[index])) {
      return;
    }
    const current = draft ?? props.selectedDice;
    if (!!current[index] === select) {
      return;
    }
    const next = Array.from(props.dice, (_, i) => !!current[i]);
    if (select && limit !== null && next.filter(Boolean).length >= limit) {
      // A fresh press replaces a full payment; crossing more cells never does.
      if (!first) {
        return;
      }
      next.fill(false);
    }
    next[index] = select;
    draft = next;
    setPreview(next);
  };
  const cancelStroke = () => {
    stroke = undefined;
    draft = null;
    setPreview(null);
  };
  onSettled(() => {
    window.addEventListener("resize", cancelStroke);
    window.addEventListener("blur", cancelStroke);
  });
  onCleanup(() => {
    window.removeEventListener("resize", cancelStroke);
    window.removeEventListener("blur", cancelStroke);
  });
  const commit = () => {
    const result = draft;
    cancelStroke();
    if (result) {
      props.onSelectDice(result);
    }
  };
  const visit = (e: PointerEvent, grid: HTMLElement) => {
    if (stroke?.id !== e.pointerId) {
      return;
    }
    const cell = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest("[data-payment-index]");
    if (cell && grid.contains(cell)) {
      paint(
        Number(cell.getAttribute("data-payment-index")),
        stroke.select,
        false,
      );
    }
  };
  return (
    <div
      class="payment-grid grid grid-cols-2 gap-x-1 gap-y-2 mb-10 w-21 mx-auto"
      style={{ "touch-action": "none" }}
      onPointerMove={(e) => visit(e, e.currentTarget)}
      onPointerUp={(e) => {
        if (stroke?.id !== e.pointerId) {
          return;
        }
        visit(e, e.currentTarget);
        commit();
      }}
      onPointerCancel={(e) => {
        if (stroke?.id === e.pointerId) {
          cancelStroke();
        }
      }}
      onLostPointerCapture={(e) => {
        if (stroke?.id === e.pointerId) {
          cancelStroke();
        }
      }}
    >
      <For keyed={false} each={props.dice}>
        {(dice, index) => (
          <Dice
            type={dice()}
            data-payment-index={index}
            data-payment-selected={
              (preview() ?? props.selectedDice)[index] ? "yes" : "no"
            }
            class="w-12 h-12 data-[disabled]:opacity-50 data-[disabled]:cursor-not-allowed m--1 max-w-12 max-h-12"
            selected={(preview() ?? props.selectedDice)[index]}
            data-disabled={props.disabledDiceTypes.includes(dice())}
            onPointerDown={(e) => {
              if (
                !e.isPrimary ||
                e.button !== 0 ||
                stroke ||
                props.disabledDiceTypes.includes(dice())
              ) {
                return;
              }
              e.currentTarget.setPointerCapture(e.pointerId);
              stroke = { id: e.pointerId, select: !props.selectedDice[index] };
              paint(index, stroke.select, true);
            }}
            onClick={(e) => {
              if (e.detail === 0 && !stroke) {
                paint(index, !props.selectedDice[index], true);
                commit();
              }
            }}
          />
        )}
      </For>
    </div>
  );
}

export function DicePanel(props: DicePanelProps) {
  const toggleState = () => {
    if (props.state === "visible") {
      props.onStateChange("wrapped");
    } else {
      props.onStateChange("visible");
    }
  };
  return (
    <>
      <Show when={!props.spectatorMode}>
        <div
          data-layout-key="myDicePanel"
          class={[
            "justify-self-end h-full pr-6 overflow-hidden flex flex-row items-center select-none dice-panel",
            props.class,
          ]}
          style={{
            "--dice-rows": Math.max(4, Math.ceil(props.dice.length / 2)),
          }}
          data-state={props.state}
        >
          <div
            class={`dice-fold h-40 w-8 flex items-center justify-center select-none cursor-pointer
              text-#e7d090 text-6 hover:text-#ffd26a hover:text-6.5`}
            data-state={props.state}
            onClick={toggleState}
          >
            {props.state === "visible" ? "\u276F" : "\u276E"}
          </div>
          <Show when={props.state === "visible"}>
            <PaymentGrid {...props} />
          </Show>
        </div>
      </Show>
      <DiceBar
        class="absolute right-10 top-24 mr-2.5 z-1 dice-bar-my"
        dice={props.dice}
        selectedDice={props.selectedDice}
        state={props.state}
        spectatorMode={props.spectatorMode}
      />
    </>
  );
}
