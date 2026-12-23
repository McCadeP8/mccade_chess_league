/**
 * The opening bag: the user's own moves in the opening, kept by position so
 * transpositions work. Rules only, on plain JSON; every function returns a new
 * bag and leaves the old one alone. Load the opening book first.
 *
 * Single games: call playedInOpening(..., { learn: true }) for each of the
 * user's moves. Careers: call it with learn false during the game (it still
 * keeps corrections and second choices), then learnLine() once after the game
 * or on a study day.
 */
import { Chess } from "chess.js";
import { familiar, theory } from "../bots/repertoire";
import { bandOf } from "../chess/bookData";
import { bookMoves, plyOf, positionKey, type BookMove } from "../chess/openings";
import type { Speed } from "../players/pool";
import type { PositionAnalysis } from "./analyse";

export interface BagMove {
  readonly san: string; readonly from: string; readonly to: string;
  /** Saved after a mistake: shown whatever your rating. */
  readonly fix?: boolean;
}
/** Position key -> your moves there, the main one first. */
export interface Bag { readonly moves: Readonly<Record<string, readonly BagMove[]>> }
export interface Arrow { readonly from: string; readonly to: string; readonly main: boolean }

export const EMPTY_BAG: Bag = { moves: {} };
/** Opening mistakes: not in the book, at least this much worse, in the first 20 moves. */
export const MISTAKE = 50, OPENING_PLIES = 40;

const seen = (options: readonly BookMove[]) => options.reduce((s, o) => s + (o.counts?.reduce((a, b) => a + b, 0) ?? 0), 0);
/** Whether a rating knows this position: the same test the bots use for theirs. */
export function known(chess: Chess, elo: number, speed: Speed): boolean {
  if (plyOf(chess) >= theory(elo, speed)) return false;
  const options = bookMoves(chess.fen());
  return options.length > 0 && (elo >= 2500 || seen(options) >= familiar(elo));
}
/** Book moves by how often your level plays them, then by how often anyone does. */
function popular(fen: string, elo: number): string[] {
  const band = bandOf(elo), score = (m: BookMove) => (m.counts ? m.counts[band]! * 1000 + m.counts.reduce((a, b) => a + b, 0) : 0);
  return bookMoves(fen).sort((a, b) => score(b) - score(a)).map((m) => m.san);
}
function save(bag: Bag, chess: Chess, san: string, as: "main" | "second" | "fix"): Bag {
  const key = positionKey(chess.fen()), old = bag.moves[key] ?? [], had = old.find((m) => m.san === san);
  if (had && (as !== "fix" || (old[0] === had && had.fix))) return bag;
  const m = chess.moves({ verbose: true }).find((x) => x.san === san);
  if (!m) return bag;
  const move: BagMove = { san, from: m.from, to: m.to, ...(as === "fix" ? { fix: true } : {}) }, rest = old.filter((x) => x !== had);
  return { moves: { ...bag.moves, [key]: as === "second" ? [...rest, move] : [move, ...rest] } };
}

/** The arrows to show in a position, the main move first. None on the other side's turn: only your own moves are kept. */
export function arrowsAt(bag: Bag, chess: Chess, elo: number, speed: Speed): Arrow[] {
  const mine = bag.moves[positionKey(chess.fen())] ?? [], free = mine.length > 0 && known(chess, elo, speed);
  return mine.filter((m) => free || m.fix).map(({ from, to }, i) => ({ from, to, main: i === 0 }));
}

export interface OpeningNote {
  /** "mistake": say so after the game, not during it. */
  readonly kind: "none" | "known" | "saved" | "second" | "mistake";
  /** The move to play next time, after a mistake. */
  readonly correct?: string;
}
/**
 * Call with the position before one of the user's opening moves. Without an
 * analysis a move that is not in the book cannot be judged, so nothing is said about it.
 */
export function playedInOpening(bag: Bag, chess: Chess, san: string, analysis: PositionAnalysis | null, { elo, learn = true }: { elo: number; learn?: boolean }): { bag: Bag; note: OpeningNote } {
  const none = { bag, note: { kind: "none" } as OpeningNote };
  if (plyOf(chess) >= OPENING_PLIES) return none;
  const fen = chess.fen(), mine = bag.moves[positionKey(fen)] ?? [];
  if (mine.some((m) => m.san === san)) return { bag, note: { kind: "known" } };
  if (bookMoves(fen).some((m) => m.san === san)) {
    if (!mine.length && !learn) return none;
    return { bag: save(bag, chess, san, mine.length ? "second" : "main"), note: { kind: mine.length ? "second" : "saved" } };
  }
  const lossOf = (move: string) => analysis?.moves.find((m) => m.san === move)?.loss ?? null;
  if ((lossOf(san) ?? 0) < MISTAKE) return none;
  const correct = popular(fen, elo).find((m) => (lossOf(m) ?? Infinity) < MISTAKE) ?? analysis!.moves.find((m) => m.uci === analysis!.best)!.san;
  return { bag: save(bag, chess, correct, "fix"), note: { kind: "mistake", correct } };
}

/** Half-moves of an opening added by each game or study day. */
export const learningPace = (openings: number) => Math.round(2 + (6 * Math.max(0, Math.min(99, openings))) / 99);
/**
 * Careers: a game or a study day carries an opening a little further into the
 * bag. Follows the line as far as it is book, then the commonest moves at your
 * level, and adds the first `halfMoves` you did not know yet, up to your rating's
 * limit. Both sides' moves count, but only yours are kept.
 */
export function learnLine(bag: Bag, sans: readonly string[], color: "w" | "b", { elo, speed, openings, halfMoves = learningPace(openings) }: { elo: number; speed: Speed; openings: number; halfMoves?: number }): { bag: Bag; added: number; line: string[] } {
  const chess = new Chess(), line: string[] = [];
  let added = 0, following = true;
  while (added < halfMoves && known(chess, elo, speed)) {
    const options = bookMoves(chess.fen()), mine = chess.turn() === color, have = bag.moves[positionKey(chess.fen())];
    const next = sans[line.length];
    following &&= next !== undefined && options.some((o) => o.san === next);
    const san = following ? next! : (mine && have?.[0]?.san) || popular(chess.fen(), elo)[0]!;
    const old = mine && have?.some((m) => m.san === san);
    if (mine && !old) bag = save(bag, chess, san, have?.length ? "second" : "main");
    if (added || (mine && !old)) added++;
    chess.move(san); line.push(san);
  }
  return { bag, added, line };
}
