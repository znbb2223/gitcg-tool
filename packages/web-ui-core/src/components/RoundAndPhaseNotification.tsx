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

import { PbPhaseType } from "@gi-tcg/typings";
import type { RoundAndPhaseNotificationInfo } from "../mutations";
import {
  createMemo, createSignal, createEffect, onCleanup,
  Match,
  Show,
  Switch,
} from "solid-js";
import { useUiContext } from "../hooks/context";

export interface RoundAndPhaseNotificationProps {
  class?: string;
  who: 0 | 1;
  ended: boolean[];
  roundNumber: number;
  currentTurn: 0 | 1;
  info: RoundAndPhaseNotificationInfo;
}

export function RoundAndPhaseNotification(
  props: RoundAndPhaseNotificationProps,
) {
  const { t } = useUiContext();
  const phaseText = createMemo<Record<PbPhaseType, string>>(() => ({
    [PbPhaseType.ROLL]: t("phase.rollPhase"),
    [PbPhaseType.ACTION]: t("phase.actionPhase"),
    [PbPhaseType.END]: t("phase.endPhase"),
    [PbPhaseType.INIT_ACTIVES]: "",
    [PbPhaseType.INIT_HANDS]: "",
    [PbPhaseType.GAME_END]: "",
  }));
  type Cue = { kind: "action" | "declareEnd"; away: boolean; first: boolean };
  const [cue, setCue] = createSignal<Cue | null>(null);
  const waiting: Cue[] = [];
  let timer: number | undefined;
  const play = () => {
    const next = waiting.shift();
    setCue(next ?? null);
    timer = next ? window.setTimeout(play, next.kind === "declareEnd" ? 900 : 700) : undefined;
  };
  createEffect(() => props.info, (info) => {
    if (info.showRound) {
      window.clearTimeout(timer);
      timer = undefined;
      waiting.length = 0;
      setCue(null);
    }
    if (info.value === "action" || info.value === "declareEnd") {
      const away = props.who !== info.who;
      waiting.push({kind: info.value, away, first: !props.ended[away ? props.who : 1 - props.who]});
      if (timer === undefined) { play(); }
    }
  });
  onCleanup(() => window.clearTimeout(timer));
  const opp = () => cue()?.away;
  const firstEnd = () => cue()?.first;
  const zh = () => t("phase.myActionTurn") === "我方行动";
  return (
    <>
      <Switch>
        <Match when={!cue() && typeof props.info.value === "number"}>
          <div
            class={[
              "w-210 h-6 text-center line-height-4.5 text-#f5ebd2 font-bold text-3.5 pointer-events-none select-none action-hint phase-notification",
              props.class,
            ]}
            data-delay={props.info.showRound}
          >
            <span>{phaseText()[props.info.value as PbPhaseType]}</span>
          </div>
        </Match>
        <Match
          when={
            cue() !== null
          }
        >
          <div
            class={[
              "w-210 h-6 text-center line-height-6 font-bold text-3.5 pointer-events-none select-none action-hint-who action-notification",
              props.class,
            ]}
            data-opp={opp() ? "yes" : "no"}
            data-end={cue()?.kind === "declareEnd" ? "yes" : "no"}
          >
            <span>{zh() ? (cue()?.kind === "action"
              ? (opp() ? "对方行动…" : "我方行动")
              : (opp() ? "对方宣布回合结束" : "你宣布回合结束"))
              : t(`phase.${opp() ? "opp" : "my"}${cue()?.kind === "action" ? "ActionTurn" : "DeclareEndTurn"}`)}</span>
            <Show when={cue()?.kind === "declareEnd" && firstEnd()}>
              <small>{zh() ? (opp() ? "对方获得先手" : "你获得先手") : t("phase.gainFirst")}</small>
            </Show>
          </div>
        </Match>
      </Switch>
      <Show when={props.info.showRound}>
        <div
          class={[
            "w-210 h-6 text-center line-height-6 font-bold text-3.5 pointer-events-none select-none action-hint-who round-notification",
            props.class,
          ]}
          data-opp={props.currentTurn !== props.who ? "yes" : "no"}
        >
          <div class="h-18 w-36 rounded-t-full font-bold text-3 line-height-none pt-14 mt--18 mx-auto round-hint-who">
            {zh() ? `回合 ${props.roundNumber}` : t("phase.round", { round: props.roundNumber })}
          </div>
          {t(
            props.currentTurn === props.who
              ? "phase.mySideFirst"
              : "phase.oppSideFirst",
          )}
        </div>
      </Show>
    </>
  );
}
