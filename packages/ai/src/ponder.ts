// Copyright (C) 2026 Piovium Labs
//
// This program is free software: you can redistribute it and/or modify
// it under the terms of the GNU Affero General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// This program is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU Affero General Public License for more details.
//
// You should have received a copy of the GNU Affero General Public License
// along with this program.  If not, see <http://www.gnu.org/licenses/>.

/**
 * 后台 ponder：对手思考时，用空闲时间从当前局面自我对弈若干条线，
 * 估计"我现在有多大的赢面"。纯代码、静默模式，不占界面。
 */

import { Game, deserializeGameStateLog, type GameState } from "@gi-tcg/core";
import type { GameData } from "@gi-tcg/core/data";
import { sampleWorld, evaluateState, fastReply } from "./search";
import { decisionLog } from "./observation";

export interface PonderOptions {
  data: GameData;
  state: GameState;
  who: 0 | 1;
  /** 时间预算，毫秒 */
  budgetMs: number;
  /** 明牌模式：直接用真实隐藏信息（默认按公开信息采样） */
  perfectInformation?: boolean;
  /** A 方案：连对手牌库内容也不读，按牌组库先验猜牌（与搜索保持一致） */
  realisticHidden?: boolean;
  /** 每条线最多推进多少动作，0 表示下到结束 */
  maxActions?: number;
  /** Evaluation only: fixed sample count, independent of device speed. */
  fixedRollouts?: number;
  rng?: () => number;
}

export interface PonderResult {
  /** 我方胜率（截断的线用局面评估折算） */
  winRate: number;
  rollouts: number;
  elapsedMs: number;
}

export async function ponderPosition(options: PonderOptions): Promise<PonderResult> {
  const startedAt = Date.now();
  const rng = options.rng ?? Math.random;
  const maxActions = options.maxActions ?? 16;
  const fixed = options.fixedRollouts;
  if (fixed !== undefined && (!Number.isSafeInteger(fixed) || fixed < 1 || !options.rng)) {
    throw new RangeError("Fixed ponder needs positive rollouts and seeded RNG");
  }
  const serialized = decisionLog(options.state, options.who, options.perfectInformation);
  let scoreSum = 0;
  let rollouts = 0;
  const deadline = startedAt + options.budgetMs;

  while (fixed === undefined ? Date.now() < deadline : rollouts < fixed) {
    const restored = deserializeGameStateLog(
      options.data,
      JSON.parse(serialized),
    )[0].state;
    let actionCount = 0;
    let cutShort = false;
    const game = new Game(options.perfectInformation ? restored : sampleWorld(restored,options.who,rng), {
      silent: true, skipPreview: true,
      stopBeforeAction: () => {
        cutShort = maxActions > 0 && actionCount >= maxActions;
        return cutShort;
      },
    });
    const responder = async (request: Parameters<typeof fastReply>[0]) => {
      if (request.request?.$case === "action") {
        actionCount += 1;
      }
      return fastReply(request, null, rng);
    };
    game.players[0].io = { notify: () => {}, rpc: responder };
    game.players[1].io = { notify: () => {}, rpc: responder };
    let fault: Error | undefined;
    game.onIoError = error => { fault = error; };
    const winner = await game.start();
    if (fault) { throw fault; }
    const score = cutShort
      ? (evaluateState(game.state, options.who) + 1) / 2
      : winner === options.who
        ? 1
        : winner === null
          ? 0.5
          : 0;
    if (!Number.isFinite(score)) { throw new RangeError("Invalid estimate"); }
    scoreSum += score;
    rollouts += 1;
  }

  return {
    winRate: rollouts === 0 ? 0.5 : scoreSum / rollouts,
    rollouts,
    elapsedMs: Date.now() - startedAt,
  };
}
