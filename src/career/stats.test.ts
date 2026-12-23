import { expect, it } from "vitest";
import type { ReviewMove } from "./review";
import { accuracyOf, clockNumbers, moveAccuracy, percent, qualityNumbers, statsOf, type StatGame } from "./stats";

const SCHOLAR = "e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#".split(" "), CASTLED = "e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Nxe4".split(" ");
const game = (score: 0 | 0.5 | 1, more: Partial<StatGame> = {}): StatGame => ({ speed: "rapid", color: "w", score, how: score === 0.5 ? "agreement" : "resignation", moves: CASTLED, opponent: 1, name: "Ann", theirs: 1500, mine: 1500, when: "today", ...more });

it("counts nothing without games", () => {
  const s = statsOf([]);
  expect([s.all.n, s.performance, s.now, s.quality, s.clock, s.calendar, s.people.nemesis, s.badges.filter((b) => b.have >= b.need).length]).toEqual([0, null, null, null, null, null, null, 0]);
});
it("follows streaks in the order the games were played", () => {
  // Latest first: played as win, win, win, loss, draw, win, win.
  const s = statsOf([1, 1, 0.5, 0, 1, 1, 1].map((x) => game(x as 0 | 0.5 | 1)));
  expect(s.streaks).toEqual({ wins: 3, unbeaten: 3, losses: 1, winless: 2 });
  expect(s.now).toEqual({ kind: "wins", n: 2 });
  expect(s.form).toEqual([1, 1, 1, 0, 0.5, 1, 1]);
  expect(percent(s.all)).toBeCloseTo((100 * 5.5) / 7);
});
it("reads the moves: only yours, where they land, and who gives mate", () => {
  const s = statsOf([game(1, { moves: SCHOLAR, how: "checkmate" }), game(0), game(0, { color: "b" })]);
  // 4 + 5 as White and 5 as Black.
  expect(s.moves.own).toBe(14);
  expect([s.moves.captures, s.moves.checks, s.moves.quickQueen]).toEqual([2, 1, 1]);
  expect(s.moves.squares).toMatchObject({ f7: 1, g1: 1, e4: 3, e5: 1 });
  expect(s.moves.mates).toEqual({ P: 0, N: 0, B: 0, R: 0, Q: 1, K: 0 });
  expect(s.moves.castled.map((r) => [r.key, r.n])).toEqual([["Kingside", 1], ["Never castled", 2]]);
  expect(s.games.quickestMate?.moves.length).toBe(7);
  expect(s.moves.first).toEqual([["e4", 2]]);
});
it("counts promotions and queenside castling on the right squares", () => {
  const s = statsOf([game(1, { color: "b", moves: ["a4", "O-O-O", "a5", "exd1=N+"] })]);
  expect(s.moves.squares).toEqual({ c8: 1, d1: 1 });
  expect([s.moves.promotions, s.moves.under, s.moves.checks]).toEqual([1, 1, 1]);
});
it("finds upsets, slips, a nemesis, a favourite and paid-back losses", () => {
  const ann = { opponent: 1, name: "Ann" }, bo = { opponent: 2, name: "Bo", title: "GM" as const, theirs: 1900 };
  const s = statsOf([game(1, ann), game(0, ann), game(0, ann), game(0, ann), game(1, bo), game(1, bo), game(1, bo), game(0, { opponent: 3, name: "Cy", theirs: 1200 })]);
  expect(s.people.nemesis?.key).toBe("Ann"); expect(s.people.favourite?.key).toBe("Bo");
  expect([s.people.revenge, s.people.met]).toEqual([1, 3]);
  expect([s.games.upset?.name, s.games.slip?.name]).toEqual(["Bo", "Cy"]);
  expect(s.gaps.map((g) => [g.key, g.n])).toEqual([["200+ above you", 3], ["Within 50 of you", 4], ["200+ below you", 1]]);
  expect(s.badges.find((b) => b.name === "Giant killer")!.have).toBe(300);
});
it("sums up the clock and the quality of a game", () => {
  expect(clockNumbers([{ ply: 0, spentMs: 1000, clockMs: 59_000 }, { ply: 2, spentMs: 9000, clockMs: 50_000 }], SCHOLAR)).toEqual({ thinkMs: 10_000, timed: 2, longestMs: 9000, longestSan: "Bc4", lowMs: 50_000 });
  expect(clockNumbers([], [])).toBeUndefined();
  expect([moveAccuracy(50, 50), moveAccuracy(40, 60)].map(Math.round)).toEqual([100, 100]);
  expect(moveAccuracy(90, 10)).toBeLessThan(5);
  const start = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", ending = "4k3/8/8/8/8/8/4P3/R3K3 w - - 0 1";
  const move = (m: Partial<ReviewMove>): ReviewMove => ({ ply: 0, fen: start, played: "e4", best: "e4", also: [], bestCp: 0, playedCp: 0, bestLine: [], playedLine: [], book: false, thinkMs: 0, lastUsefulMs: null, signals: [], traps: [], ...m });
  const q = qualityNumbers([move({ book: true }), move({ gap: 200 }), move({ ply: 30, played: "Qh5", playedCp: -900 }), move({ ply: 60, fen: ending, bestCp: 900, playedCp: 900 })], { found: [], walkedPast: [], traps: [], clock: { moves: [], totalMs: 0, wastedMs: 0 } });
  expect(q.phases.map((p) => p[0])).toEqual([1, 1, 1]);
  expect([q.best, q.blunders, q.onlyMoves]).toEqual([2, 1, 1]);
  expect(accuracyOf(q)).toBeGreaterThan(66); expect(accuracyOf(q)).toBeLessThan(75);
  const s = statsOf([game(1, { quality: { ...q, low: 12 } }), game(0, { quality: { ...q, low: 12, high: 97 } }), game(1)]);
  expect([s.quality?.games, s.quality?.comebacks, s.quality?.thrown, s.quality?.moves]).toEqual([2, 1, 1, 6]);
});
it("counts days in a row by the calendar", () => {
  const on = (day: number) => game(1, { date: new Date(2026, 2, day, 23, 30).toISOString() });
  const s = statsOf([on(9), on(8), on(7), on(7), on(2)]);
  expect([s.calendar?.days, s.calendar?.streak]).toEqual([4, 3]);
});
