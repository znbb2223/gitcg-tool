export interface LibraryDeck {
  id: string;
  code: string;
  characters: number[];
  cards: number[];
  source: string;
  subject: string;
  strategy: string;
  tags: string[];
  popularity: number;
}
export const DECK_LIBRARY: LibraryDeck[] = [];
