import { deckKey } from "./deck-identity";

interface Entry {
  chars: readonly number[];
  cards: readonly number[];
  source: string;
  createdAt?: number;
  bili?: readonly { ts: number }[];
  squareAt?: number;
}

// Stable partition, not a row-number split. Appending new sources cannot move
// an existing fingerprint. Development probes never use the final holdout.
export function poolOf(key: string) {
  let hash = 0;
  for (let i=0;i<key.length;i++) { hash = (Math.imul(hash,31)+key.charCodeAt(i)) >>> 0; }
  const bucket = hash % 10;
  return bucket === 0 ? "holdout" : bucket === 1 ? "probe" : "train";
}

export function rankedPool<T extends Entry>(entries: readonly T[], pool: ReturnType<typeof poolOf>) {
  const ranked = entries.flatMap(row => {
    const key = deckKey(row.chars,row.cards);
    if (!key || poolOf(key) !== pool) { return []; }
    const bili = row.bili?.length || row.source === "bilijun";
    const square = row.squareAt || row.source.startsWith("cardsquare") || row.source === "special";
    const rank = bili ? 0 : square ? 1 : row.source === "miyoushe" ? 2 : 3;
    const time = bili ? Math.max(0,...(row.bili ?? []).map(b => b.ts)) : row.squareAt ?? row.createdAt ?? 0;
    return [{row,key,rank,time}];
  }).sort((a,b) => a.rank-b.rank || b.time-a.time || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const seen = new Set<string>();
  return ranked.filter(({key}) => {
    if (seen.has(key)) { return false; }
    seen.add(key);
    return true;
  });
}
