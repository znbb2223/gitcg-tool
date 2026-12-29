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

import {
  children,
  createEffect,
  onCleanup,
  onSettled,
  untrack,
  type Setter,
} from "solid-js";
import type { JSX } from "@solidjs/web";
import { MINIMUM_HEIGHT, MINIMUM_WIDTH, unitInPx } from "../layout";

export type Rotation = 0 | 90 | 180 | 270;
export interface TransformWrapperProps {
  /**
   * 控制棋盘缩放。当 ```hasOppChessboard=true``` 时，棋盘内容将缩小一定比例以容纳更多元素。
   */
  hasOppChessboard: boolean;
  class?: string;
  autoHeight?: boolean;
  rotation?: Rotation;
  isFullscreen?: boolean;
  children: JSX.Element;
  setTransformScale: Setter<number>;
  /** 整体内容缩放（相对容器），用于让棋盘元素在小屏上显得更小 */
  contentScale?: number;
  /**
   * 单人棋盘按容器等比缩放，剩余空间由各自的边缘锚点分配。
   */
  spread?: boolean;
}

const PRE_ROTATION_TRANSFORM = "translate(-50%, -50%)";
const POST_ROTATION_TRANSFORM = {
  0: "translate(50%, 50%)",
  90: "translate(50%, -50%)",
  180: "translate(-50%, -50%)",
  270: "translate(-50%, 50%)",
};
export const MERGE_CHESSBOARD_SCALE = 0.875;

export function TransformWrapper(props: TransformWrapperProps) {
  let transformWrapperEl!: HTMLDivElement;

  const onContainerResize = () => {
    const containerEl = transformWrapperEl.parentElement!;
    const containerWidth = containerEl.clientWidth;
    let containerHeight = containerEl.clientHeight;
    const autoHeight = untrack(() => props.autoHeight) ?? true;
    const rotate = untrack(() => props.rotation) ?? 0;
    const isFullscreen = untrack(() => props.isFullscreen) ?? false;
    const spreadEnabled = untrack(() => props.spread) ?? false;
    const mergeScale = untrack(() => props.hasOppChessboard) ? MERGE_CHESSBOARD_SCALE : 1;
    const contentScale = untrack(() => props.contentScale) ?? 1;
    const UNIT = unitInPx();
    if (!containerWidth || (!containerHeight && (!autoHeight || spreadEnabled || isFullscreen))) {
      return;
    }
    let height: number;
    let width: number;
    let scale: number;
    const DEFAULT_HEIGHT_WIDTH_RATIO = MINIMUM_HEIGHT / MINIMUM_WIDTH;
    if (rotate % 180 === 0) {
      if (autoHeight && !isFullscreen && !spreadEnabled) {
        containerHeight = 0.9 * DEFAULT_HEIGHT_WIDTH_RATIO * containerWidth;
        containerEl.style.height = `${containerHeight}px`;
      }
      // Match the effective height of the classic 0.9 auto-height board, not
      // the background image's intrinsic grid contribution (especially >20:9).
      const referenceHeight = spreadEnabled ? MINIMUM_HEIGHT / 0.9 : MINIMUM_HEIGHT;
      const referenceWidth=spreadEnabled && document.body.dataset.gameLayout==='anchor' && document.body.classList.contains('game-active')
        ?Math.min(220,Math.max(207,184+17*containerWidth/containerHeight)):MINIMUM_WIDTH;
      scale = Math.min(
        containerHeight / (UNIT * referenceHeight),
        containerWidth / (UNIT * referenceWidth),
      ) * contentScale;
      height = containerHeight / (scale * mergeScale);
      width = containerWidth / (scale * mergeScale);
    } else {
      if (autoHeight && !isFullscreen) {
        containerHeight = containerWidth / DEFAULT_HEIGHT_WIDTH_RATIO;
        containerEl.style.height = `${containerHeight}px`;
      }
      scale = Math.min(
        containerHeight / (UNIT * MINIMUM_WIDTH),
        containerWidth / (UNIT * MINIMUM_HEIGHT),
      );
      height = containerWidth / (scale * mergeScale);
      width = containerHeight / (scale * mergeScale);
    }
    transformWrapperEl.style.setProperty(
      "--chessboard-merge-scale",
      `${mergeScale}`,
    );
    transformWrapperEl.style.setProperty('--board-cqh43',`${height/100}px`);
    transformWrapperEl.style.gridTemplate = spreadEnabled
      ? "minmax(0, 1fr) / minmax(0, 1fr)"
      : "";
    if (rotate === 0) {
      // 以自身左上角为原点，显式平移到容器中心，避免百分比 translate 与
      // 外部容器尺寸互相打架导致内容偏移/被裁。
      transformWrapperEl.style.transformOrigin = "0 0";
      transformWrapperEl.style.transform = `translate(${(containerWidth - width * scale * mergeScale) / 2}px, ${(containerHeight - height * scale * mergeScale) / 2}px) scale(${scale * mergeScale})`;
    } else {
      transformWrapperEl.style.transformOrigin = "";
      transformWrapperEl.style.transform = `${PRE_ROTATION_TRANSFORM} 
      scale(${scale * mergeScale}) rotate(${rotate}deg) 
      ${POST_ROTATION_TRANSFORM[rotate]}`;
    }
    transformWrapperEl.style.height = `${height}px`;
    transformWrapperEl.style.width = `${width}px`;
    untrack(() => props.setTransformScale)(scale * mergeScale);
  };

  const containerResizeObserver = new ResizeObserver(onContainerResize);
  onSettled(() => {
    onContainerResize();
    containerResizeObserver.observe(transformWrapperEl.parentElement!);
  });
  createEffect(
    () => [
      props.hasOppChessboard,
      props.autoHeight,
      props.rotation,
      props.isFullscreen,
      props.spread,
      props.contentScale,
    ],
    () => {
      if (transformWrapperEl?.parentElement) {
        onContainerResize();
      }
    },
  );
  onCleanup(() => {
    containerResizeObserver.disconnect();
  });

  const inner = children(() => props.children);
  return (
    <div
      class={["transform-origin-center", props.class]}
      ref={transformWrapperEl}
    >
      {inner()}
    </div>
  );
}
