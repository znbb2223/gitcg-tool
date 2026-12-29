// 牌组库「训练」后台 worker：拿指定牌组和牌组库里的对手对打，统计胜负，不渲染棋盘
/// <reference lib="webworker" />

import 'core-js';
import getData from "@gi-tcg/data";
import type { Outcome } from "./match-ledger";
import { CURRENT_VERSION, Game } from "@gi-tcg/core";
import {playChecked} from '@gi-tcg/ai';
import {officialAi} from './official-ai';
import {batchControl} from './batch-control';
const ready=batchControl();

interface Deck {
  characters: number[];
  cards: number[];
}

interface StartMessage {
  type: "start";
  deck: Deck;
  opponents: Deck[];
  offset: number;
  stride: number;
  games: number;
  deadline: number;
}

interface ProgressMessage {
  type: "progress";
  played: number;
  wins: number;
  losses: number;
  draws: number;
  rounds: number;
}

interface DoneMessage extends Omit<ProgressMessage, "type"> {
  type: "done";
  stopped: boolean;
  outcomes: Outcome[];
  excluded: number;
}

const data = getData(CURRENT_VERSION);

self.addEventListener("message", async (event: MessageEvent<StartMessage>) => {
  const message = event.data;
  if (message?.type !== "start") {
    return;
  }
  const { deck, opponents, games, deadline } = message;
  let wins = 0;
  let losses = 0;
  let draws = 0;
  let rounds = 0;
  let played = 0;
  let stopped = false;
  const outcomes: Outcome[] = [];
  let excluded = 0;

  for (let i = 0; i < games; i++) {
    await ready();
    if (Date.now() > deadline) {
      stopped = true;
      break;
    }
    const opponentIndex = (message.offset + i * message.stride) % opponents.length;
    const opponent = opponents[opponentIndex];
    if (!opponent) {
      break;
    }
    const seed = 500000 + Math.floor(Math.random() * 900000);
    try {
      const game = new Game(
        Game.createInitialState({
          decks: [deck, opponent],
          data,
          versionBehavior: CURRENT_VERSION,
          randomSeed: seed,
        }),
        { silent: false },
      );
      for(const seat of [0,1] as const){game.players[seat].io=officialAi(seat,data,seed+seat,CURRENT_VERSION);}
      const winner = await playChecked(game);
      played++;
      rounds += game.state.roundNumber ?? 0;
      outcomes.push({index: opponentIndex, seed, winner});
      if (winner === 0) {
        wins++;
      } else if (winner === 1) {
        losses++;
      } else {
        draws++;
      }
    } catch {
      excluded++;
    }
    self.postMessage({
      type: "progress",
      played,
      wins,
      losses,
      draws,
      rounds,
    });
  }

  const done: DoneMessage = {
    type: "done",
    played,
    wins,
    losses,
    draws,
    rounds,
    stopped,
    outcomes,
    excluded,
  };
  self.postMessage(done);
});
