// Copyright (C) 2025 Guyutongxue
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

import type { DraggingCardInfo } from "./components/Chessboard";

import { rowSlot } from "./portable-geometry/board";

// The third entry belongs to this board only. HUD boundaries are already
// projected back onto the compact hand plane, not CSS pixels.
export type Size = [height: number, width: number, frame: {
  mobile: boolean;
  preRoll?: boolean;
  handLeft: number;
  handRight: number;
  topRight: number;
}];
export type Pos = [x: number, y: number];

export function unitInPx() {
  return parseFloat(getComputedStyle(document.documentElement).fontSize) / 4;
}

export const PERSPECTIVE = 200;
export const ACTION_OUTLINED_Z = 8;
export const FOCUSING_HANDS_Z = 10;
export const DRAGGING_Z = 12;

export const MINIMUM_WIDTH = 220;
export const MINIMUM_HEIGHT = 99;

const GADGET_HEIGHT = 6;

export const CARD_HEIGHT = 36;
export const CARD_WIDTH = 21;

const CHARACTER_AREA_HEIGHT = CARD_HEIGHT + 3 * GADGET_HEIGHT;
const CHARACTER_AREA_WIDTH = CARD_WIDTH;
const CHARACTER_AREA_GAP = 6;

const TOTAL_CHARACTERS_MAX_WIDTH =
  4 * CHARACTER_AREA_WIDTH + 3 * CHARACTER_AREA_GAP;

const ENTITY_HEIGHT = 19;
const ENTITY_WIDTH = 16;
const ENTITY_GAP = 4.5;
const ENTITY_AREA_HEIGHT = 2 * ENTITY_HEIGHT + ENTITY_GAP;
const ENTITY_AREA_WIDTH = 2 * ENTITY_WIDTH + ENTITY_GAP;

const HAND_CARD_BLURRED_SHOW_HEIGHT = 15;
const HAND_CARD_BLURRED_SHOW_WIDTH = 10;
const HAND_CARD_FOCUSING_AREA_HEIGHT_WHEN_DRAGGING = CARD_HEIGHT + 10;
export const SHOWING_CARD_X_MARGIN = 60;

export function anchoredBoard() {
  return typeof document !== 'undefined' && document.body.dataset.gameLayout==='anchor' && document.body.classList.contains('game-active');
}

export function getCharacterAreaPos(
  [height, width, frame]: Size,
  opp: boolean,
  totalCount: number,
  index: number,
  isActive: boolean,
): Pos {
  const halfHeight = height / 2;
  const halfChessboardHeight = MINIMUM_HEIGHT / 2;
  const gapAroundCharacterArea = Math.max(
    -6,
    (halfChessboardHeight -
      CHARACTER_AREA_HEIGHT -
      HAND_CARD_BLURRED_SHOW_HEIGHT) /
      2 +
      1,
  );
  let characterAreaY = opp
    ? halfHeight - gapAroundCharacterArea - CHARACTER_AREA_HEIGHT
    : halfHeight + gapAroundCharacterArea;

  if (isActive === opp) {
    characterAreaY += GADGET_HEIGHT;
  }

  const halfWidth = width / 2;
  const totalCharacterAreaWidth =
    totalCount * CHARACTER_AREA_WIDTH + (totalCount - 1) * CHARACTER_AREA_GAP;
  const totalCharacterAreaX = halfWidth - totalCharacterAreaWidth / 2;
  const characterAreaX =
    totalCharacterAreaX + index * (CHARACTER_AREA_WIDTH + CHARACTER_AREA_GAP);
  if (totalCount === 3 && frame.mobile) {
    // 2560×1152 references: ~250 px pitch, ~50 px advance. Fitted to
    // this project's 110-unit board and 48-unit character wrapper.
    return [
      halfWidth - CARD_WIDTH / 2 + (index - 1) * 23.8,
      halfHeight - 24 + (opp ? -1 : 1) * ((isActive ? 21.8 : 26.5) + (anchoredBoard()?Math.max(0,height-110)*0.137:0)),
    ];
  }
  return [characterAreaX, characterAreaY];
}

export function getEntityPos(
  [height, width, frame]: Size,
  opp: boolean,
  type: "summon" | "support",
  index: number,
) {
  if (index >= 4) {
    return [999, 999];
  }
  const halfHeight = height / 2;
  const halfWidth = width / 2;
  if (frame.mobile) {
    // First support fitted to refs 64/87 (446,642 at 2560×1152).
    // Other slots are project policy: keep the pile clear and reserve the
    // bottom skill strip on the summon side. Mirror rows, not their order.
    const support = type === "support";
    const outer = Math.min(
      halfWidth - (anchoredBoard()?32.5:36.5),
      79.6 + Math.max(0, width - MINIMUM_WIDTH / 0.9) / 4,
    );
    const column = index % 2;
    const row = Math.floor(index / 2);
    const x = support
      ? halfWidth - outer + column * 18.5
      : halfWidth + outer - 13 - (1 - column) * 18.5;
    const first = (support ? 6.3 : 1.5)+(anchoredBoard()?Math.max(0,height-110)*0.11:0);
    // AG1 #40/#45: own support rows are 280 px apart at 1440 px.
    const measured = !opp && Math.abs(width / height - 20 / 9) < 0.005;
    const pitch = support ? (measured ? 21.4 : 18) : 16.7;
    const cardHeight = (support ? 14.5 : 13) * 33 / 28;
    const y = opp
      ? halfHeight - first - (1 - row) * pitch - cardHeight
      : halfHeight + first + row * pitch;
    return [x, y];
  }
  const halfChessboardHeight = MINIMUM_HEIGHT / 2;
  const gapAroundEntityArea =
    (halfChessboardHeight -
      ENTITY_AREA_HEIGHT -
      HAND_CARD_BLURRED_SHOW_HEIGHT) /
    2;
  const entityAreaY = opp
    ? halfHeight - gapAroundEntityArea - ENTITY_AREA_HEIGHT
    : halfHeight + gapAroundEntityArea;
  const entityAreaX =
    type === "summon"
      ? halfWidth + TOTAL_CHARACTERS_MAX_WIDTH / 2
      : halfWidth - TOTAL_CHARACTERS_MAX_WIDTH / 2 - ENTITY_AREA_WIDTH;
  const spare = Math.max(0, width - MINIMUM_WIDTH / 0.9);
  const x = entityAreaX + (index % 2) * (ENTITY_WIDTH + ENTITY_GAP) +
    (type === "summon" ? 1 : -1) * spare / 4;
  const y = entityAreaY + Math.floor(index / 2) * (ENTITY_HEIGHT + ENTITY_GAP);
  return [x, y];
}

export function getHandCardBlurredPos(
  [height, width, frame]: Size,
  opp: boolean,
  showHands: boolean,
  totalCount: number,
  index: number,
): Pos {
  const ratio = (PERSPECTIVE - ACTION_OUTLINED_Z) / PERSPECTIVE;
  // Invert the perspective around the board centre. The 20:9 action
  // references show ~105 px below and ~80 px above (including CSS trim).
  const inset = height * (1 - ratio) / 2;
  const peek = Math.min(height / 110, 1.25) * (opp ? 10.2 : 10);
  const edge = inset + peek * ratio;
  const y = showHands
    ? (opp ? edge - CARD_HEIGHT : height - edge)
    : (opp ? -CARD_HEIGHT - 6 : height + 6);
  const left = opp ? 0 : frame.handLeft;
  const right = opp ? Math.min(frame.topRight, width - 22) : frame.handRight;
  if(opp && frame.mobile && anchoredBoard()){
    const mid=width*(0.5+(0.68938-0.5)*ratio)-3.2;
    const end=width*(0.5+((frame.preRoll?0.778:0.825)-0.5)*ratio)-3.2;
    const pitch=frame.preRoll?Math.max(3.3,(width*0.177*ratio-CARD_WIDTH)/4):Math.min(9.6,(width*0.253*ratio-CARD_WIDTH)/4);
    return [rowSlot(totalCount,index,CARD_WIDTH,pitch,width*0.30-3.2,end,mid)+CARD_WIDTH,y];
  }
  const x = rowSlot(totalCount, index, CARD_WIDTH,
    frame.mobile ? (opp ? 9.6 : 9.3) : HAND_CARD_BLURRED_SHOW_WIDTH,
    left, right, opp ? right : width / 2);
  // The concealed back is rotated 181° about its LEFT edge. Its X is
  // therefore the visual right edge, unlike a face-up card.
  return [opp && frame.mobile ? x + CARD_WIDTH : x, y];
}

export function getHandCardFocusedPos(
  [height, width]: Size,
  totalCount: number,
  index: number,
  hoveringIndex: number | null,
  opp = false,
): Pos {
  // Preserve the previous 23-unit stride and 135-unit maximum span.
  const half = Math.min((135 + CARD_WIDTH) / 2 + 2, width * 0.45);
  const step = totalCount > 1 ? Math.min(23, 135 / (totalCount - 1)) : 0;
  const x = rowSlot(totalCount, index, CARD_WIDTH, step,
    width / 2 - half, width / 2 + half, width / 2, hoveringIndex, 2);
  const lift = hoveringIndex === index ? 3 : 0;
  return [x, opp ? lift : height - CARD_HEIGHT - lift - (anchoredBoard()?Math.max(0,height-110)*0.15:0)];
}

export function getPilePos([height, width, frame]: Size, opp: boolean): Pos {
  const base = (height - MINIMUM_HEIGHT) / 2;
  // Pile cards have their own 0.8 scale about the top left. Compensate
  // for it when keeping both decks centred around the middle divider.
  const x = frame.mobile ? 36.2 : (width - MINIMUM_WIDTH) / 2 + 24;
  const y = base + MINIMUM_HEIGHT * (opp ? 0.393 : 1.1);
  const shift=anchoredBoard()?0.125+(opp?-0.17:0.17):0.125;
  return [x, y + (frame.mobile ? (height - 110)*shift+(anchoredBoard()?0.1535:0) : 0)];
}

export function shouldFocusHandWhenDragging([height]: Size, currentY: number) {
  return currentY >= height - HAND_CARD_FOCUSING_AREA_HEIGHT_WHEN_DRAGGING -
    Math.min(5.5, (height - MINIMUM_HEIGHT) / 2);
}

export function getShowingCardPos(
  [height, width]: Size,
  totalCount: number,
  index: number,
): Pos {
  const y = height / 2 - CARD_HEIGHT / 2;
  const span = anchoredBoard()?Math.min(160,width*0.65):MINIMUM_WIDTH-SHOWING_CARD_X_MARGIN;
  const gapX =
    (span - totalCount * CARD_WIDTH) /
    (totalCount + 1);
  const xStart = (width - span) / 2 + gapX;
  const x = xStart + index * (CARD_WIDTH + gapX);
  return [x, y];
}

export function getPileHintPos(size: Size, opp: boolean) {
  const [height] = size;
  const [x] = getPilePos(size, opp);
  const base = (height - MINIMUM_HEIGHT) / 2;
  // 骰子数固定在牌堆与圆盘之间
  // 调试器实测偏移（视口 853x384）：上牌堆数量 (-4px, +10px)，下牌堆数量 (-4px, +75px)
  return {
    x: x - 10.5 - 1,
    y:
      base +
      (opp ? MINIMUM_HEIGHT * 0.21 : MINIMUM_HEIGHT * 0.61) -
      5.7 +
      (opp ? 2.6 : 19.3),
  };
}

export function getHandHintPos(
  size: Size,
  opp: boolean,
  value: number,
  focused: boolean,
) {
  if (opp) {
    if (focused) {
      const [x, y] = getHandCardFocusedPos(size, value, value - 1, null, true);
      return {
        x: x + CARD_WIDTH - 9,
        y: y + CARD_HEIGHT + 1,
      };
    }
    const [x, y] = getHandCardBlurredPos(size, true, true, value, value - 1);
    return {
      x: x - 9,
      y: y + CARD_HEIGHT + 1,
    };
  } else {
    const [x, y] = getHandCardFocusedPos(size, value, value - 1, null);
    return {
      x: x + CARD_WIDTH - 9,
      y: y - 10,
    };
  }
}

export const TUNNING_AREA_INSET = 25;

export function getTuningAreaPos(
  [, width]: Size,
  draggingHand: DraggingCardInfo | null,
) {
  let x = width - (width / 2) * DRAGGING_Z / PERSPECTIVE;
  if (draggingHand?.status === "moving" && draggingHand.tuneStep) {
    x -= TUNNING_AREA_INSET;
  }
  return [x, 0] as Pos;
}

export function dropRegion(size: Size, drag: DraggingCardInfo) {
  const [x, y] = drag.position();
  if (drag.status !== "moving") {
    return null;
  }
  if (drag.tuneStep && x + CARD_WIDTH > getTuningAreaPos(size, drag)[0]) {
    return "tune";
  }
  return shouldFocusHandWhenDragging(size, y) ? null : "play";
}
