/**
 * The opening book: about 150,000 real tournament games counted by position and
 * by the level of whoever moved, named from the standard list of openings, with
 * the main lines carried on to move 20 (see src/cli/buildBook.ts). Indexed by
 * position, so transpositions work.
 */
import { Chess } from "chess.js";
import { hash, keyOf, positionKey, type BookFile } from "./bookData";

export { hash, keyOf, positionKey };
export interface BookMove {
  readonly san: string;
  /** Times played by each rating band (bookData.BANDS), or null for theory worked out by Stockfish. */
  readonly counts: readonly number[] | null;
  /** The book carries on from here all the way to move 20. */
  readonly deep: boolean;
}

let book: BookFile = { games: 0, moves: {}, names: {} };
export function setBook(file: BookFile): void { book = file; }
/** Load the book in the browser, once, before the first game. */
export async function loadBook(): Promise<void> {
  const response = await fetch(`${import.meta.env.BASE_URL}book.json`);
  if (!response.ok) throw new Error(`Could not load the opening book: ${response.status}`);
  setBook((await response.json()) as BookFile);
}

/** Half-moves played. Asking chess.js for its history replays the whole game, which is slow. */
export const plyOf = (chess: Chess) => (chess.moveNumber() - 1) * 2 + (chess.turn() === "b" ? 1 : 0);

export function bookMoves(fen: string): BookMove[] {
  const text = book.moves[keyOf(fen)];
  if (!text) return [];
  return text.split(" ").map((part) => {
    const deep = part.endsWith("!"), at = part.lastIndexOf(":"), n = part.slice(at + 1, deep ? -1 : undefined);
    return { san: part.slice(0, at), counts: n === "*" ? null : n.split(",").map(Number), deep };
  });
}
export const nameAt = (fen: string): string | undefined => book.names[keyOf(fen)];
export const bookSize = () => ({ games: book.games, positions: Object.keys(book.moves).length, names: Object.keys(book.names).length });

/** The opening's name after these moves: the deepest position the book has a name for. */
export function openingName(sans: readonly string[]): string {
  const chess = new Chess();
  let name = "";
  for (const san of sans.slice(0, 40)) {
    chess.move(san);
    name = nameAt(chess.fen()) ?? name;
  }
  return name;
}
