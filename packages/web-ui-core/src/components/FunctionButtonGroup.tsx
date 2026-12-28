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
import { createSignal, Show, type ParentProps } from "solid-js";
import VisibilityIcon from "../svg/VisibilityIcon.svg?fb";
import HistoryIcon from "../svg/HistoryIcon.svg?fb";
import FullScreen from "../svg/FullScreen.svg?fb";
import NormalScreen from "../svg/NormalScreen.svg?fb";
import ExitIcon from "../svg/Exit.svg?fb";
import { useUiContext } from "../hooks/context";

export interface SpecialViewToggleButtonProps {
  class?: string;
  onClick?: () => void;
}

export function SpecialViewToggleButton(props: SpecialViewToggleButtonProps) {
  return (
    <button
      class={["h-8 w-8 function-button", props.class]}
      onClick={() => {
        props.onClick?.();
      }}
    >
      <VisibilityIcon class="h-7 w-7" />
    </button>
  );
}

export interface HistoryToggleButtonProps {
  onClick?: () => void;
}

export function HistoryToggleButton(props: HistoryToggleButtonProps) {
  const { t } = useUiContext();
  return (
    <button
      class="h-8 w-8 function-button"
      aria-label={t("view.historyTitle")}
      onClick={() => {
        props.onClick?.();
      }}
    >
      <HistoryIcon class="h-7 w-7" />
    </button>
  );
}

export interface FullScreenToggleButtonProps {
  isFullScreen: boolean;
  onClick?: () => void;
}

export function FullScreenToggleButton(props: FullScreenToggleButtonProps) {
  const { t } = useUiContext();
  return (
    <button
      class="h-8 w-8 function-button"
      aria-label={t("view.toggleFullscreen")}
      onClick={() => {
        props.onClick?.();
      }}
    >
      <Show
        when={!props.isFullScreen}
        fallback={<NormalScreen class="h-7 w-7" />}
      >
        <FullScreen class="h-7 w-7" />
      </Show>
    </button>
  );
}

export interface ExitButtonProps {
  onClick?: () => void;
}

// The standalone landscape skin groups these actions; other clients keep the inline buttons.
export function BoardOptions(props: ParentProps) {
  const { t } = useUiContext();
  const [open, setOpen] = createSignal(false);
  return (
    <div
      class="board-options contents"
      data-open={open() ? "yes" : "no"}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open()) {
          e.stopPropagation();
          setOpen(false);
        }
      }}
    >
      <Show when={open()}>
        <div class="options-dismiss hidden" onClick={() => setOpen(false)} />
      </Show>
      <button
        class="options-toggle hidden"
        aria-expanded={open() ? "true" : "false"}
        aria-label={t("view.boardOptions")}
        onClick={() => setOpen(!open())}
      >
        <svg viewBox="0 0 24 24" width="70%" height="70%" aria-hidden="true">
          <g fill="currentColor">
            <path fill-rule="evenodd" d="M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8" />
            <path d="M10 1h4l1 4H9zM10 23h4l1-4H9zM1 10v4l4 1V9zM23 10v4l-4 1V9z" />
            <path transform="rotate(45 12 12)" d="M10 1h4l1 4H9zM10 23h4l1-4H9zM1 10v4l4 1V9zM23 10v4l-4 1V9z" />
          </g>
        </svg>
      </button>
      <div class="options-list contents" onClick={() => setOpen(false)}>
        {props.children}
      </div>
    </div>
  );
}

export function ExitButton(props: ExitButtonProps) {
  const { t } = useUiContext();
  return (
    <button
      class="h-8 w-8 function-button danger"
      title={t("ui.giveUpGame")}
      onClick={() => {
        props.onClick?.();
      }}
    >
      <ExitIcon class="h-7 w-7" />
    </button>
  );
}
