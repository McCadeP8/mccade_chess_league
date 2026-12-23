import { readFileSync } from "node:fs";
import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";
import { ENDGAMES, goalReached, nextEndgames } from "./endgames";
import { guessTurns, scoreGuess, type FamousFile } from "./famous";
import { nextOpponent, startingRating } from "./placement";
import { afterAttempt, isSolution, makePuzzles, mergePuzzles, pickDue, type MoveReport } from "./puzzles";
import { buildReview, winPercent, type ReviewMove } from "./review";

const START = new Chess().fen();
describe("puzzles", () => {
  const move = (over: Partial<MoveReport> = {}): MoveReport => ({ fen: START, played: "a3", best: "e4", also: ["d4"], loss: 200, line: ["e4", "e5"], winsMaterialOrMates: false, onlyMove: false, missedShownTactic: false, ...over });
  const skill = (over: Partial<MoveReport>) => makePuzzles([move(over)], "Test", 5)[0]?.skill;
  it("come from big mistakes and tactics that were shown", () => {
    expect(makePuzzles([move({ loss: 149 })], "Test", 5)).toEqual([]);
    expect(makePuzzles([move({ loss: 149, missedShownTactic: true })], "Test", 5)).toHaveLength(1);
    expect(makePuzzles([move({ played: "d4", missedShownTactic: true })], "Test", 5)).toEqual([]);
    expect(makePuzzles([move(), move()], "Test", 5)).toHaveLength(1);
  });
  it("are labelled by what they test", () => {
    expect(skill({})).toBe("Positional");
    expect(skill({ onlyMove: true })).toBe("Calculation");
    expect(skill({ onlyMove: true, winsMaterialOrMates: true })).toBe("Tactics");
    expect(skill({ winsMaterialOrMates: true, fen: "r1b1k2r/pppp4/8/8/8/8/PPPP4/R1B1K2R w - - 0 1" })).toBe("Endgame");
  });
  it("come back after 3, 10 and 30 days", () => {
    let p = makePuzzles([move()], "Test", 5)[0]!;
    expect([isSolution(p, "d4"), isSolution(p, "c4")]).toEqual([true, false]);
    const gaps = [5, 10, 20, 50].map((day) => { p = afterAttempt(p, true, day); return p.due - day; });
    expect(gaps).toEqual([3, 10, 30, 30]);
    expect(afterAttempt(p, false, 90)).toMatchObject({ solved: 0, due: 91 });
    expect(mergePuzzles([p], makePuzzles([move()], "Again", 95))).toMatchObject([{ solved: 0, due: 95, from: "Again" }]);
    const list = [{ ...p, id: "a", due: 4 }, { ...p, id: "b", due: 9 }, { ...p, id: "c", due: 2 }];
    expect(pickDue(list, 5).map((x) => x.id)).toEqual(["c", "a"]);
    expect(pickDue(list, 9, 1).map((x) => x.id)).toEqual(["c"]);
  });
});

describe("placement", () => {
  it("steps 400, 200, 100 and 50", () => {
    expect([[], [1], [1, 1], [1, 0], [1, 0.5, 0], [1, 1, 1, 1], [0, 0, 0, 0]].map((s) => nextOpponent(s as (0 | 0.5 | 1)[]))).toEqual([1200, 1600, 1800, 1400, 1500, 1950, 450]);
  });
  it("finds the rating that explains the results", () => {
    const games = (scores: (0 | 0.5 | 1)[], opponents = scores.map((_, i) => nextOpponent(scores.slice(0, i)))) => scores.map((score, i) => ({ score, opponent: opponents[i]! }));
    expect(startingRating(games([0.5, 0.5, 0.5, 0.5, 0.5]))).toBe(1200);
    // A clean sweep lands right at the top limit; one loss at the end is well short of it.
    expect(startingRating(games([1, 1, 1, 1, 1]))).toBe(2200);
    expect(startingRating(games([1, 1, 1, 1, 0]))).toBeGreaterThan(1850);
    expect(startingRating(games([1, 1, 1, 1, 0]))).toBeLessThan(2050);
    expect(startingRating(games([0, 0, 0, 0, 0]))).toBe(800);
    expect(startingRating(games([1, 1, 1, 1, 1], Array(5).fill(2200)))).toBe(2200);
    // Five wins and a pretend draw against 1200s: 5½ out of 6.
    expect(startingRating(games([1, 1, 1, 1, 1], Array(5).fill(1200)))).toBe(Math.round(1200 + 400 * Math.log10(11)));
  });
});

describe("review", () => {
  const move = (ply: number, over: Partial<ReviewMove> = {}): ReviewMove => ({ ply, fen: START, played: "Nf3", best: "Nf3", also: [], bestCp: 0, playedCp: 0, bestLine: ["Nf3"], playedLine: ["Nf3"], book: false, thinkMs: 60_000, lastUsefulMs: null, signals: [], traps: [], ...over });
  const bad = (ply: number, playedCp: number, over: Partial<ReviewMove> = {}) => move(ply, { played: "Qh5", playedCp, playedLine: ["Qh5", "g6"], ...over });
  const review = (...moves: ReviewMove[]) => buildReview({ moves, budgetMs: 6_600_000 });
  it("turns centipawns into expected results", () => { expect(winPercent(0)).toBe(50); expect(winPercent(300)).toBeCloseTo(75.1, 1); expect(winPercent(-300) + winPercent(300)).toBeCloseTo(100); });
  it("picks the three moves that mattered most, in order", () => {
    const r = review(bad(2, -100), bad(4, -500, { loses: 5 }), bad(6, -20), bad(8, -200), bad(10, -300), bad(12, 1200, { bestCp: 2000 }));
    expect(r.turningPoints.map((t) => t.ply)).toEqual([4, 8, 10]);
    expect(r.turningPoints[0]).toMatchObject({ before: 50, why: "Qh5 loses 5 points of material" });
    expect(r.turningPoints[1]!.why).toBe("Nf3 was 2.0 pawns better");
  });
  it("tells what was shown and missed from what needed more thought", () => {
    const r = review(bad(2, -200, { signals: [{ kind: "tactic", dueMs: 50_000 }, { kind: "only", dueMs: 90_000 }, { kind: "mate", dueMs: null }, { kind: "plan", dueMs: 1 }] }), move(4, { signals: [{ kind: "tactic", dueMs: 1 }] }), move(6, { played: "a3", playedCp: -10, signals: [{ kind: "danger", dueMs: 1 }] }));
    expect(r.walkedPast).toMatchObject([{ ply: 2, kind: "tactic", was: "shown" }, { ply: 2, kind: "only", was: "later", moreMs: 30_000 }]);
  });
  it("always praises something when it can", () => {
    expect(review(move(2, { signals: [{ kind: "tactic", dueMs: 90_000 }] }), move(4, { gap: 90 })).found).toMatchObject([{ ply: 2, kind: "tactic" }]);
    expect(review(move(2, { gap: 20 }), move(4, { gap: 90 }), move(6, { gap: 200, book: true })).found).toMatchObject([{ ply: 4, kind: "best" }]);
    expect(review(bad(2, -300)).found).toEqual([]);
  });
  it("puts the trap you fell for first", () => {
    const trap = (san: string, loss: number) => ({ san, loss, line: [san] });
    expect(review(bad(2, -300, { traps: [trap("Qxb7", 900), trap("Qh5", 300)] })).traps.map((t) => [t.san, t.fellForIt])).toEqual([["Qh5", true], ["Qxb7", false]]);
  });
  it("judges the clock", () => {
    const signals = [{ kind: "tactic" as const, dueMs: 240_000 }];
    const r = review(move(2, { thinkMs: 300_000, lastUsefulMs: 240_000, signals }), move(4, { thinkMs: 900_000, lastUsefulMs: 40_000 }), bad(6, -300, { thinkMs: 5_000, signals }), move(8));
    expect(r.clock.moves.map((m) => m.verdict)).toEqual(["paid", "wasted", "hurried", ""]);
    expect(r.clock).toMatchObject({ totalMs: 1_265_000, wastedMs: 860_000 });
  });
});

describe("famous games", () => {
  const file = JSON.parse(readFileSync("public/famous.json", "utf8")) as FamousFile;
  it("are legal, decisive and credited", () => {
    expect(file.license).toBe("CC BY-SA 4.0");
    expect(file.games).toHaveLength(60);
    expect(new Set(file.games.map((g) => g.id)).size).toBe(60);
    for (const g of file.games) {
      expect(Math.min(g.whiteElo, g.blackElo)).toBeGreaterThanOrEqual(2650);
      expect(g.side).toBe(g.result === "1-0" ? "w" : "b");
      expect(g.link).toMatch(/^https:\/\/lichess\.org\//);
      const turns = guessTurns(g);
      expect(turns.length).toBeGreaterThan(10);
      expect(turns.every((t) => t.fen.split(" ")[1] === g.side)).toBe(true);
    }
  });
  it("score a guess", () => {
    expect([scoreGuess("e4", "e4"), scoreGuess("d4", "e4", 5), scoreGuess("d4", "e4", 25), scoreGuess("d4", "e4", 60), scoreGuess("d4", "e4", 200), scoreGuess("d4", "e4")].map((s) => s.points)).toEqual([3, 3, 2, 1, 0, 0]);
  });
});

describe("endgames", () => {
  it("are legal, start with your move and are not over", () => {
    expect(new Set(ENDGAMES.map((e) => e.id)).size).toBe(ENDGAMES.length);
    for (const e of ENDGAMES) {
      const c = new Chess(e.fen);
      expect(c.turn()).toBe(e.side);
      expect(c.isGameOver()).toBe(false);
      // The side that just moved may not be in check.
      const kings = c.board().flat().filter((p) => p?.type === "k" && p.color !== e.side);
      expect(c.isAttacked(kings[0]!.square, e.side)).toBe(false);
    }
  });
  it("offer the easiest unsolved first", () => {
    expect(nextEndgames(["queen-mate"], 1)[0]!.id).toBe("rook-mate");
    expect(nextEndgames(ENDGAMES.map((e) => e.id))).toHaveLength(3);
    expect([goalReached(ENDGAMES[0]!, 0.5), goalReached(ENDGAMES[3]!, 0.5)]).toEqual([false, true]);
  });
});
