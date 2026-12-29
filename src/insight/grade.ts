/** A grade for every move of a game, from the scan. No engine here. */
import type { Move } from "chess.js";
import { winPercent } from "../career/review";
import { moveAccuracy } from "../career/stats";
import { bookMoves } from "../chess/openings";
import type { Scan } from "./scan";
import { boardOf, hangs } from "./see";

export const GRADES = ["brilliant", "great", "best", "excellent", "good", "book", "forced", "inaccuracy", "miss", "mistake", "blunder"] as const;
export type Grade = (typeof GRADES)[number];
/** What each grade is called, its mark, and what earns it. The numbers are points of expected result, 0 to 100. */
export const GRADE: Record<Grade, { readonly name: string; readonly mark: string; readonly is: string; readonly means: string }> = {
  brilliant: { name: "Brilliant", mark: "!!", is: "is brilliant", means: "Gives up material, and is still the best move" },
  great: { name: "Great", mark: "!", is: "is a great move", means: "The only good move here" },
  best: { name: "Best", mark: "★", is: "is the best move", means: "The engine's first choice" },
  excellent: { name: "Excellent", mark: "☆", is: "is excellent", means: "Costs less than 2 points" },
  good: { name: "Good", mark: "✓", is: "is good", means: "Costs 2 to 5 points" },
  book: { name: "Book", mark: "≡", is: "is a book move", means: "Known opening theory" },
  forced: { name: "Forced", mark: "→", is: "was forced", means: "The only legal move" },
  inaccuracy: { name: "Inaccuracy", mark: "?!", is: "is an inaccuracy", means: "Costs 5 to 10 points" },
  miss: { name: "Miss", mark: "×", is: "is a miss", means: "Lets the other side off after their mistake" },
  mistake: { name: "Mistake", mark: "?", is: "is a mistake", means: "Costs 10 to 20 points" },
  blunder: { name: "Blunder", mark: "??", is: "is a blunder", means: "Costs 20 points or more" },
};
export interface GradedMove {
  readonly ply: number; readonly san: string; readonly color: "w" | "b"; readonly grade: Grade;
  /** The mover's expected result, 0 to 100, with the best move and after the one played. */ readonly before: number; readonly after: number;
  /** The best move, and the line it starts. */ readonly best: string; readonly line: readonly string[];
  /** What follows the move played, starting with it. */ readonly next: readonly string[];
  /** Centipawns after the move, from White's side. */ readonly cp: number;
}
const BOOK_PLIES = 30;

/** Grades as many moves as the scan covers. A move needs the position after it too. */
export function gradeGame(moves: readonly Move[], scan: Scan): GradedMove[] {
  const out: GradedMove[] = [];
  let book = true;
  for (let ply = 0; ply < moves.length && ply + 1 < scan.length; ply++) {
    const m = moves[ply]!, spot = scan[ply]!, then = scan[ply + 1]!, last = moves[ply - 1], prev = out[ply - 1];
    book &&= ply < BOOK_PLIES && bookMoves(m.before).some((b) => b.san === m.san);
    // The position after the move was searched a move deeper, so if it says better, it is.
    const isBest = spot.line[0] === m.san, after = winPercent(-then.cp), before = isBest ? after : Math.max(winPercent(spot.cp), after), drop = before - after;
    const only = spot.second === undefined, gap = only ? 0 : winPercent(spot.cp) - winPercent(spot.second!), retakes = !!m.captured && !!last?.captured && last.to === m.to;
    const grade: Grade = book ? "book" : only ? "forced"
      : isBest || drop < 0.5 ? (after >= 50 && winPercent(spot.second!) < 95 && isBest && hangs(boardOf(m.before), m.lan) >= 2 ? "brilliant" : isBest && gap >= 15 && !retakes ? "great" : "best")
      : drop < 2 ? "excellent" : drop < 5 ? "good"
      // They had just slipped, and this gives the chance back without making things worse than they were.
      : drop >= 10 && prev && prev.before - prev.after >= 10 && after >= 100 - prev.before - 5 ? "miss"
      : drop < 10 ? "inaccuracy" : drop < 20 ? "mistake" : "blunder";
    out.push({ ply, san: m.san, color: m.color, grade, before, after, best: spot.line[0] ?? m.san, line: spot.line, next: [m.san, ...then.line], cp: m.color === "w" ? -then.cp : then.cp });
  }
  return out;
}
/** One side's accuracy, 0 to 100, book and forced moves left out. Null if nothing is left. */
export function accuracy(graded: readonly GradedMove[], color: "w" | "b"): number | null {
  const own = graded.filter((g) => g.color === color && g.grade !== "book" && g.grade !== "forced");
  return own.length ? own.reduce((s, g) => s + moveAccuracy(g.before, g.after), 0) / own.length : null;
}
