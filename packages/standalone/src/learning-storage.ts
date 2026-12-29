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

import type { DecisionMemoryData, EvolutionGameRecord } from "@gi-tcg/ai";
import { appendMatches, readMatches, summarize, RULES } from "./match-ledger";

export function loadLearning(rules = RULES) {
  try { return summarize(readMatches(),rules); }
  catch { return null; }
}

const MEMORY_KEY = "gi-tcg-ai-memory-v2";

/** 读回决策记忆（复用过的局面） */
export function loadMemory(): DecisionMemoryData | null {
  try {
    const raw = localStorage.getItem(MEMORY_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as DecisionMemoryData;
    if (parsed?.kind !== "gi-tcg-ai-memory" || parsed.version !== 1) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveMemory(memory: DecisionMemoryData) {
  try {
    localStorage.setItem(MEMORY_KEY, JSON.stringify(memory));
  } catch {
    // ignore
  }
}

const GAME_LOG_KEY = "gi-tcg-ai-game-log-v2";
/** 训练日志最多保留的局数，避免把 localStorage 塞爆 */
const GAME_LOG_LIMIT = 2000;

export function loadGameRecords(): EvolutionGameRecord[] {
  try {
    const raw = localStorage.getItem(GAME_LOG_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as EvolutionGameRecord[]) : [];
  } catch {
    return [];
  }
}

export function appendGameRecords(records: EvolutionGameRecord[]) {
  if (records.length === 0) {
    return;
  }
  try {
    const all = [...loadGameRecords(), ...records];
    const trimmed = all.slice(-GAME_LOG_LIMIT);
    localStorage.setItem(GAME_LOG_KEY, JSON.stringify(trimmed));
  } catch {
    // 写不进去就算了，控制台里还有
  }
}

/** 页面内只交换新版对局；含设置和历史数据的完整备份由首页处理。 */
export function exportExperience() {
  return JSON.stringify({kind:"gi-tcg-ai-experience-bundle",version:3,matches:readMatches()});
}
export function importExperience(raw: string) {
  const parsed = JSON.parse(raw);
  if (parsed?.kind !== "gi-tcg-ai-experience-bundle" || parsed.version !== 3) {
    throw new Error("旧版备份请从首页导入");
  }
  const merged = summarize(appendMatches(parsed.matches));
  return { games: merged.games, decks: Object.keys(merged.decks ?? {}).length };
}
