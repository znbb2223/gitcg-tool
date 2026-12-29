import type { LearningData, LearningEntry } from "@gi-tcg/ai";
import { deckKey } from "../../ai/src/deck-identity";

export const LEDGER = "gi-tcg-ai-matches-v2";
export const RULES = "7.3.0";
const modes = ["fast", "deep", "human-ai", "ai-ai", "open-human-ai", "open-ai-ai"] as const;
type Mode = (typeof modes)[number];
type Side = { characters: readonly number[]; cards: readonly number[] };
export type Match = {
  id: string; rules: string; mode: Mode; at: number; seed: number;
  first: 0 | 1; winner: 0 | 1 | null; decks: [Side, Side];
};
export type Outcome = { index: number; seed: number; winner: Match["winner"] };

export function newId() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, "0")).join("");
}

// Store only the facts. Never accept imported counters as match evidence.
function canonical(row: Match): Match {
  if (!row || typeof row.id !== "string" || !/^[0-9a-f]{32}(:\d+)?$/.test(row.id) ||
      typeof row.rules !== "string" || !/^\d+\.\d+\.\d+$/.test(row.rules) ||
      !modes.includes(row.mode) || !Number.isSafeInteger(row.at) || row.at < 0 ||
      !Number.isSafeInteger(row.seed) || row.seed < 0 || ![0,1].includes(row.first) ||
      ![0,1,null].includes(row.winner) || !Array.isArray(row.decks) || row.decks.length !== 2) {
    throw new Error("对局记录格式错误");
  }
  const normalize = ({characters, cards}: Side) => {
    if (!deckKey(characters, cards) || new Set(characters).size !== 3) {
      throw new Error("对局牌组不完整");
    }
    return {characters: [...characters], cards: [...cards].sort((a,b)=>a-b)};
  };
  const {id,rules,mode,at,seed,first,winner,decks} = row;
  return {id,rules,mode,at,seed,first,winner,decks:[normalize(decks[0]),normalize(decks[1])]};
}

export function union(...groups: Match[][]) {
  const rows = new Map<string, Match>();
  for (const group of groups) {
    if (!Array.isArray(group)) { throw new Error("缺少对局列表"); }
    for (const input of group) {
      const row = canonical(input);
      const previous = rows.get(row.id);
      if (previous && JSON.stringify(previous) !== JSON.stringify(row)) {
        throw new Error("同一对局 ID 内容冲突");
      }
      rows.set(row.id, row);
    }
  }
  return [...rows.values()];
}

export function readMatches(): Match[] {
  return union(JSON.parse(localStorage.getItem(LEDGER) ?? "[]"));
}

export function appendMatches(batch: Match[]) {
  const before = readMatches();
  const rows = union(before, batch);
  if (rows.length !== before.length) {
    localStorage.setItem(LEDGER, JSON.stringify(rows));
  }
  return rows;
}

export function summarize(rows: Match[], rules = RULES, sources: readonly Mode[] = ["fast","deep","human-ai","ai-ai"]) {
  const totals: LearningEntry = {games:0,wins:0,draws:0};
  const result: LearningData = {kind:"gi-tcg-ai-learning",version:1,gameVersion:rules,
    versions:{[rules]:totals},games:0,cards:{},characters:{},decks:{},updatedAt:0};
  for (const row of rows) {
    if (row.rules !== rules || !sources.includes(row.mode)) { continue; }
    result.games++;
    result.updatedAt = Math.max(result.updatedAt,row.at);
    totals.games++;
    totals.wins += Number(row.winner === 0);
    totals.draws += Number(row.winner === null);
    row.decks.forEach(({characters,cards}, seat) => {
      const add = (entry: LearningEntry) => {
        entry.games++;
        entry.wins += Number(row.winner === seat);
        entry.draws += Number(row.winner === null);
      };
      const key = deckKey(characters,cards)!;
      const deck = result.decks[key] ??= {characters:[...characters],cards:[...cards],games:0,wins:0,draws:0,updatedAt:0};
      deck.updatedAt = Math.max(deck.updatedAt,row.at);
      add(deck);
      for (const id of new Set(cards)) { add(result.cards[id] ??= {games:0,wins:0,draws:0}); }
      for (const id of characters) { add(result.characters[id] ??= {games:0,wins:0,draws:0}); }
    });
  }
  return result;
}

export function trainingBatch(deck: Side, opponents: Side[], outcomes: Outcome[], mode: "fast" | "deep") {
  const batch = newId();
  const at = Date.now();
  return outcomes.map(({index,seed,winner},i): Match => ({
    id:`${batch}:${i}`,rules:RULES,mode,at,seed,first:0,winner,decks:[deck,opponents[index]],
  }));
}

// Preflight all keys, restore prior values on a synchronous write failure.
export function commitBackup(changes: Map<string,string>) {
  const old = new Map<string,string|null>();
  for (const key of changes.keys()) { old.set(key,localStorage.getItem(key)); }
  const done: string[] = [];
  try {
    for (const [key,value] of changes) {
      if (old.get(key) === value) { continue; }
      localStorage.setItem(key,value);
      done.push(key);
    }
  } catch (error) {
    for (const key of done.reverse()) {
      const original = old.get(key);
      if (original === null || original === undefined) { localStorage.removeItem(key); }
      else { localStorage.setItem(key,original); }
    }
    throw error;
  }
}
