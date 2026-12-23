import { expect, it } from "vitest";
import type { Score } from "../game/elo";
import { makeSheets, performanceRating, rankSheets } from "./tiebreaks";
import type { GameLog, Tiebreak } from "./types";

const g = (round: number, white: number, black: number, score: Score, armageddon = false): GameLog => ({ round, white, black, score, tc: "wc", speed: "classical", kind: armageddon ? "playoff" : "main", ...(armageddon && { armageddon }) });
// A 1.5, B 2, C 1, D 1.5, everyone having met once.
const [A, B, C, D] = [1, 2, 3, 4], field = [{ id: A, elo: 2500 }, { id: B, elo: 2400 }, { id: C, elo: 2300 }, { id: D, elo: 2200 }];
const robin = [g(1, A, B, 1), g(1, C, D, 0.5), g(2, A, C, 0.5), g(2, B, D, 1), g(3, D, A, 1), g(3, B, C, 1)];
const ids = (t: Tiebreak[]) => rankSheets(makeSheets(field, robin), t, 1).map((r) => r.id);
const values = (t: Tiebreak) => Object.fromEntries(rankSheets(makeSheets(field, robin), [t], 1).map((r) => [r.id, r.tiebreaks[0]]));

it("direct encounter puts the winner of the game first", () => expect(ids(["direct"])).toEqual([B, D, A, C]));
it("Sonneborn-Berger adds beaten opponents' scores and half of drawn ones'", () => { expect(values("sonneborn")).toEqual({ [A]: 2 + 0.5, [B]: 1 + 1.5, [C]: 0.75 + 0.75, [D]: 1.5 + 0.5 }); expect(ids(["sonneborn"])).toEqual([B, A, D, C]); });
it("Buchholz adds all opponents' scores, and cut 1 drops the lowest", () => { expect(values("buchholz")).toEqual({ [A]: 4.5, [B]: 4, [C]: 5, [D]: 4.5 }); expect(values("buchholzCut1")).toEqual({ [A]: 3.5, [B]: 3, [C]: 3.5, [D]: 3.5 }); });
it("average opponent rating cut 1 drops the lowest-rated opponent", () => expect(values("aroCut1")).toEqual({ [A]: 2350, [B]: 2400, [C]: 2450, [D]: 2450 }));
it("counts wins and games with Black", () => { expect(values("wins")).toEqual({ [A]: 1, [B]: 2, [C]: 0, [D]: 1 }); expect(values("blacks")).toEqual({ [A]: 1, [B]: 1, [C]: 2, [D]: 2 }); });
it("shares a rank when nothing separates, and lots always does", () => {
  expect(rankSheets(makeSheets(field, robin), ["buchholz"], 1).map((r) => r.rank)).toEqual([1, 2, 2, 4]);
  const seen = new Set(Array.from({ length: 20 }, (_, s) => rankSheets(makeSheets(field, robin), ["lots"], s)[1]!.id));
  expect(seen).toEqual(new Set([A, D]));
});
it("asks direct encounter again about those still tied", () => {
  // X, Y, Z and W all finish on 2.5. Among themselves: X 2.5, Y 1.5, Z 1.5, W 0.5. Y beat Z, so Y is ahead although Z is rated higher.
  const [X, Y, Z, W, P, Q] = [1, 2, 3, 4, 5, 6], f = [2300, 2200, 2500, 2400, 2000, 2000].map((elo, i) => ({ id: i + 1, elo }));
  const all = [g(1, X, Y, 1), g(1, X, Z, 0.5), g(1, X, W, 1), g(2, Y, Z, 1), g(2, Y, W, 0.5), g(2, Z, W, 1), g(3, Y, P, 1), g(3, Z, P, 1), g(3, W, P, 1), g(4, W, Q, 1)];
  expect(rankSheets(makeSheets(f, all), ["direct"], 1).slice(0, 4).map((r) => [r.id, r.rank])).toEqual([[X, 1], [Y, 2], [Z, 3], [W, 4]]);
});
it("only uses an incomplete direct encounter when nobody could catch the leader", () => {
  const f = [1, 2, 3, 4, 5].map((id) => ({ id, elo: 2000 + id }));
  // 1, 2 and 3 all finish on 1. 1 beat 2 but never met 3, who could still have scored 2: nobody is ahead.
  const rows = rankSheets(makeSheets(f, [g(1, 1, 2, 1), g(1, 3, 4, 1), g(2, 2, 5, 1)]), ["direct"], 1);
  expect(rows.slice(0, 3).map((r) => r.rank)).toEqual([1, 1, 1]);
});
it("counts a bye as an opponent on the same score", () => {
  const s = makeSheets(field.slice(0, 3), [g(1, A, B, 1)], false, [A, C]);
  const r = rankSheets(s, ["buchholz"], 1);
  expect(r[0]).toMatchObject({ id: A, score: 2, games: 1, tiebreaks: [2] });
});
it("scores Norway Chess 3, 1.5, 1 and 0", () => {
  const s = makeSheets(field, [g(1, A, B, 1), g(1, C, D, 0.5), g(1, C, D, 0.5, true)], true);
  expect([A, B, C, D].map((id) => s.get(id)!.score)).toEqual([3, 0, 1, 1.5]);
});
it("works out performance ratings from FIDE's table", () => {
  const nine = (elo: number) => Array<number>(9).fill(elo);
  expect([[2380, 7], [2434, 6.5], [2475, 6], [2520, 5.5]].map(([e, s]) => performanceRating(nine(e!), s!))).toEqual([2600, 2600, 2600, 2600]);
  expect(performanceRating(nine(2000), 0)).toBe(1200);
});
