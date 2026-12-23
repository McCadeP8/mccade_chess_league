/** Training puzzles made from your own mistakes, brought back after 3, 10 and 30 days. */
import type { Puzzle, Skill } from "./types";

export interface MoveReport {
  /** The position before your move. */
  readonly fen: string;
  readonly played: string; readonly best: string;
  /** Other moves as good as the best one. */
  readonly also: readonly string[];
  /** Centipawns worse than the best move. */
  readonly loss: number;
  /** The best line, starting with the best move. */
  readonly line: readonly string[];
  readonly winsMaterialOrMates: boolean;
  readonly onlyMove: boolean;
  /** The tactic's piece was glowing and you played something else. */
  readonly missedShownTactic: boolean;
}
export const PUZZLE_LOSS = 150, RETURN_DAYS = [3, 10, 30] as const;

/** Pieces besides kings and pawns. */
export const pieceCount = (fen: string) => (fen.split(" ")[0]!.match(/[nbrq]/gi) ?? []).length;
export const puzzleSkill = (m: Pick<MoveReport, "fen" | "winsMaterialOrMates" | "onlyMove">): Skill =>
  pieceCount(m.fen) <= 6 ? "Endgame" : m.winsMaterialOrMates ? "Tactics" : m.onlyMove ? "Calculation" : "Positional";
/** The same position is the same puzzle, however you got there. */
const keyOf = (fen: string) => fen.split(" ").slice(0, 4).join(" ");

/** today: days since the career began. from: where it happened, such as "Local open, round 3". */
export function makePuzzles(moves: readonly MoveReport[], from: string, today: number): Puzzle[] {
  const wrong = moves.filter((m) => m.played !== m.best && !m.also.includes(m.played) && (m.loss >= PUZZLE_LOSS || m.missedShownTactic));
  return mergePuzzles([], wrong.map((m) => ({ id: keyOf(m.fen), fen: m.fen, best: m.best, also: m.also, line: m.line, skill: puzzleSkill(m), played: m.played, loss: m.loss, from, due: today, solved: 0 })));
}
/** Adds new puzzles. Missing the same position again starts its puzzle over. */
export function mergePuzzles(old: readonly Puzzle[], fresh: readonly Puzzle[]): Puzzle[] {
  const all = new Map(old.map((p) => [p.id, p]));
  for (const p of fresh) all.set(p.id, p);
  return [...all.values()];
}
export const isSolution = (p: Puzzle, san: string) => san === p.best || p.also.includes(san);
/** After an attempt: solved puzzles wait longer each time, up to 30 days; a failed one is back tomorrow. */
export function afterAttempt(p: Puzzle, right: boolean, today: number): Puzzle {
  return right ? { ...p, solved: p.solved + 1, due: today + RETURN_DAYS[Math.min(p.solved, RETURN_DAYS.length - 1)]! } : { ...p, solved: 0, due: today + 1 };
}
/** What to train today: the longest overdue first, then the costliest mistakes. */
export const pickDue = (puzzles: readonly Puzzle[], today: number, n = 10): Puzzle[] =>
  puzzles.filter((p) => p.due <= today).sort((a, b) => a.due - b.due || b.loss - a.loss || (a.id < b.id ? -1 : 1)).slice(0, n);
