import { DEFAULT_ASSETS_MANAGER } from "@gi-tcg/assets-manager";
import { deckKey, type DeckMode } from "../../ai/src/deck-identity";
export { deckKey, lineupKey } from "../../ai/src/deck-identity";

export function decodeComplete(code: string) {
  if (typeof code !== "string") return null;
  const text = code.replace(/\s/g, "");
  if (!/^[A-Za-z0-9+/]{68}$/.test(text)) return null;
  try {
    const deck = DEFAULT_ASSETS_MANAGER.decode(text, { requireComplete: true });
    return deckKey(deck.characters, deck.cards) ? deck : null;
  } catch {
    // Users can paste a partial, invalid or newer code into a live search field.
    return null;
  }
}

export function codeKey(code: string, mode?: DeckMode) {
  const deck = decodeComplete(code);
  return deck && deckKey(deck.characters, deck.cards, mode);
}

interface StoredDeck {
  chars?: readonly number[];
  characters?: readonly number[];
  cards?: readonly number[];
  code?: string;
}

export function storedKey(item: StoredDeck, mode: DeckMode = "composition") {
  return deckKey(item?.chars ?? item?.characters ?? [], item?.cards ?? [], mode) ?? codeKey(item?.code ?? "", mode);
}
