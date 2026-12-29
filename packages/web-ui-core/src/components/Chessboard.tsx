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

import {playbackMs} from '../playback';
import {
  Aura,
  DiceType,
  PbAttachmentState,
  PbDiceRequirement,
  PbDiceType,
  PbPhaseType,
  type DamageType,
  type PbCharacterState,
  type PbEntityState,
  type PbGameState,
  type PbSkillType,
  type Reaction,
} from "@gi-tcg/typings";
import { Card } from "./Card";
import {
  createEffect,
  createMemo,
  createSignal,
  onSettled,
  Show,
  omit,
  untrack,
  createStore,
  For,
  type Accessor,
} from "solid-js";
import type { ComponentProps, JSX } from "@solidjs/web";
import { localPoint } from "../portable-geometry/board";
import {
  ACTION_OUTLINED_Z,
  CARD_HEIGHT,
  CARD_WIDTH,
  dropRegion,
  DRAGGING_Z,
  FOCUSING_HANDS_Z,
  getCharacterAreaPos,
  getEntityPos,
  getHandCardBlurredPos,
  getHandCardFocusedPos,
  getHandHintPos,
  getPileHintPos,
  getPilePos,
  getShowingCardPos,
  getTuningAreaPos,
  MINIMUM_WIDTH,
  anchoredBoard,
  PERSPECTIVE,
  shouldFocusHandWhenDragging,
  unitInPx,
  type Pos,
  type Size,
} from "../layout";
import { CHARACTER_ANIMATION_NONE, CharacterArea } from "./CharacterArea";
import {
  createCardAnimation,
  type CardStaticUiState,
  type CardUiState,
  type CharacterUiState,
  type EntityUiState,
  type Transform,
} from "../ui_state";
import type { ParsedMutation } from "../mutations";
import type { PlayerInfo } from "../client";
import { ChildrenCluster } from "../primitives/children_cluster";
import { NotificationBox } from "./NotificationBox";
import { Entity } from "./Entity";
import { PlayerInfoBox, type PlayerInfoProps } from "./PlayerInfoBox";
import { flip } from "@gi-tcg/utils";
import { DiceBar, DicePanel, type DicePanelState } from "./DicePanel";
import { SkillButtonGroup } from "./SkillButtonGroup";
import { RoundAndPhaseNotification } from "./RoundAndPhaseNotification";
import { PlayingCard } from "./PlayingCard";
import { createCardDataViewer } from "@gi-tcg/card-data-viewer";
import { useUiContext } from "../hooks/context";
import { CardCountHint } from "./CardCountHint";
import {
  DeclareEndMarker,
  type DeclareEndMarkerProps,
} from "./DeclareEndMarker";
import {
  ActionStepEntityUi,
  CANCEL_ACTION_STEP,
  NO_PREVIEW,
  type ActionState,
  type ActionStep,
  type ClickEntityActionStep,
  type ClickSkillButtonActionStep,
  type ClickSwitchActiveButtonActionStep,
  type ElementalTuningActionStep,
  type ParsedPreviewData,
  type PlayCardActionStep,
  type PreviewingCharacterInfo,
  type PreviewingEntityInfo,
} from "../action";
import { AspectRatioContainer } from "./AspectRatioContainer";
import { ChessboardBackground } from "./ChessboardBackground";
import { ChessboardBackdrop } from "./ChessboardBackdrop";
import { ActionHintText } from "./ActionHintText";
import { ConfirmButton } from "./ConfirmButton";
import { TuningArea } from "./TuningArea";
import { RerollDiceView } from "./RerollDiceView";
import { SelectCardView } from "./SelectCardView";
import { SelectOptionView } from "./SelectOptionView";
import type {
  PbSkillInfo,
  ReadonlyDiceRequirement,
  SelectOptionRequest,
} from "@gi-tcg/typings";
import { SwitchHandsView } from "./SwitchHandsView";
import { HistoryPanel } from "./HistoryViewer";
import { CurrentTurnHint } from "./CurrentTurnHint";
import {
  BoardOptions,
  SpecialViewToggleButton,
  HistoryToggleButton,
} from "./FunctionButtonGroup";
import { Dice, DICE_COLOR } from "./Dice";
import { createAlert } from "./Alert";
import { createMessageBox } from "./MessageBox";
import { TimerCapsule, TimerAlert } from "./Timer";
import type { HistoryBlock } from "../history/typings";
import { BottomHint } from "./BottomHint";
import { TransformWrapper, type Rotation } from "./TransformWrapper";
import { MiniSpecialViewGroup } from "./MiniSpecialView";
import type { OppInfo } from "../opp";

export type CardArea = "myPile" | "oppPile" | "myHand" | "oppHand";

export interface CardInfo {
  id: number;
  data: PbEntityState;
  kind: CardArea | "switching" | "animating" | "dragging";
  pileLayer?: number;
  uiState: CardUiState;
  enableShadow: boolean;
  enableTransition: boolean;
  playStep: PlayCardActionStep | null;
  tuneStep: ElementalTuningActionStep | null;
}

export interface DraggingCardInfo {
  id: number;
  data: PbEntityState;
  position: Accessor<Pos>;
  status: "start" | "moving" | "end";
  tuneStep: ElementalTuningActionStep | null;
}

export interface CharacterInfo {
  id: number;
  data: PbCharacterState;
  entities: StatusInfo[];
  combatStatus: StatusInfo[];
  opp: boolean;
  active: boolean;
  triggered: boolean;
  uiState: CharacterUiState;
  preview: PreviewingCharacterInfo | null;
  clickStep: ClickEntityActionStep | null;
}

export interface StatusViewInfo {
  id: number;
  data: PbEntityState | PbAttachmentState;
  animation: "none" | "entering" | "disposing";
  triggered: boolean;
}

export interface StatusInfo extends StatusViewInfo {
  data: PbEntityState;
}

export interface EntityInfo extends StatusInfo {
  type: "support" | "summon";
  uiState: EntityUiState;
  previewingNew: boolean;
  preview: PreviewingEntityInfo | null;
  clickStep: ClickEntityActionStep | null;
}

export interface AnimatingCardInfo {
  data: PbEntityState;
  showing: boolean;
  delay: number;
}

export interface PlayingCardInfo {
  who: 0 | 1;
  data: PbEntityState;
  noEffect: boolean;
}

export interface DamageInfo {
  type: "damage";
  damageType: DamageType;
  value: number;
  sourceId: number;
  targetId: number;
  isSkillMainDamage: boolean;
  isAfterSkillMainDamage: boolean;
  delay: number;
  reaction: ReactionInfo | null;
}

export interface ReactionInfo {
  type: "reaction";
  reactionType: Reaction;
  base: Aura;
  incoming: DamageType;
  targetId: number;
  delay: number;
}

export interface NotificationBoxInfo {
  type: "useSkill" | "switchActive";
  who: 0 | 1;
  characterDefinitionId: number;
  skillDefinitionId?: number;
  skillType: PbSkillType | "overloaded" | null;
}

export type DiceOrSpecialEnergyRequirement = ReadonlyMap<
  DiceType | string,
  number
>;

export interface SkillInfo {
  id: number | "switchActive";
  cost: DiceOrSpecialEnergyRequirement;
  realCost?: DiceOrSpecialEnergyRequirement;
  step: ClickSkillButtonActionStep | ClickSwitchActiveButtonActionStep | null;
  isTechnique?: boolean;
  currentEnergy?: number;
}

export interface ChessboardData extends ParsedMutation {
  /** 保存上一个状态以计算动画效果 */
  previousState: PbGameState;
  state: PbGameState;
  onAnimationFinish?: () => void;
}

/** Returns whether the step was accepted and its UI transition may run. */
export type StepActionStateHandler = (
  step: ActionStep,
  selectedDice: DiceType[],
) => boolean;

export type ChessboardViewType =
  | "normal"
  | "rerollDice"
  | "switchHands"
  | "selectCard"
  | "selectOption"
  | "rerollDiceEnd"
  | "switchHandsEnd";

export interface RpcTimer {
  current: number;
  total: number;
}

export interface ChessboardProps extends ComponentProps<"div"> {
  who: 0 | 1;
  rotation?: Rotation;
  autoHeight?: boolean;
  /** 锚点偏移模式（见 TransformWrapper.spread） */
  spread?: boolean;
  timer?: RpcTimer | null;
  myPlayerInfo?: PlayerInfo;
  oppPlayerInfo?: PlayerInfo;
  gameEndExtra?: JSX.Element;
  /**
   * 观战模式。开启后将阻止选骰面板和特殊视图的展开。
   */
  spectatorMode?: boolean;
  /** 覆盖右上角「历史记录」按钮的行为（回放时交给父组件打开详情） */
  onHistoryClick?: () => void;
  chessboardColor?: string;
  /**
   * 对方棋盘的信息。当传入对方棋盘信息时，将在我方棋盘同时渲染对手的手牌、骰子、技能以及特殊视图。
   */
  opp: OppInfo | null;
  /**
   * 从 notify 传入的 state & mutations 经过解析后得到的棋盘数据
   */
  data: ChessboardData;
  /**
   * 从 rpc 解析后的状态
   */
  actionState: ActionState | null;
  history: HistoryBlock[];
  viewType: ChessboardViewType;
  selectCardCandidates: number[];
  selectOptionRequest?: SelectOptionRequest | null;
  onSelectOption?: (selectedIndex: number) => void;
  doingRpc: boolean;
  onStepActionState?: StepActionStateHandler;
  onRerollDice?: (dice: PbDiceType[]) => void;
  onSwitchHands?: (cardIds: number[]) => void;
  onSelectCard?: (cardDefId: number) => void;
  onGiveUp?: () => void;
}

type HandState =
  | "focusing" // 聚焦手牌显示
  | "blurred" // 正常收起手牌
  | "hidden" // 不显示手牌（行动中）
  | "switching"; // 替换手牌中

interface CardInfoCalcContext {
  who: 0 | 1;
  size: Size;
  myHandState: HandState;
  oppHandState: HandState;
  triggeringEntities: number[];
  hoveringHand: CardInfo | null;
  draggingHand: DraggingCardInfo | null;
  availableSteps: ActionStep[];
  /**
   * 控制oppHands朝向以及是否可以交互。
   */
  hasOppChessboard: boolean;
}

function calcCardsInfo(
  state: PbGameState,
  ctx: CardInfoCalcContext,
): CardInfo[] {
  const {
    who,
    size,
    myHandState,
    oppHandState,
    triggeringEntities,
    hoveringHand,
    availableSteps,
    hasOppChessboard,
  } = ctx;
  const cards: CardInfo[] = [];
  for (const who2 of [0, 1] as const) {
    const opp = who2 !== who;
    const player = state.player[who2];

    // Pile
    const pileSize = player.pileCard.length;
    for (let i = 0; i < pileSize; i++) {
      const [x, y] = getPilePos(size, opp);
      const card = player.pileCard[i];
      cards.push({
        id: card.id,
        data: card,
        kind: opp ? "oppPile" : "myPile",
        pileLayer: i,
        uiState: {
          type: "cardStatic",
          isAnimating: false,
          triggered: triggeringEntities.includes(card.id),
          draggingEndAnimation: false,
          transform: {
            x,
            y,
            z: (pileSize - 1 - i) * 0.1,
            ry: 180,
            rz: 90,
          },
        },
        enableShadow: i === pileSize - 1,
        enableTransition: true,
        playStep: null,
        tuneStep: null,
      });
    }

    // Hand
    const handCard = player.handCard.toSorted(
      (a, b) => a.definitionId - b.definitionId,
    );
    const totalHandCardCount = handCard.length;

    const isFocus =
      (!opp && myHandState === "focusing") ||
      (opp && hasOppChessboard && oppHandState === "focusing");
    const isSwitching = !opp && myHandState === "switching";
    const z = isSwitching ? DRAGGING_Z : isFocus ? FOCUSING_HANDS_Z : 8;
    const ry = isFocus ? 1 : opp && !hasOppChessboard ? 181 : 1;

    let hoveringHandIndex: number | null = handCard.findIndex(
      (card) => card.id === hoveringHand?.id,
    );
    if (hoveringHandIndex === -1) {
      hoveringHandIndex = null;
    }

    for (let i = 0; i < totalHandCardCount; i++) {
      const card = handCard[i];
      const playStep =
        availableSteps.find(
          (step): step is PlayCardActionStep =>
            step.type === "playCard" && step.cardId === card.id,
        ) ?? null;
      const tuneStep =
        availableSteps.find(
          (step): step is ElementalTuningActionStep =>
            step.type === "elementalTuning" && step.cardId === card.id,
        ) ?? null;

      if (ctx.draggingHand?.id === card.id) {
        continue;
      }
      let x, y;
      if (!opp && myHandState === "switching") {
        [x, y] = getShowingCardPos(size, totalHandCardCount, i);
      } else if (!opp && myHandState === "focusing") {
        [x, y] = getHandCardFocusedPos(
          size,
          totalHandCardCount,
          i,
          hoveringHandIndex,
        );
      } else if (opp && hasOppChessboard && oppHandState === "focusing") {
        [x, y] = getHandCardFocusedPos(
          size,
          totalHandCardCount,
          i,
          hoveringHandIndex,
          true,
        );
      } else {
        [x, y] = getHandCardBlurredPos(
          size,
          opp,
          (opp ? ctx.oppHandState : ctx.myHandState) !== "hidden",
          totalHandCardCount,
          i,
        );
        if (opp && hasOppChessboard) {
          x -= MINIMUM_WIDTH / 6;
        }
      }
      cards.push({
        id: card.id,
        data: card,
        kind: opp ? "oppHand" : isSwitching ? "switching" : "myHand",
        uiState: {
          type: "cardStatic",
          isAnimating: false,
          triggered: triggeringEntities.includes(card.id),
          transform: {
            x,
            y,
            z,
            ry: isSwitching ? 0 : ry,
            rz: 0,
          },
          draggingEndAnimation: false,
        },
        enableShadow: !isSwitching,
        enableTransition: true,
        playStep,
        tuneStep,
      });
    }
  }

  // Dragging
  if (ctx.draggingHand) {
    const { position, status, id, data } = ctx.draggingHand;
    const playStep =
      availableSteps.find(
        (step): step is PlayCardActionStep =>
          step.type === "playCard" && step.cardId === id,
      ) ?? null;
    const tuneStep =
      availableSteps.find(
        (step): step is ElementalTuningActionStep =>
          step.type === "elementalTuning" && step.cardId === id,
      ) ?? null;

    cards.push({
      id,
      data,
      kind: "dragging",
      uiState: {
        type: "cardStatic",
        isAnimating: false,
        triggered: triggeringEntities.includes(id),
        get transform() {
          const [x, y] = position();
          return { x, y, z: DRAGGING_Z, ry: 0, rz: 0 };
        },
        draggingEndAnimation: status === "end",
      },
      enableShadow: true,
      enableTransition: status === "start",
      playStep,
      tuneStep,
    });
  }
  return cards;
}

interface CalcEntitiesInfoResult {
  supports: EntityInfo[];
  summons: EntityInfo[];
  combatStatuses: StatusInfo[];
  characterAreaEntities: Map<number, StatusInfo[]>;
}

interface EntityInfoCalcContext {
  who: 0 | 1;
  size: Size;
  previewData: ParsedPreviewData;
  availableSteps: ActionStep[];
}

function calcEntitiesInfo(
  state: PbGameState,
  { who, size, previewData, availableSteps }: EntityInfoCalcContext,
): CalcEntitiesInfoResult[] {
  const result: CalcEntitiesInfoResult[] = [];
  const calcEntityInfo =
    (
      opp: boolean,
      type: "support" | "summon",
      previewingNew: boolean,
      baseIndex = 0,
    ) =>
    (data: PbEntityState, index: number): EntityInfo => {
      const [x, y] = getEntityPos(size, opp, type, index + baseIndex);
      const preview = previewData.entities.get(data.id) ?? null;
      const clickStep =
        availableSteps.find(
          (step): step is ClickEntityActionStep =>
            step.type === "clickEntity" && step.entityId === data.id,
        ) ?? null;
      return {
        id: data.id,
        type,
        data,
        animation: "none",
        triggered: false,
        uiState: {
          type: "entityStatic",
          isAnimating: false,
          transform: {
            x,
            y,
            z: previewingNew || preview || clickStep ? 0.2 : 0,
            ry: 0,
            rz: 0,
          },
        },
        previewingNew,
        preview,
        clickStep,
      };
    };
  const calcStatusInfo = (data: PbEntityState): StatusInfo => {
    return {
      id: data.id,
      data,
      animation: "none",
      triggered: false,
    };
  };
  for (const who2 of [0, 1] as const) {
    const opp = who2 !== who;
    const player = state.player[who2];
    const supports = player.support.map(calcEntityInfo(opp, "support", false));
    supports.push(
      ...(previewData.newEntities.get(`support${who2}`) ?? []).map(
        calcEntityInfo(opp, "support", true, supports.length),
      ),
    );
    const summons = player.summon.map(calcEntityInfo(opp, "summon", false));
    summons.push(
      ...(previewData.newEntities.get(`summon${who2}`) ?? []).map(
        calcEntityInfo(opp, "summon", true, summons.length),
      ),
    );
    const combatStatuses = player.combatStatus.map(calcStatusInfo);
    const statuses = new Map<number, StatusInfo[]>();
    for (const ch of player.character) {
      statuses.set(ch.id, ch.entity.map(calcStatusInfo));
    }
    result.push({
      supports,
      summons,
      combatStatuses,
      characterAreaEntities: statuses,
    });
  }
  return result;
}

export interface CardCountHintInfo {
  area: CardArea;
  value: number;
  transform: Transform;
}

export interface TuningAreaInfo {
  draggingHand: DraggingCardInfo | null;
  cardHovering: boolean;
  transform: Transform;
}

export interface ChessboardChildren {
  characters: CharacterInfo[];
  cards: CardInfo[];
  entities: EntityInfo[];
  cardCountHints: CardCountHintInfo[];
  tuningArea: TuningAreaInfo | null;
}
export interface ChessboardChildrenUpdate extends ChessboardChildren {
  forceUpdate: boolean;
}

function rerenderChildren(opt: {
  who: 0 | 1;
  size: Size;
  myHandState: HandState;
  oppHandState: HandState;
  hoveringHand: CardInfo | null;
  draggingHand: DraggingCardInfo | null;
  data: ChessboardData;
  previewData: ParsedPreviewData;
  openingSlots: readonly number[];
  availableSteps: ActionStep[];
  hasOppChessboard: boolean;
}): ChessboardChildren {
  const {
    size,
    myHandState,
    oppHandState,
    hoveringHand,
    draggingHand,
    data,
    previewData,
    availableSteps,
    hasOppChessboard,
  } = opt;
  // console.log(data);

  const { damages, onAnimationFinish, animatingCards, state, previousState } =
    data;

  const cardCountHints: CardCountHintInfo[] = [];
  const COUNT_HINT_TRANSFORM_BASE = {
    ry: 0,
    rz: 0,
  };
  for (const who of [0, 1] as const) {
    const opp = who !== opt.who;
    const player = state.player[who];
    const oppFocused =
      opp && opt.hasOppChessboard && opt.oppHandState === "focusing";
    cardCountHints.push({
      area: opp ? "oppPile" : "myPile",
      value: player.pileCard.length,
      transform: {
        ...getPileHintPos(size, opp),
        z: player.pileCard.length * 0.1,
        ...COUNT_HINT_TRANSFORM_BASE,
      },
    });
    cardCountHints.push({
      area: opp ? "oppHand" : "myHand",
      value: player.handCard.length,
      transform: {
        ...getHandHintPos(size, opp, player.handCard.length, oppFocused),
        ...COUNT_HINT_TRANSFORM_BASE,
        z: opp && !oppFocused ? 8 : FOCUSING_HANDS_Z,
      },
    });
  }

  const animationPromises: Promise<void>[] = [];
  const currentCards = calcCardsInfo(state, {
    who: opt.who,
    size,
    myHandState,
    oppHandState,
    hoveringHand,
    draggingHand,
    availableSteps,
    hasOppChessboard: hasOppChessboard,
    triggeringEntities: data.triggeringEntities,
  });

  const lockRow = myHandState === "switching" && opt.openingSlots.length === 5;
  const pinRow = (cards: CardInfo[]) => {
    const row = cards.filter(card => card.kind === "switching");
    const empty = opt.openingSlots.flatMap((id, i) => row.some(card => card.id === id) ? [] : [i]);
    for (const card of row) {
      const original = opt.openingSlots.indexOf(card.id);
      const slot = original < 0 ? empty.shift() : original;
      if (slot !== undefined && card.uiState.type === "cardStatic") {
        const [x,y] = getShowingCardPos(size, 5, slot);
        Object.assign(card.uiState.transform, {x,y});
      }
    }
  };
  if (lockRow) { pinRow(currentCards); }
  const dealing = state.phase === PbPhaseType.INIT_HANDS && !opt.openingSlots.length && !opt.hasOppChessboard;
  if (animatingCards.length > 0 && !dealing) {
    const previousCards = calcCardsInfo(previousState, {
      who: opt.who,
      size,
      myHandState,
      oppHandState,
      hoveringHand,
      draggingHand,
      availableSteps: [],
      hasOppChessboard: hasOppChessboard,
      triggeringEntities: data.triggeringEntities,
    });
    if (lockRow) { pinRow(previousCards); }
    const showingCards = Map.groupBy(animatingCards, (x) => x.delay);
    let totalDelayMs = 0;
    for (const d of showingCards
      .keys()
      .toArray()
      .toSorted((a, b) => a - b)) {
      const currentAnimatingCards = showingCards.get(d)!;
      const currentShowingCards =
        myHandState === "switching"
          ? []
          : currentAnimatingCards
              .filter((card) => card.showing)
              .toSorted((x, y) => x.data.definitionId - y.data.definitionId);
      let currentDurationMs = 0;
      for (const animatingCard of currentAnimatingCards) {
        if (draggingHand?.id === animatingCard.data.id) {
          continue;
        }
        const start = previousCards.find(
          (card) => card.id === animatingCard.data.id,
        );
        const startTransform = start
          ? (start.uiState as CardStaticUiState).transform
          : null;

        const endIndex = currentCards.findIndex(
          (card) => card.id === animatingCard.data.id,
        );
        const targetKind = currentCards[endIndex]?.kind;
        let endTransform: Transform | null = null;
        if (endIndex !== -1) {
          endTransform = (currentCards[endIndex].uiState as CardStaticUiState)
            .transform;
          currentCards.splice(endIndex, 1);
        }
        let middleTransform: Transform | null = null;
        const index = currentShowingCards.indexOf(animatingCard);
        const hasMiddle = index !== -1;
        if (hasMiddle) {
          const [x, y] = getShowingCardPos(
            size,
            currentShowingCards.length,
            index,
          );
          middleTransform = {
            x,
            y,
            z: 20,
            ry: 5,
            rz: 0,
          };
        }
        const [animation, promise] = createCardAnimation({
          start: startTransform,
          middle: hasMiddle ? middleTransform : null,
          end: endTransform,
          delayMs: totalDelayMs,
        });
        const opening = myHandState === "switching" && previousState.phase === PbPhaseType.INIT_HANDS;
        const exchange = opening && (start?.kind === "switching" || targetKind === "switching" || start?.kind === "oppHand" || targetKind === "oppHand");
        const travel = exchange ? { ...animation, durationMs: 880, delayMs: totalDelayMs + currentAnimatingCards.indexOf(animatingCard)*65 } : animation;
        currentDurationMs = Math.max(currentDurationMs, travel.durationMs + travel.delayMs - totalDelayMs);
        currentCards.push({
          id: animatingCard.data.id,
          data: animatingCard.data,
          kind: "animating",
          uiState: travel,
          enableShadow: true,
          enableTransition: false,
          playStep: null,
          tuneStep: null,
        });
        animationPromises.push(promise);
      }
      totalDelayMs += currentDurationMs;
    }
  }

  if (lockRow) {
    for (const kind of ["myPile", "oppPile"]) {
      currentCards.filter(card => card.kind === kind).forEach((card, pileLayer) => {
        Object.assign(card, {pileLayer});
      });
    }
  }
  let entityAnimationDuration = 500;
  let currentEntities = calcEntitiesInfo(state, {
    who: opt.who,
    size,
    previewData,
    availableSteps,
  });
  if (data.disposingEntities.length > 0) {
    const previousEntities = calcEntitiesInfo(previousState, {
      who: opt.who,
      size,
      previewData: NO_PREVIEW,
      availableSteps: [],
    });
    const applyDiff = <T extends StatusInfo>(
      entities: T[],
      newEntities: T[],
    ) => {
      for (const entity of entities) {
        const isDisposing = data.disposingEntities.includes(entity.id);
        if (isDisposing) {
          entity.animation = "disposing";
        }
        if (data.triggeringEntities.includes(entity.id)) {
          entity.triggered = true;
          if (isDisposing) {
            // 此时要播放触发和消失两个动画，略微延长时间
            entityAnimationDuration = 700;
          }
        }
      }
      for (const entity of newEntities) {
        if (data.enteringEntities.includes(entity.id)) {
          entity.animation = "entering";
          entities.push(entity);
        }
      }
    };
    for (const who of [0, 1]) {
      const previousPlayer = previousEntities[who];
      const currentPlayer = currentEntities[who];

      applyDiff(previousPlayer.supports, currentPlayer.supports);
      applyDiff(previousPlayer.summons, currentPlayer.summons);
      applyDiff(previousPlayer.combatStatuses, currentPlayer.combatStatuses);
      for (const [id, entities] of previousPlayer.characterAreaEntities) {
        applyDiff(entities, currentPlayer.characterAreaEntities.get(id) ?? []);
      }
    }
    currentEntities = previousEntities;
  } else {
    const applyAnimation = <T extends StatusInfo>(entities: T[]) => {
      for (const entity of entities) {
        if (data.triggeringEntities.includes(entity.id)) {
          entity.triggered = true;
        }
        if (data.enteringEntities.includes(entity.id)) {
          entity.animation = "entering";
        }
      }
    };
    for (const who of [0, 1]) {
      const currentPlayer = currentEntities[who];
      applyAnimation(currentPlayer.supports);
      applyAnimation(currentPlayer.summons);
      applyAnimation(currentPlayer.combatStatuses);
      for (const entities of currentPlayer.characterAreaEntities.values()) {
        applyAnimation(entities);
      }
    }
  }

  const charactersMap = new Map<number, CharacterInfo>();
  const isCharacterAnimating = damages.some(
    (d) => d.type === "damage" && d.isSkillMainDamage,
  );
  for (const who of [0, 1] as const) {
    const player = state.player[who];
    const opp = who !== opt.who;
    const combatStatus = currentEntities[who].combatStatuses;

    const totalCharacterCount = player.character.length;
    for (let i = 0; i < totalCharacterCount; i++) {
      const ch = player.character[i];
      const entities =
        currentEntities[who].characterAreaEntities.get(ch.id) ?? [];
      const isActive = player.activeCharacterId === ch.id && !ch.defeated;
      const isMyActive = !opp && isActive;
      const [x, y] = getCharacterAreaPos(
        size,
        opp,
        totalCharacterCount,
        i,
        isActive,
      );
      const { promise, resolve } = Promise.withResolvers<void>();
      const preview = previewData.characters.get(ch.id) ?? null;
      const clickStep =
        availableSteps.find(
          (step): step is ClickEntityActionStep =>
            step.type === "clickEntity" &&
            (step.entityId === ch.id ||
              (step.entityId === "myActiveCharacter" && isMyActive)),
        ) ?? null;
      let z =
        (clickStep && clickStep.ui >= ActionStepEntityUi.Visible) || preview
          ? ACTION_OUTLINED_Z
          : 0;
      if (isActive) {
        z += 0.05;
      }
      charactersMap.set(ch.id, {
        id: ch.id,
        data: ch,
        entities,
        triggered: data.triggeringEntities.includes(ch.id),
        uiState: {
          type: "character",
          isAnimating: isCharacterAnimating,
          transform: {
            x,
            y,
            z,
            ry: 0,
            rz: 0,
          },
          damages: [],
          animation: CHARACTER_ANIMATION_NONE,
          onAnimationFinish: resolve,
        },
        opp,
        active: isActive,
        preview,
        combatStatus: isActive ? combatStatus : [],
        clickStep,
      });
      animationPromises.push(promise);
    }
  }
  for (const damage of damages) {
    const target = charactersMap.get(damage.targetId)!;
    if (damage.type === "damage") {
      const source = charactersMap.get(damage.sourceId);
      if (source && damage.isSkillMainDamage) {
        source.triggered = false;
        source.uiState.animation = {
          type: "damageSource",
          targetX: target.uiState.transform.x,
          targetY: target.uiState.transform.y,
          damageType: damage.damageType,
        };
        target.uiState.animation = {
          type: "damageTarget",
          sourceX: source.uiState.transform.x,
          sourceY: source.uiState.transform.y,
          damageType: damage.damageType,
        };
      }
    }
    target.uiState.damages.push(damage);
  }

  if (data.roundAndPhase.value !== null) {
    const duration = typeof data.roundAndPhase.value === "number" ? (data.roundAndPhase.showRound ? 900 : 0) + 820 : 500;
    animationPromises.push(
      new Promise((resolve) => setTimeout(resolve, playbackMs(duration))),
    );
  }
  if (data.playingCard || data.notificationBox) {
    animationPromises.push(new Promise((resolve) => setTimeout(resolve, playbackMs(700))));
  }
  if (data.enteringEntities.length > 0 || data.triggeringEntities.length > 0) {
    animationPromises.push(
      new Promise((resolve) => setTimeout(resolve, playbackMs(entityAnimationDuration))),
    );
  }
  if (data.disposingEntities.length > 0) {
    animationPromises.push(new Promise((resolve) => setTimeout(resolve, playbackMs(200))));
  }

  Promise.all(animationPromises).then(() => {
    onAnimationFinish?.();
  });

  const cards = currentCards.toSorted((a, b) => a.id - b.id);
  const characters = charactersMap
    .values()
    .toArray()
    .toSorted((a, b) => a.id - b.id);
  const entities = [
    ...currentEntities[0].supports,
    ...currentEntities[0].summons,
    ...currentEntities[1].supports,
    ...currentEntities[1].summons,
  ];

  const [tuningAreaX, tuningAreaY] = getTuningAreaPos(size, draggingHand);
  const tuningArea: TuningAreaInfo = {
    draggingHand,
    get cardHovering() {
      return !!draggingHand && dropRegion(size, draggingHand) === "tune";
    },
    transform: {
      x: tuningAreaX,
      y: tuningAreaY,
      z: 11.99,
      ry: 0,
      rz: 0,
    },
  };

  return {
    cards,
    characters,
    entities,
    cardCountHints,
    tuningArea,
  };
}

type SelectingItem = (
  | {
      type: "card";
      info: CardInfo;
    }
  | {
      type: "entity";
      info: EntityInfo;
    }
  | {
      type: "character";
      info: CharacterInfo;
    }
  | {
      type: "skill";
      character: CharacterInfo;
      info: { id: number };
    }
  | {
      type: "externalCard";
      info: number | PbEntityState;
    }
) & { showImage?: boolean };

export function Chessboard(props: ChessboardProps) {
  const ended = () => props.data.state.phase === PbPhaseType.GAME_END;
  const [review, setReview] = createSignal(false);
  const play: StepActionStateHandler = (step, dice) => !ended() && !!props.onStepActionState?.(step, dice);
  const elProps = omit(
    props,
    "who",
    "rotation",
    "spread",
    "autoHeight",
    "timer",
    "myPlayerInfo",
    "oppPlayerInfo",
    "gameEndExtra",
    "opp",
    "spectatorMode",
    "chessboardColor",
    "data",
    "actionState",
    "history",
    "viewType",
    "selectCardCandidates",
    "selectOptionRequest",
    "onSelectOption",
    "doingRpc",
    "onStepActionState",
    "onRerollDice",
    "onSwitchHands",
    "onSelectCard",
    "onGiveUp",
    "class",
    "children",
  );
  let chessboardElement!: HTMLDivElement;
  const [transformScale, setTransformScale] = createSignal(1);
  const [uiZoom, setUiZoom] = createSignal(
    typeof window !== "undefined" ? window.innerHeight / 540 : 2,
  );

  const { assetsManager, locale, t } = useUiContext();
  const { CardDataViewer, ...dataViewerController } = createCardDataViewer({
    assetsManager,
    locale,
  });
  const [selectingItem, setSelectingItem] = createSignal<SelectingItem | null>(
    null,
  );
  /** 是否是主棋盘上被选中的卡 */
  const isSelectingItem = (id: number) => {
    const item = selectingItem();
    if (item === null || item.type === "externalCard") {
      return false;
    } else {
      return id === item.info.id;
    }
  };
  const isExternalSelectingItem = (defIdOrState: number | PbEntityState) => {
    const item = selectingItem();
    if (item === null || item.type !== "externalCard") {
      return false;
    } else if (
      typeof item.info === "number" ||
      typeof defIdOrState === "number"
    ) {
      return defIdOrState === item.info;
    } else {
      return defIdOrState.id === item.info.id;
    }
  };

  createEffect(selectingItem, (item) => {
    if (item === null) {
      dataViewerController.hide();
    } else if (item.type === "card") {
      dataViewerController.showState("card", item.info.data, {
        includesImage: item.showImage,
      });
    } else if (item.type === "character") {
      dataViewerController.showState(
        "character",
        item.info.data,
        item.info.combatStatus.map((x) => x.data),
      );
    } else if (item.type === "entity") {
      dataViewerController.showState("entity", item.info.data);
    } else if (item.type === "skill") {
      dataViewerController.showState(
        "character",
        item.character.data,
        item.character.combatStatus.map((x) => x.data),
        { skillOnly: item.info.id },
      );
    } else if (item.type === "externalCard") {
      if (typeof item.info === "number") {
        dataViewerController.showCard(item.info, {
          includesImage: item.showImage,
        });
      } else {
        dataViewerController.showState("card", item.info, {
          includesImage: item.showImage,
        });
      }
    }
  });

  const [boardSize, setBoardSize] = createSignal<Size>([99, 220, {
    mobile: false, handLeft: 0, handRight: 220, topRight: 198,
  }]);
  const onResize = () => {
    if (!chessboardElement?.isConnected) {
      return;
    }
    const unit = unitInPx();
    // 宿主可注入虚拟尺寸（宽度 = 视口宽 ÷ 等比缩放），让 layout.ts 按目标宽高比重新排布
    const virtual = (
      window as { __GI_VIRTUAL_SIZE?: { height: number; width: number } }
    ).__GI_VIRTUAL_SIZE;
    const r = chessboardElement.getBoundingClientRect();
    if (!r.width || !r.height) {
      return;
    }
    const box = virtual && virtual.height > 0 && virtual.width > 0 ? virtual : null;
    const height = (box?.height ?? chessboardElement.clientHeight) / unit;
    const width = (box?.width ?? chessboardElement.clientWidth) / unit;
    const mobile = !!props.spread || !!(window as { __GI_CLASSIC_20X9__?: boolean }).__GI_CLASSIC_20X9__;
    // These edges include the fixed layer's zoom, transforms and safe insets.
    const edge = (selector: string, side: "left" | "right", fallback: number) => {
      const el = containerElement.querySelector(selector);
      if (!mobile || !el || props.rotation || !el.getClientRects().length) {
        return fallback;
      }
      const x = el.getBoundingClientRect()[side];
      return width * (0.5 + ((x - r.left) / r.width - 0.5) * (1 - ACTION_OUTLINED_Z / PERSPECTIVE));
    };
    const handLeft = edge(".player-banner:not([data-opp]) .player-ribbon", "right", 0) + 3;
    const handRight = edge(".player-skills[data-shown]", "left", width) - 3;
    const [h, w, old] = boardSize();
    const topRight = mobile ? width * 0.79 : edge(".board-controls", "left", width) - 9;
    if (height !== h || width !== w || old.mobile !== mobile ||
        old.handLeft !== handLeft || old.handRight !== handRight || old.topRight !== topRight) {
      setBoardSize([height, width, { mobile, handLeft, handRight, topRight }]);
    }
  };

  const [getFocusingHands, setFocusingHands] = createSignal(false);
  const [getOppFocusingHands, setOppFocusingHands] = createSignal(false);
  const [getHoveringHand, setHoveringHand] = createSignal<CardInfo | null>(
    null,
  );
  const [getDraggingHand, setDraggingHand] =
    createSignal<DraggingCardInfo | null>(null);
  const canToggleHandFocus = createMemo(
    () => props.data.animatingCards.length === 0,
  );
  const resizeObserver = new ResizeObserver(onResize);
  const [children, setChildren] = createSignal<ChessboardChildrenUpdate>({
    forceUpdate: true,
    characters: [],
    cards: [],
    entities: [],
    cardCountHints: [],
    tuningArea: null,
  });

  let openingSlots: number[] = [];
  const getHandState = (
    focusing: boolean,
    viewType: ChessboardViewType,
    actionState: ActionState | null,
  ): HandState => {
    if (
      !props.spectatorMode &&
      (viewType === "switchHands" || viewType === "switchHandsEnd")
    ) {
      return "switching";
    } else if (actionState && !actionState.showHands) {
      return "hidden";
    } else {
      return focusing ? "focusing" : "blurred";
    }
  };

  createEffect(
    () => ({
      who: props.who,
      size: anchoredBoard() ? [boardSize()[0],boardSize()[1],{...boardSize()[2],preRoll:props.data.state.phase<=PbPhaseType.ROLL}] as Size : boardSize(),
      openingSlots: props.viewType === "switchHandsEnd" ? openingSlots : [],
      myHandState: getHandState(
        getFocusingHands(),
        props.viewType,
        props.actionState,
      ),
      oppHandState: getHandState(
        getOppFocusingHands(),
        "normal",
        !props.opp || showConfirmButton()?.elementalTuning ? null : props.actionState,
      ),
      hoveringHand: getHoveringHand(),
      draggingHand: getDraggingHand(),
      data: props.data,
      previewData: props.actionState?.previewData ?? NO_PREVIEW,
      availableSteps: props.actionState?.availableSteps ?? [],
      hasOppChessboard: !!props.opp,
    }),
    (options, previous) => {
      setChildren({
        ...rerenderChildren(options),
        forceUpdate: options.data !== previous?.data,
      });
    },
  );

  /**
   * on actionState change:
   * - set/unset selected dice
   * - trigger alert
   *
   */
  createEffect(
    () => props.actionState,
    (actionState, prevActionState) => {
      // DEBUG
      // console.log(actionState);
      if (actionState) {
        if (actionState.showBackdrop) {
          // 当显示遮罩时，不再选中角色或实体
          setSelectingItem((item) => {
            if (item?.type === "character" || item?.type === "entity") {
              return null;
            } else {
              return item;
            }
          });
        }
        if (actionState.autoSelectedDice) {
          const dice = myDice();
          const selectingDice = Array.from(
            { length: dice.length },
            () => false,
          );
          for (const d of actionState.autoSelectedDice) {
            for (let i = 0; i < dice.length; i++) {
              if (dice[i] === d && !selectingDice[i]) {
                selectingDice[i] = true;
                break;
              }
            }
          }
          setSelectedDice(selectingDice);
        }
        if (actionState.alertText) {
          showAlert(actionState.alertText);
        }
        setDicePanelState(actionState.dicePanel);
      } else if (prevActionState) {
        // 退出行动时，取消所有的选择项
        // 保持 draggingHand.status === "end" 以播放完整动画
        // setDraggingHand(null);
        setSelectingItem(null);
        setDicePanelState("hidden");
        setSelectedDice([]);
      }
    },
  );

  const [isShowCardHint, setShowCardHint] = createStore<
    Record<CardArea, number | null>
  >({
    myPile: null,
    oppPile: null,
    myHand: null,
    oppHand: null,
  });

  const showCardHint = (area: CardArea) => {
    const current = isShowCardHint[area];
    if (current !== null) {
      clearTimeout(current);
    }
    const timeout = window.setTimeout(() => {
      setShowCardHint((hints) => {
        hints[area] = null;
      });
    }, 6000);
    setShowCardHint((hints) => {
      hints[area] = timeout;
    });
  };

  const [{ show: showAlert }, Alert] = createAlert();
  const [{ confirm }, MessageBox] = createMessageBox();

  const [showDeclareEndButton, setShowDeclareEndButton] = createSignal(false);
  const declareEndMarkerProps = createMemo<DeclareEndMarkerProps>(() => {
    const canDeclareEnd = props.actionState?.availableSteps?.find(
      (s) => s.type === "declareEnd",
    );
    return {
      roundNumber: props.data.state.roundNumber,
      phase: props.data.state.phase,
      markerClickable: !!canDeclareEnd,
      showButton: showDeclareEndButton(),
      timingMine: props.doingRpc,
      currentTime: props.timer?.current ?? 0,
      totalTime: props.timer?.total ?? Infinity,
      willGetFirst: !props.data.state.player[flip(props.who)].declaredEnd,
      onClick: () => {
        if (canDeclareEnd) {
          if (!showDeclareEndButton()) {
            setShowDeclareEndButton(true);
          } else {
            setShowDeclareEndButton(false);
            play(canDeclareEnd, []);
          }
        }
      },
    };
  });

  const showConfirmButton = createMemo(() => {
    return props.actionState?.availableSteps.find(
      (s) => s.type === "clickConfirmButton",
    );
  });
  // Use the same projected card edge and legal steps for preview and release.
  const dropFeedback = createMemo(() => {
    const drag = getDraggingHand();
    if (drag?.status !== "moving") {
      return null;
    }
    const region = dropRegion(boardSize(), drag);
    if (!region) {
      return { region: "return", text: t("ui.buttonCancel") };
    }
    const step = findDropStep(region, drag.id);
    return {
      region: step?.playable ? region : "blocked",
      text: !step?.playable ? t("action.disabled")
        : region === "tune" ? t("action.confirmButtonElementalTuning")
        : t("action.confirmButtonPlayCard"),
    };
  });
  function findDropStep(region: "tune" | "play", id: number) {
    const type = region === "tune" ? "elementalTuning" : "playCard";
    return props.actionState?.availableSteps.find(
      (step): step is ElementalTuningActionStep | PlayCardActionStep =>
        step.type === type && step.cardId === id,
    );
  }

  const playerInfoPropsOf = (who: 0 | 1): PlayerInfoProps => {
    const player = props.data.state.player[who];
    return {
      declaredEnd: player.declaredEnd,
      diceCount: player.dice.length,
      legendUsed: player.legendUsed,
      status: player.status,
    };
  };
  const myDice = createMemo(
    () => props.data.state.player[props.who].dice as DiceType[],
  );
  const oppDice = createMemo(
    () => props.data.state.player[flip(props.who)].dice as DiceType[],
  );
  const showOppDice = createMemo(() => !!props.opp || oppDice().some(Boolean));
  const findSkillStep = (
    steps: ActionStep[],
    id: SkillInfo["id"],
  ): ClickSkillButtonActionStep | null => {
    return (
      steps.find(
        (s): s is ClickSkillButtonActionStep =>
          s.type === "clickSkillButton" && s.skillId === id,
      ) ?? null
    );
  };
  const isTechnique = (id: SkillInfo["id"]): boolean =>
    typeof id === "number" && id.toString().length > 5;
  const activeCharacter = (who: 0 | 1) => {
    const player = props.data.state.player[who];
    return children().characters.find(
      (char) => char.id === player.activeCharacterId,
    );
  };

  const includesSpecialEnergyDice = (
    specialEnergyName: string | undefined,
    cost: ReadonlyDiceRequirement,
  ): DiceOrSpecialEnergyRequirement => {
    const result = new Map<DiceType | string, number>(cost);
    const specialEnergyValue = result.get(DiceType.SpecialEnergy);
    if (!specialEnergyName || typeof specialEnergyValue === "undefined") {
      return result;
    }
    result.delete(DiceType.SpecialEnergy);
    result.set(specialEnergyName, specialEnergyValue);
    return result;
  };
  const buildSkillInfo = (
    actionState: ActionState | null | undefined,
    activeCh: PbCharacterState | undefined,
    skill: PbSkillInfo,
  ) => {
    const steps = actionState?.availableSteps ?? [];
    const definitionCost = new Map(
      skill.definitionCost.map((c) => [c.type as DiceType, c.count]),
    );
    const realCost = actionState?.realCosts.skills.get(skill.definitionId);
    return {
      id: skill.definitionId,
      cost: includesSpecialEnergyDice(
        activeCh?.specialEnergyName,
        definitionCost,
      ),
      realCost: realCost
        ? includesSpecialEnergyDice(activeCh?.specialEnergyName, realCost)
        : void 0,
      step: findSkillStep(steps, skill.definitionId),
      isTechnique: isTechnique(skill.definitionId),
      currentEnergy: activeCh?.energy,
    };
  };
  const mySkills = createMemo<SkillInfo[]>(() => {
    const activeCh = activeCharacter(props.who)?.data;
    return props.data.state.player[props.who].initiativeSkill.map<SkillInfo>(
      (sk) => buildSkillInfo(props.actionState, activeCh, sk),
    );
  });
  const oppSkills = createMemo<SkillInfo[]>(() => {
    const activeCh = activeCharacter(flip(props.who))?.data;
    return (
      props.opp?.initiativeSkills.map<SkillInfo>((sk) =>
        buildSkillInfo(props.opp?.actionState, activeCh, sk),
      ) ?? []
    );
  });
  const switchActiveStep = createMemo(() =>
    props.actionState?.availableSteps.find(
      (s) => s.type === "clickSwitchActiveButton",
    ),
  );
  const showSkillButtons = createMemo(() => {
    const shown = !getFocusingHands() && getDraggingHand()?.status !== "moving";
    if (props.actionState) {
      return shown && props.actionState.showSkillButtons;
    } else {
      return shown;
    }
  });
  const showOppSkillButtons = createMemo(() => {
    const shown = !getOppFocusingHands();
    if (props.actionState) {
      return shown && props.actionState.showSkillButtons;
    } else {
      return shown;
    }
  });

  const [specialViewVisible, setSpecialViewVisible] = createSignal(true);
  const hasSpecialView = createMemo(() =>
    [
      "rerollDice",
      "rerollDiceEnd",
      "switchHands",
      "switchHandsEnd",
      "selectCard",
      "selectOption",
    ].includes(props.viewType),
  );
  const hasOppSpecialView = createMemo(() =>
    [
      "rerollDice",
      "rerollDiceEnd",
      "switchHands",
      "selectCard",
      "selectOption",
    ].includes(props.opp?.viewType ?? "normal"),
  );
  const displayUiComponents = createMemo(
    () => !hasSpecialView() || !specialViewVisible(),
  );
  /** 在非观战模式下，当特殊视图显示状态发生变化时，隐藏所有选中对象 */
  createEffect(specialViewVisible, () => {
    if (!props.spectatorMode) {
      setSelectingItem(null);
    }
  });
  /** 当存在特殊视图可用时，使其可见 */
  createEffect(
    () => (hasSpecialView() ? !props.spectatorMode : null),
    (visible) => {
      if (visible !== null) {
        setSpecialViewVisible(visible);
      }
    },
  );

  const timer = () => (props.doingRpc ? (props.timer ?? null) : null);

  const [selectedDice, setSelectedDice] = createSignal<boolean[]>([]);
  const [dicePanelState, setDicePanelState] =
    createSignal<DicePanelState>("hidden");

  const selectedDiceValue = () => {
    const selected = selectedDice();
    return myDice().filter((_, i) => selected[i]);
  };

  const [switchedCards, setSwitchedCards] = createSignal<number[]>([]);
  const [showHistory, setShowHistory] = createSignal(false);
  createEffect(ended, (finished) => {
    if (!finished) { return; }
    setReview(false);
    setShowHistory(false);
    setSelectingItem(null);
    setFocusingHands(false);
  });
  createEffect(
    () => [transformScale(), uiZoom(), showSkillButtons(), mySkills().length, switchActiveStep(),
      displayUiComponents(), props.spread, props.viewType],
    () => {
      const frame = requestAnimationFrame(onResize);
      return () => cancelAnimationFrame(frame);
    },
  );
  const onCardClick = (
    e: MouseEvent,
    currentTarget: HTMLElement,
    cardInfo: CardInfo,
  ) => {
    if (cardInfo.kind === "switching") {
      setSwitchedCards((c) => {
        const index = c.indexOf(cardInfo.id);
        if (index === -1) {
          return [...c, cardInfo.id];
        } else {
          return c.filter((_, i) => i !== index);
        }
      });
      setSelectingItem({ type: "card", info: cardInfo, showImage: false });
    }
  };

  const onCardPointerEnter = (
    e: PointerEvent,
    currentTarget: HTMLElement,
    cardInfo: CardInfo,
  ) => {
    if (
      cardInfo.kind === "myHand" ||
      (cardInfo.kind === "oppHand" && props.opp)
    ) {
      setHoveringHand(cardInfo);
    }
  };
  const onCardPointerLeave = (
    e: PointerEvent,
    currentTarget: HTMLElement,
    cardInfo: CardInfo,
  ) => {
    if (getFocusingHands() || getOppFocusingHands()) {
      setHoveringHand((c) => {
        if (c?.id === cardInfo.id) {
          return null;
        } else {
          return c;
        }
      });
    }
  };
  // Capture immediately, including the first 100 ms of a compact-hand press.
  // Movement is latched; returning to the origin never turns a drag into a tap.
  let press: {
    id: number;
    pointer: number;
    target: HTMLElement;
    timer: number;
    move: (event: PointerEvent) => DraggingCardInfo | null;
    expand: () => void;
    wasOpen: boolean;
  } | null = null;
  const releasePress = () => {
    const active = press;
    press = null;
    if (active) {
      clearTimeout(active.timer);
      if (active.target.hasPointerCapture(active.pointer)) {
        active.target.releasePointerCapture(active.pointer);
      }
    }
    return active;
  };
  let blankTouch: PointerEvent | null = null;
  let handledTouch: number | null = null;
  const cancelPress = () => {
    blankTouch = null;
    const active = releasePress();
    if (!active) {
      return;
    }
    setDraggingHand(null);
    setSelectingItem(null);
    setHoveringHand(null);
    setFocusingHands(active.wasOpen);
    setShowCardHint((hints) => { hints.myHand = null; });
  };
  const onCardPointerCancel = (e: PointerEvent) => {
    if (press?.pointer === e.pointerId) {
      cancelPress();
    }
  };
  createEffect(
    () => [props.data.state, props.viewType, props.rotation, props.actionState?.showHands, showHistory()],
    () => cancelPress(),
  );
  const onCardPointerDown = (
    e: PointerEvent,
    currentTarget: HTMLElement,
    cardInfo: CardInfo,
  ) => {
    if (press || e.button !== 0 || !e.isPrimary) {
      return;
    }
    setShowDeclareEndButton(false);
    if (cardInfo.kind === "myHand" && cardInfo.uiState.type === "cardStatic") {
      if (ended()) {
        setFocusingHands(true);
        setSelectingItem({ type: "card", info: cardInfo });
        return;
      }
      if (!canToggleHandFocus() || props.actionState?.showHands === false) {
        return;
      }
      play(CANCEL_ACTION_STEP, []);
      const wasOpen = getFocusingHands();
      const rect = chessboardElement.getBoundingClientRect();
      const cardRect = currentTarget.getBoundingClientRect();
      const [h, w] = boardSize();
      const rotation = props.rotation ?? 0;
      const [grabX, grabY] = localPoint(e, cardRect, CARD_WIDTH, CARD_HEIGHT, rotation, 1);
      const update = (event: PointerEvent): Pos => {
        const [x, y] = localPoint(event, rect, w, h, rotation, 1 - DRAGGING_Z / PERSPECTIVE);
        return [x - grabX, y - grabY];
      };
      const [position, setPosition] = createSignal<Pos>(update(e));
      let moving = false;
      const expand = () => {
        if (!wasOpen && canToggleHandFocus()) {
          setFocusingHands(true);
          setOppFocusingHands(false);
          showCardHint("myHand");
          setShowCardHint((hints) => { hints.oppHand = null; });
          setSelectingItem(null);
        }
      };
      const inspect = () => {
        expand();
        setSelectingItem({ type: "card", info: cardInfo });
      };
      currentTarget.setPointerCapture(e.pointerId);
      press = {
        id: cardInfo.id, pointer: e.pointerId, target: currentTarget, expand, wasOpen,
        timer: wasOpen ? 0 : window.setTimeout(inspect, 100),
        move(event) {
          // Project-specific slop in CSS pixels. A fast release can itself
          // be the first event outside it, even without a pointermove.
          if (!moving) {
            if (Math.hypot(event.clientX - e.clientX, event.clientY - e.clientY) < 5) {
              return null;
            }
            moving = true;
            clearTimeout(this.timer);
            setSelectingItem({ type: "card", info: cardInfo });
          }
          // Solid batches writes. Use this event's point even on the very
          // first move or when pointerup arrives between render frames.
          const point = update(event);
          const drag: DraggingCardInfo = {
            id: cardInfo.id, data: cardInfo.data, status: "moving", position,
            tuneStep: cardInfo.tuneStep,
          };
          setPosition(point);
          if (getDraggingHand()?.status !== "moving") {
            setDraggingHand(drag);
          }
          setFocusingHands(shouldFocusHandWhenDragging(boardSize(), point[1]));
          setOppFocusingHands(false);
          setShowCardHint((hints) => { hints.myHand = hints.oppHand = null; });
          return { ...drag, position: () => point };
        },
      };
      if (wasOpen) {
        inspect();
      }
    } else if (untrack(() => props.opp) && cardInfo.kind === "oppHand") {
      currentTarget.setPointerCapture(e.pointerId);
      if (!getOppFocusingHands() && canToggleHandFocus()) {
        setOppFocusingHands(true);
        setFocusingHands(false);
        showCardHint("oppHand");
        setShowCardHint((hints) => {
          hints.myHand = null;
        });
        setSelectingItem(null);
        return;
      }
      setSelectingItem({ type: "card", info: cardInfo });
    } else if (
      cardInfo.kind === "myPile" ||
      cardInfo.kind === "oppHand" ||
      cardInfo.kind === "oppPile"
    ) {
      showCardHint(cardInfo.kind);
    }
  };
  const onCardPointerMove = (e: PointerEvent, cardInfo: CardInfo) => {
    if (press?.pointer === e.pointerId && press.id === cardInfo.id) {
      press.move(e);
    }
  };
  const onCardPointerUp = (e: PointerEvent, cardInfo: CardInfo) => {
    if (press?.pointer !== e.pointerId || press.id !== cardInfo.id) {
      return;
    }
    const active = press;
    releasePress();
    const dragging = active.move(e);
    if (!dragging) {
      if (!getFocusingHands()) {
        active.expand();
      }
      return;
    }
    const region = dropRegion(boardSize(), dragging);
    const step = region && findDropStep(region, dragging.id);
    const accepted = step && play(step, selectedDiceValue());
    setDraggingHand(accepted && "playable" in step && step.playable
      ? { ...dragging, status: "end" } : null);
    if (region) {
      setSelectingItem(null);
    }
  };

  // Chromium can deliver a complete touch after a drag without synthesizing
  // click. Only handle a stationary primary touch on the empty board here.
  const onBlankDown = (e: PointerEvent) => {
    handledTouch = null;
    blankTouch = e.target === chessboardElement && e.pointerType === "touch" &&
      e.isPrimary && !press && getFocusingHands() ? e : null;
  };
  const trackBlankTouch = (e: PointerEvent) => {
    if (blankTouch?.pointerId === e.pointerId &&
        Math.hypot(e.clientX - blankTouch.clientX, e.clientY - blankTouch.clientY) >= 5) {
      blankTouch = null;
    }
  };
  const onBlankUp = (e: PointerEvent) => {
    trackBlankTouch(e);
    if (blankTouch?.pointerId !== e.pointerId) {
      return;
    }
    blankTouch = null;
    if (e.target === chessboardElement && !press && getFocusingHands() &&
        canToggleHandFocus() && !props.actionState?.showBackdrop) {
      handledTouch = e.pointerId;
      onChessboardClick();
    }
  };
  const onChessboardClick = () => {
    cancelPress();
    if (canToggleHandFocus()) {
      setFocusingHands(false);
      setShowCardHint((hints) => {
        hints.myHand = null;
      });
    }
    setOppFocusingHands(false);
    setShowCardHint((hints) => {
      hints.oppHand = null;
    });
    setShowDeclareEndButton(false);
    setDraggingHand(null);
    setHoveringHand(null);
    setSelectingItem(null);
    if (props.actionState) {
      play(CANCEL_ACTION_STEP, []);
    }
  };

  const onCharacterAreaClick = (
    e: MouseEvent,
    currentTarget: HTMLElement,
    characterInfo: CharacterInfo,
  ) => {
    if (canToggleHandFocus()) {
      setFocusingHands(false);
      setShowCardHint((hints) => {
        hints.myHand = null;
      });
    }
    setOppFocusingHands(false);
    setShowCardHint((hints) => {
      hints.oppHand = null;
    });
    setShowDeclareEndButton(false);
    if (!props.actionState?.showBackdrop) {
      setSelectingItem({ type: "character", info: characterInfo });
    }
    if (characterInfo.clickStep) {
      play(characterInfo.clickStep, selectedDiceValue());
    }
  };

  const onEntityClick = (
    e: MouseEvent,
    currentTarget: HTMLElement,
    entityInfo: EntityInfo,
  ) => {
    if (canToggleHandFocus()) {
      setFocusingHands(false);
      setShowCardHint((hints) => {
        hints.myHand = null;
      });
    }
    setOppFocusingHands(false);
    setShowCardHint((hints) => {
      hints.oppHand = null;
    });
    setShowDeclareEndButton(false);
    if (!props.actionState?.showBackdrop) {
      setSelectingItem({ type: "entity", info: entityInfo });
    }
    if (entityInfo.clickStep) {
      play(entityInfo.clickStep, selectedDiceValue());
    }
  };

  const onSkillClick = (sk: SkillInfo) => {
    setShowDeclareEndButton(false);
    if (sk.id === "switchActive") {
      const step = switchActiveStep();
      if (step) {
        play(step, selectedDiceValue());
      }
    } else {
      const character = activeCharacter(props.who);
      if (character) {
        setSelectingItem({
          type: "skill",
          character,
          info: {
            id: sk.id,
          },
        });
      }
      const step = props.actionState?.availableSteps.find(
        (s) => s.type === "clickSkillButton" && s.skillId === sk.id,
      );
      if (step) {
        play(step, selectedDiceValue());
      }
    }
  };

  const onOppSkillClick = (sk: SkillInfo) => {
    setShowDeclareEndButton(false);
    const character = activeCharacter(flip(props.who));
    if (character && typeof sk.id === "number") {
      setSelectingItem({
        type: "skill",
        character,
        info: {
          id: sk.id,
        },
      });
    }
    setFocusingHands(false);
    setShowCardHint((hints) => {
      hints.myHand = null;
    });
  };

  const onMiniViewCardClick = (card: number | PbEntityState) => {
    setSelectingItem({ type: "externalCard", info: card, showImage: true });
    setFocusingHands(false);
    setShowCardHint((hints) => {
      hints.myHand = null;
    });
    setOppFocusingHands(false);
    setShowCardHint((hints) => {
      hints.oppHand = null;
    });
  };

  let containerElement!: HTMLDivElement;

  const [isFullscreen, setIsFullscreen] = createSignal(false);
  const fullscreenHandler = () => {
    setIsFullscreen(document.fullscreenElement === containerElement);
  };

  const tuningTarget = () => showConfirmButton()?.tuningTarget;

  const onExit = async () => {
    const confirmed = await confirm(t("ui.confirmGiveUpGame"));
    if (confirmed) {
      props.onGiveUp?.();
    }
  };

  onSettled(() => {
    setSpecialViewVisible(!props.spectatorMode);
    onResize();
    resizeObserver.observe(chessboardElement);
    document.addEventListener("fullscreenchange", fullscreenHandler);
    const updateUiZoom = () => {
      cancelPress();
      const mobile = containerElement.closest(".gi-stage");
      // Anchor controls to the same box as the board. Neutralize changes
      // in the root font so rem-based controls aren't scaled twice.
      const zoom = mobile && (props.spread || (window as { __GI_CLASSIC_20X9__?: boolean }).__GI_CLASSIC_20X9__)
        ? Math.min(containerElement.clientHeight, containerElement.clientWidth * 0.56) /
          (43.2 * unitInPx() * 4)
        : window.innerHeight / 540;
      setUiZoom(zoom || 1);
    };
    const hostObserver = new ResizeObserver(updateUiZoom);
    hostObserver.observe(containerElement);
    window.addEventListener("blur", cancelPress);
    window.addEventListener("orientationchange", cancelPress);
    updateUiZoom();
    window.addEventListener("resize", updateUiZoom);
    return () => {
      releasePress();
      hostObserver.disconnect();
      window.removeEventListener("blur", cancelPress);
      window.removeEventListener("orientationchange", cancelPress);
      resizeObserver.disconnect();
      document.removeEventListener("fullscreenchange", fullscreenHandler);
      window.removeEventListener("resize", updateUiZoom);
    };
  });
  return (
    <div
      class={[
        "gi-tcg-chessboard-new reset touch-none all:touch-none bg-#443322 relative",
        props.class,
      ]}
      ref={containerElement}
      data-has-opp-chessboard={!!props.opp}
      data-opening-select={
        props.data.state.phase === PbPhaseType.INIT_ACTIVES ? "yes" : undefined
      }
      data-inspecting={selectingItem()?.type}
      data-drop-feedback={dropFeedback()?.region}
      data-tuning-payment={showConfirmButton()?.elementalTuning ? "yes" : "no"}
      data-card-targeting={props.actionState?.showBackdrop &&
        props.actionState.availableSteps.some((step) => step.type === "playCard")
          ? "yes" : "no"}
      data-history-open={showHistory() ? "yes" : "no"}
      data-finish={ended() ? (review() ? "review" : "result") : "live"}
      data-hand-expanded={getFocusingHands() ? "yes" : "no"}
      data-skill-payment={
        props.actionState?.showBackdrop && selectingItem()?.type === "skill"
          ? "yes"
          : "no"
      }
      data-board-view={props.viewType === "switchHandsEnd" ? "switchHands" : props.viewType}
      data-exchange={props.viewType === "switchHandsEnd" && props.data.state.phase <= PbPhaseType.INIT_ACTIVES ? "busy" : undefined}
      data-special-visible={
        hasSpecialView() && specialViewVisible() ? "yes" : "no"
      }
      {...elProps}
    >
      <TransformWrapper
        class="absolute left-0 grid place-items-center children:grid-area-[1/1]"
        autoHeight={props.autoHeight}
        rotation={props.rotation}
        hasOppChessboard={!!props.opp}
        isFullscreen={isFullscreen()}
        setTransformScale={setTransformScale}
        spread={props.spread}
      >
        <ChessboardBackground color={props.chessboardColor} />
        {/* 3d space */}
        <div
          class="relative h-full w-full preserve-3d select-none z-1"
          ref={chessboardElement}
          onPointerDown={onBlankDown}
          onPointerMove={trackBlankTouch}
          onPointerUp={onBlankUp}
          onPointerCancel={() => { blankTouch = null; }}
          onClick={(e) => {
            if (handledTouch !== null && e.target === chessboardElement &&
                "pointerId" in e && e.pointerId === handledTouch) {
              handledTouch = null;
              return;
            }
            onChessboardClick();
          }}
          style={{
            perspective: `${PERSPECTIVE / 4}rem`,
          }}
        >
          <ChildrenCluster input={children()} path="characters">
            {(character) => (
              <CharacterArea
                {...character()}
                selecting={isSelectingItem(character().id)}
                hidden={hasSpecialView() && specialViewVisible()}
                onClick={(e, t) => onCharacterAreaClick(e, t, character())}
              />
            )}
          </ChildrenCluster>
          <ChildrenCluster input={children()} path="cards">
            {(card) => (
              <Card
                {...card()}
                selected={
                  isSelectingItem(card().id) && card().kind !== "dragging"
                }
                toBeSwitched={
                  card().kind === "switching" &&
                  switchedCards().includes(card().id)
                }
                hidden={
                  // 存在特殊视图时：视图可见时只显示正在切换的手牌，反之只显示其他行动牌
                  props.viewType === "switchHandsEnd" && card().kind === "animating" ? false : hasSpecialView()
                    ? (card().kind === "switching") !== specialViewVisible()
                    : false
                }
                realCost={
                  card().kind === "oppHand"
                    ? props.opp?.actionState?.realCosts.cards.get(card().id)
                    : props.actionState?.realCosts.cards.get(card().id)
                }
                onClick={(e, t) => onCardClick(e, t, card())}
                onPointerEnter={(e, t) => onCardPointerEnter(e, t, card())}
                onPointerLeave={(e, t) => onCardPointerLeave(e, t, card())}
                onPointerDown={(e, t) => onCardPointerDown(e, t, card())}
                onPointerMove={(e) => onCardPointerMove(e, card())}
                onPointerUp={(e) => onCardPointerUp(e, card())}
                onPointerCancel={onCardPointerCancel}
              />
            )}
          </ChildrenCluster>
          <ChildrenCluster input={children()} path="entities">
            {(entity) => (
              <Entity
                {...entity()}
                selecting={isSelectingItem(entity().id)}
                hidden={hasSpecialView() && specialViewVisible()}
                onClick={(e, t) => onEntityClick(e, t, entity())}
              />
            )}
          </ChildrenCluster>
          <For each={children().cardCountHints} keyed={(item) => item.area}>
            {(hint) => (
              <CardCountHint
                {...hint()}
                shown={
                  isShowCardHint[hint().area] !== null &&
                  !(hasSpecialView() && specialViewVisible())
                }
              />
            )}
          </For>
          <ChessboardBackdrop
            shown={
              props.actionState?.showBackdrop ||
              (hasSpecialView() && specialViewVisible())
            }
            onClick={onChessboardClick}
          />
          <Show when={children().tuningArea}>
            {(tuningArea) => <TuningArea {...tuningArea()} />}
          </Show>
        </div>
        {/* 下层 UI 组件 */}
        <AspectRatioContainer class="grid children:grid-area-[1/1] isolate z-2">
          <Show when={tuningTarget()} keyed>
            {(target) => <>
              <div class="tune25-title">元素调和: <span data-element={DICE_COLOR[target]}>{({cryo:'冰',hydro:'水',pyro:'火',electro:'雷',anemo:'风',geo:'岩',dendro:'草',omni:'万能'} as Record<string,string>)[DICE_COLOR[target]]}元素</span></div>
              <div class="tune25-preview">
                <Show when={selectedDiceValue()[0]} keyed fallback={<div class="empty25" />}>
                  {(source) => <Dice type={source} class="from25" />}
                </Show>
                <div class="arrows25" />
                <Dice type={target} class="to25" />
              </div>
            </>}
          </Show>
          <Show when={!tuningTarget() && (!getFocusingHands() || props.data.state.phase !== PbPhaseType.INIT_ACTIVES)}>
          <ActionHintText
            class="place-self-center"
            text={
              props.data.state.phase === PbPhaseType.INIT_ACTIVES &&
              props.actionState?.hintText === t("action.chooseActiveCharacter")
                ? t("view.deployCharacter")
                : props.actionState?.hintText
            }
          />
          </Show>
          <Show when={displayUiComponents()}>
            <DeclareEndMarker
              class={"self-center declare-end-marker"}
              {...declareEndMarkerProps()}
            />
            <PlayerInfoBox
              opp
              class="self-start ml-15 player-banner"
              {...playerInfoPropsOf(flip(props.who))}
              {...props.oppPlayerInfo}
            />
            <PlayerInfoBox
              class="self-end ml-15 player-banner"
              {...playerInfoPropsOf(props.who)}
              {...props.myPlayerInfo}
            />
          </Show>
          <Show when={props.actionState?.showBackdrop}>
            <BottomHint {...props.actionState!} />
          </Show>
          <ConfirmButton
            class="place-self-center mt-95 confirm25"
            step={showConfirmButton()}
            onClick={(step) => {
              play(step, selectedDiceValue());
            }}
          />
          <RoundAndPhaseNotification
            ended={props.data.state.player.map((player) => player.declaredEnd)}
            who={props.who}
            roundNumber={props.data.state.roundNumber}
            currentTurn={props.data.state.currentTurn as 0 | 1}
            class="place-self-center"
            info={props.data.roundAndPhase}
          />
          <Show when={props.data.notificationBox} keyed>
            {(data) => (
              <NotificationBox opp={data.who !== props.who} data={data} />
            )}
          </Show>
          <Show when={props.data.playingCard} keyed>
            {(data) => <PlayingCard opp={data.who !== props.who} {...data} />}
          </Show>
        </AspectRatioContainer>
        {/* SpecialViews */}
        <Show
          when={
            props.viewType === "selectOption" &&
            !props.spectatorMode &&
            props.selectOptionRequest
          }
          keyed
        >
          {(request) => (
            <SelectOptionView
              shown={specialViewVisible()}
              request={request}
              onConfirm={(index) => props.onSelectOption?.(index)}
            />
          )}
        </Show>
        <Show when={props.viewType === "selectCard" && !props.spectatorMode}>
          <SelectCardView
            shown={specialViewVisible()}
            candidateIds={props.selectCardCandidates}
            onClickCard={(id) => {
              setSelectingItem({
                type: "externalCard",
                info: id,
                showImage: false,
              });
            }}
            onConfirm={(id) => {
              props.onSelectCard?.(id);
              setSelectingItem(null);
            }}
          />
        </Show>
        <Show when={props.viewType === "switchHands" && !props.spectatorMode}>
          <SwitchHandsView
            shown={specialViewVisible()}
            onConfirm={() => {
              const cards = switchedCards();
              openingSlots = props.data.state.phase === PbPhaseType.INIT_HANDS
                ? props.data.state.player[props.who].handCard.toSorted((a,b) => a.definitionId - b.definitionId).map(card => card.id)
                : [];
              setSwitchedCards([]);
              props.onSwitchHands?.(cards);
              setSelectingItem(null);
            }}
          />
        </Show>
        <Show
          when={
            (props.viewType === "rerollDice" ||
              props.viewType === "rerollDiceEnd") &&
            !props.spectatorMode
          }
        >
          <RerollDiceView
            shown={specialViewVisible()}
            noConfirmButton={props.viewType === "rerollDiceEnd"}
            dice={myDice()}
            selectedDice={selectedDice()}
            onSelectDice={setSelectedDice}
            onConfirm={() => {
              const dice = selectedDiceValue() as PbDiceType[];
              setSelectedDice([]);
              props.onRerollDice?.(dice);
            }}
          />
        </Show>
        {/* 上层 UI 组件 */}
        <Show when={showHistory()}>
          <HistoryPanel
            who={props.who}
            history={props.history}
            onBackdropClick={() => setShowHistory(false)}
          />
        </Show>
        <AspectRatioContainer class="z-6 grid children:grid-area-[1/1] isolate">
          <Show when={props.opp && !(hasSpecialView() && specialViewVisible())}>
            <MiniSpecialViewGroup
              who={props.who}
              myViewType={props.viewType}
              oppViewType={props.opp?.viewType ?? "normal"}
              players={props.data.state.player}
              mySelectCardCandidates={props.selectCardCandidates}
              mySelectOptionRequest={props.selectOptionRequest}
              oppSelectOptionRequest={props.opp?.selectOptionRequest}
              oppSelectCardCandidates={props.opp?.selectCardCandidates ?? []}
              isSelectingItem={isExternalSelectingItem}
              onCardClick={onMiniViewCardClick}
              onBackDropClick={onChessboardClick}
              showMyView={hasSpecialView()}
              showOppView={hasOppSpecialView()}
            />
          </Show>
          <div
            class="mx-2 my-13 pointer-events-none contain-strict touch-pan"
            data-dark
          >
            <CardDataViewer />
          </div>
        </AspectRatioContainer>
        <TimerAlert timer={timer()} />
        <Alert />
        <MessageBox />
        {/* game end */}
        <Show when={ended() && !review()}>
          <div class="result26 w-full h-full bg-black/85 flex items-center justify-center flex-col z-10">
            <div class="font-bold text-4xl text-white/70 my-10 select-none">
              {props.data.state.winner === props.who
                ? t("ui.gameVictory")
                : t("ui.gameDefeat")}
            </div>
            <button class="review26" onClick={() => setReview(true)}>返回牌桌</button>
            {props.gameEndExtra}
          </div>
        </Show>
      </TransformWrapper>
      <Show when={ended() && review() && !showHistory()}>
        <div class="board-overlay fixed inset-0 z-40 pointer-events-none" style={{ zoom: uiZoom() }}>
          <div class="board-controls absolute flex items-center pointer-events-auto">
            <HistoryToggleButton onClick={() => { setSelectingItem(null); setShowHistory(true); }} />
            <button class="back26" onClick={() => { setSelectingItem(null); setFocusingHands(false); setReview(false); }}>返回结算</button>
          </div>
        </div>
      </Show>
      <Show when={!ended() && !displayUiComponents() && !props.spectatorMode && !showHistory()}>
        <div class="board-overlay fixed inset-0 z-40 pointer-events-none" style={{ zoom: uiZoom() }}>
          <div class="board-controls absolute top-2 right-2 h-8 flex items-center gap-1.5 pointer-events-auto">
            <CurrentTurnHint
              phase={props.data.state.phase}
              opp={props.data.state.currentTurn !== props.who}
            />
            <SpecialViewToggleButton
              class="preview-toggle"
              onClick={() => setSpecialViewVisible(false)}
            />
          </div>
        </div>
      </Show>
      <Show when={!ended() && displayUiComponents()}>
        <div
          class="board-overlay fixed inset-0 z-40 pointer-events-none"
          style={{ zoom: uiZoom() }}
        >
          <Show when={dropFeedback()}>
            {(feedback) => <div class="drop-feedback hidden">{feedback().text}</div>}
          </Show>
          <div class="board-controls absolute top-2 right-2 h-8 flex flex-row items-center gap-1.5 pointer-events-auto">
            <button
              class="cancel-payment hidden"
              aria-label={t("ui.buttonCancel")}
              onClick={onChessboardClick}
            >
              ×
            </button>
            <CurrentTurnHint
              phase={props.data.state.phase}
              opp={props.data.state.currentTurn !== props.who}
            />
            <TimerCapsule timer={timer()} />
            <Show when={hasSpecialView() && !props.spectatorMode}>
              <SpecialViewToggleButton
                class="preview-toggle"
                onClick={() => setSpecialViewVisible((v) => !v)}
              />
            </Show>
            <HistoryToggleButton
              onClick={() => {
                if (props.onHistoryClick) {
                  props.onHistoryClick();
                } else {
                  setSelectingItem(null);
                  setShowHistory(true);
                }
              }}
            />
            <BoardOptions>
              <button disabled>挑战目标</button>
              <button disabled>查看规则书</button>
              <button disabled>设置</button>
              <Show when={props.data.state.phase !== PbPhaseType.GAME_END}>
                <button class="giveup25" onClick={onExit}>放弃对局</button>
              </Show>
            </BoardOptions>
          </div>
          <DicePanel
            class="absolute top-0 right-0 h-full pointer-events-auto"
            dice={myDice()}
            selectedDice={selectedDice()}
            maxSelectedCount={props.actionState?.maxSelectedDiceCount ?? null}
            disabledDiceTypes={props.actionState?.disabledDiceTypes ?? []}
            onSelectDice={setSelectedDice}
            state={dicePanelState()}
            onStateChange={setDicePanelState}
            spectatorMode={props.spectatorMode}
          />
          <SkillButtonGroup
            class="absolute bottom-2 right-2 pointer-events-auto player-skills"
            skills={mySkills()}
            switchActiveButton={switchActiveStep() ?? null}
            switchActiveCost={props.actionState?.realCosts.switchActive ?? null}
            onClick={onSkillClick}
            shown={showSkillButtons()}
          />
          <Show when={showOppDice()}>
            <DiceBar
              class="absolute top-32 right-2 pointer-events-auto"
              opp
              dice={oppDice()}
              selectedDice={[]}
              state={dicePanelState()}
              spectatorMode={props.spectatorMode}
            />
          </Show>
          <Show when={props.opp}>
            <SkillButtonGroup
              class="absolute top-14 right-2 pointer-events-auto"
              skills={oppSkills()}
              switchActiveButton={null}
              switchActiveCost={null}
              shown={showOppSkillButtons()}
              onClick={onOppSkillClick}
            />
          </Show>
        </div>
      </Show>
    </div>
  );
}
