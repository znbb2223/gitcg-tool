/** Use definition IDs, not share IDs. Keep legacy key spelling within each namespace. */
export type DeckMode = "composition" | "position" | "strict";
const sorted = (ids: readonly number[]) => [...ids].sort((a, b) => a - b).join(",");

export const lineupKey = (characters: readonly number[]) => sorted(characters);

export function identityOf(
  characters: readonly number[],
  cards: readonly number[],
  mode: DeckMode = "position",
) {
  return `${mode === "composition" ? lineupKey(characters) : characters.join(",")}|${mode === "strict" ? cards.join(",") : sorted(cards)}`;
}

function validIds(ids: readonly number[], count: number) {
  if (!Array.isArray(ids) || ids.length !== count) return false;
  for (const id of ids) {
    if (!Number.isSafeInteger(id) || id <= 0) return false;
  }
  return true;
}

/** Incomplete decks must not collide under a shared empty key. Not a legality check. */
export function deckKey(chars: readonly number[], cards: readonly number[], mode?: DeckMode) {
  return validIds(chars, 3) && validIds(cards, 30) ? identityOf(chars, cards, mode) : null;
}
