/**
 * The review after a game: what turned it, what you missed, what you found and
 * where your time went. No engine here: the caller fills in ReviewMove from the
 * analysis and the thinking model. All scores are centipawns from your side,
 * with mates near ±10,000, and every reason comes from the engine's lines.
 */
import type { Puzzle } from "./types";

export type SignalKind = "only" | "mate" | "tactic" | "danger" | "plan";
export interface ReviewSignal {
  readonly kind: SignalKind;
  /** Thinking time after which it appears, or null if it is beyond your skill. It was shown if this is at most thinkMs. */
  readonly dueMs: number | null;
  /** Such as "Mate in 4", or the square that glows. */
  readonly detail?: string;
}
/** A tempting blunder: it looks fine and loses. */
export interface ReviewTrap { readonly san: string; readonly loss: number; /** The move and the reply that punishes it, in SAN. */ readonly line: readonly string[] }
/** One of your moves. */
export interface ReviewMove {
  /** Half-moves played before it, so 0 is White's first move. */
  readonly ply: number;
  readonly fen: string;
  readonly played: string; readonly best: string;
  /** Other moves as good as the best one. */
  readonly also: readonly string[];
  /** Your score with the best move, and after the move you played. */
  readonly bestCp: number; readonly playedCp: number;
  /** How much worse the second-best move is, in centipawns. */
  readonly gap?: number;
  /** The best line starting with the best move, and what followed yours starting with it. */
  readonly bestLine: readonly string[]; readonly playedLine: readonly string[];
  /** Points of material the best line wins, and the played line loses. */
  readonly wins?: number; readonly loses?: number;
  /** From the opening bag or book. */
  readonly book: boolean;
  readonly thinkMs: number;
  /** Thinking time at which the last useful thing appeared (a signal or a crossed-out move), if any did. */
  readonly lastUsefulMs: number | null;
  readonly signals: readonly ReviewSignal[];
  /** Tempting blunders still on your list when you moved, the played one included. */
  readonly traps: readonly ReviewTrap[];
}
export interface ReviewInput {
  /** Yours, in order. */
  readonly moves: readonly ReviewMove[];
  /** Thinking time for the first 40 moves: the "budget" of the insight module, in ms. */
  readonly budgetMs: number;
  readonly openings?: readonly string[];
  readonly corrections?: readonly { readonly fen: string; readonly played: string; readonly correct: string }[];
  readonly puzzles?: readonly Puzzle[];
}

export interface TurningPoint { readonly ply: number; readonly played: string; readonly better: string; /** Expected result, 0 to 100, with the best move and after yours. */ readonly before: number; readonly after: number; readonly line: readonly string[]; readonly punished: readonly string[]; readonly why: string }
export interface TrapItem extends ReviewTrap { readonly ply: number; readonly fellForIt: boolean }
export interface MissedItem { readonly ply: number; readonly kind: SignalKind; readonly detail?: string; readonly played: string; readonly best: string; /** shown: you saw it. later: needed this much more thought. */ readonly was: "shown" | "later" | "alone"; readonly moreMs?: number }
export interface FoundItem { readonly ply: number; readonly san: string; readonly kind: SignalKind | "best"; readonly text: string }
export interface ClockItem { readonly ply: number; readonly san: string; readonly thinkMs: number; /** Time after the last useful thing appeared. */ readonly idleMs: number; readonly verdict: "paid" | "wasted" | "hurried" | "" }
export interface Review {
  readonly turningPoints: readonly TurningPoint[]; readonly traps: readonly TrapItem[]; readonly walkedPast: readonly MissedItem[]; readonly found: readonly FoundItem[];
  readonly clock: { readonly moves: readonly ClockItem[]; readonly totalMs: number; readonly wastedMs: number };
  readonly bag: { readonly openings: readonly string[]; readonly corrections: NonNullable<ReviewInput["corrections"]> }; readonly puzzles: readonly Puzzle[];
}

/** Centipawns to expected result, 0 to 100: the curve Lichess fitted to real games. */
export const winPercent = (cp: number) => 100 / (1 + Math.exp(-0.00368208 * Math.max(-1000, Math.min(1000, cp))));
const MIN_SWING = 5, SMALL_LOSS = 30, SHOWN: Record<SignalKind, string> = {
  only: "the only move that held", mate: "the way to deal with the mate", tactic: "the winning tactic", danger: "the answer to the threat", plan: "the plan",
};
const isMate = (line: readonly string[]) => line.some((s) => s.endsWith("#"));
const lossOf = (m: ReviewMove) => Math.max(0, m.bestCp - m.playedCp);
const isBest = (m: ReviewMove) => m.played === m.best || m.also.includes(m.played);
/** The review of a game played without the move list and signals: what there was to find, and nothing about what was shown or when. */
export const withoutInsight = (r: Review): Review => ({
  ...r, traps: r.traps.filter((t) => t.fellForIt), walkedPast: r.walkedPast.map(({ moreMs: _, ...m }) => ({ ...m, was: "alone" as const })),
  found: r.found.map((f) => ({ ...f, text: f.kind === "best" ? `${f.san} was the best move, and nothing else came close` : `${f.san} was ${SHOWN[f.kind]}` })),
  clock: { ...r.clock, wastedMs: 0, moves: r.clock.moves.map((m) => ({ ...m, verdict: "" as const })) }, bag: { ...r.bag, corrections: [] }, puzzles: [],
});
/** Danger has many answers, so any move that loses little will do. Everything else needs the right move. */
const solved = (m: ReviewMove, kind: SignalKind) => isBest(m) || (kind === "danger" && lossOf(m) < SMALL_LOSS);
/** Plan cards have no right move, so they cannot be found or missed. */
const testable = (m: ReviewMove) => m.signals.filter((s) => s.kind !== "plan");
const wasShown = (m: ReviewMove, s: ReviewSignal) => s.dueMs !== null && s.dueMs <= m.thinkMs;

function why(m: ReviewMove): string {
  const points = (n: number) => `${n} point${n === 1 ? "" : "s"} of material`;
  const yours = isMate(m.playedLine) ? `${m.played} allows mate` : (m.loses ?? 0) > 0 ? `${m.played} loses ${points(m.loses!)}` : "";
  const better = isMate(m.bestLine) ? `${m.best} forces mate` : (m.wins ?? 0) > 0 ? `${m.best} wins ${points(m.wins!)}` : "";
  return [yours, better].filter(Boolean).join("; ") || `${m.best} was ${(Math.min(lossOf(m), 9999) / 100).toFixed(1)} pawns better`;
}

export function buildReview({ moves, budgetMs, openings = [], corrections = [], puzzles = [] }: ReviewInput): Review {
  const swing = (m: ReviewMove) => winPercent(m.bestCp) - winPercent(m.playedCp);
  const turningPoints = moves.filter((m) => !isBest(m) && swing(m) >= MIN_SWING).sort((a, b) => swing(b) - swing(a)).slice(0, 3).sort((a, b) => a.ply - b.ply)
    .map((m): TurningPoint => ({ ply: m.ply, played: m.played, better: m.best, before: winPercent(m.bestCp), after: winPercent(m.playedCp), line: m.bestLine, punished: m.playedLine, why: why(m) }));

  const traps = moves.flatMap((m) => m.traps.map((t): TrapItem => ({ ...t, ply: m.ply, fellForIt: t.san === m.played }))).sort((a, b) => Number(b.fellForIt) - Number(a.fellForIt) || b.loss - a.loss);

  const walkedPast = moves.flatMap((m) => testable(m).filter((s) => s.dueMs !== null && !solved(m, s.kind))
    .map((s): MissedItem => ({ ply: m.ply, kind: s.kind, detail: s.detail, played: m.played, best: m.best, ...(wasShown(m, s) ? { was: "shown" as const } : { was: "later" as const, moreMs: s.dueMs! - m.thinkMs }) })));

  const found = moves.flatMap((m): FoundItem[] => {
    if (m.book) return [];
    const s = testable(m).find((x) => !wasShown(m, x) && solved(m, x.kind));
    return s ? [{ ply: m.ply, san: m.played, kind: s.kind, text: `${m.played} was ${SHOWN[s.kind]}, and you played it before it was shown` }] : [];
  });
  if (!found.length) {
    // Nothing found ahead of a signal: praise the best move that was hardest to replace and that nothing pointed at.
    const [m] = moves.filter((x) => !x.book && isBest(x) && (x.gap ?? 0) > 0 && !testable(x).some((s) => wasShown(x, s))).sort((a, b) => b.gap! - a.gap!);
    if (m) found.push({ ply: m.ply, san: m.played, kind: "best", text: `${m.played} was the best move, and nothing pointed to it` });
  }

  const clock = moves.map((m): ClockItem => {
    const idleMs = Math.max(0, m.thinkMs - (m.lastUsefulMs ?? 0)), loss = lossOf(m), long = m.thinkMs > budgetMs * 0.03;
    const sawIt = testable(m).some((s) => wasShown(m, s));
    const verdict = m.book ? ""
      : long && loss < SMALL_LOSS && m.lastUsefulMs !== null && (sawIt || idleMs <= m.thinkMs / 2) ? "paid"
      : long && idleMs > budgetMs * 0.03 ? "wasted"
      // Something was about to appear that would have stopped a bad move.
      : loss >= 75 && m.thinkMs < budgetMs * 0.01 && testable(m).some((s) => s.dueMs !== null && !wasShown(m, s)) ? "hurried" : "";
    return { ply: m.ply, san: m.played, thinkMs: m.thinkMs, idleMs, verdict };
  });
  return {
    turningPoints, traps, walkedPast, found,
    clock: { moves: clock, totalMs: clock.reduce((s, c) => s + c.thinkMs, 0), wastedMs: clock.reduce((s, c) => s + (c.verdict === "wasted" ? c.idleMs : 0), 0) },
    bag: { openings, corrections }, puzzles,
  };
}
