import { expect, it } from "vitest";
import { budgetMinutes, controlLabel, gainMs, nextPeriod, periodAt, timeControl, TIME_CONTROLS } from "./timeControls";

const gains = (id: string, ...moves: number[]) => moves.map((n) => gainMs(timeControl(id).periods, n) / 1000);

it("finds every event's control by id, and keeps its id for saves", () => {
  for (const id of ["wc", "norway", "grandswiss", "worldcup", "90+30", "60+30", "15+10", "10+10", "10+5", "5+3", "3+2", "3+1", "5+1", "1+1", "wc:quick", "90+30:quick"]) {
    expect(timeControl(id).id).toBe(id);
    expect(timeControl(id).periods.at(-1)!.moves).toBeNull();
  }
  expect(["wc", "60+30", "10+5", "10+10", "5+1", "1+1", "4+2"].map((id) => timeControl(id).speed)).toEqual(["classical", "classical", "rapid", "rapid", "blitz", "blitz", "blitz"]);
  // Any plain control sorts itself the way the listed ones do; nonsense is 15+10, as before.
  for (const t of TIME_CONTROLS) expect(timeControl(t.id)).toBe(t);
  expect(timeControl("nonsense").id).toBe("15+10");
});
it("adds time on completing moves 40 and 60", () => {
  expect(gains("wc", 1, 39, 40, 41, 60)).toEqual([0, 0, 1800, 30, 30]);
  expect(gains("norway", 39, 40, 41)).toEqual([0, 0, 10]);
  expect(gains("grandswiss", 1, 39, 40, 41, 59, 60, 61)).toEqual([30, 30, 3030, 30, 30, 930, 30]);
  expect(gains("worldcup", 39, 40, 41, 60)).toEqual([30, 1830, 30, 30]);
  expect(gains("15+10", 1, 40, 60)).toEqual([10, 10, 10]);
});
it("knows the period from the moves played", () => {
  const p = timeControl("grandswiss").periods;
  expect([0, 39, 40, 59, 60, 200].map((n) => [periodAt(p, n).index, periodAt(p, n).movesLeft])).toEqual([[0, 40], [0, 1], [1, 20], [1, 1], [2, null], [2, null]]);
  expect(nextPeriod(p, 60)).toBeUndefined();
  expect(nextPeriod(p, 39)).toEqual({ movesLeft: 1, bonusMs: 60 * 60_000 });
});
it("quick games cut only classical time, to a quarter", () => {
  expect(timeControl("wc:quick").periods).toEqual([{ moves: 40, minutes: 30, increment: 0 }, { moves: null, minutes: 7.5, increment: 7.5 }]);
  expect(timeControl("wc:quick").speed).toBe("classical");
  expect(timeControl("15+10:quick")).toBe(timeControl("15+10"));
});
it("works out budgets", () => {
  expect(["90+30", "wc", "15+10", "3+2", "grandswiss", "worldcup", "wc:quick"].map((id) => +budgetMinutes(timeControl(id)).toFixed(1))).toEqual([110, 120, 21.7, 4.3, 120, 110, 30]);
});
it("describes itself", () => {
  expect(["15+10", "wc", "norway", "grandswiss", "worldcup"].map((id) => controlLabel(timeControl(id)))).toEqual([
    "15+10", "40 moves in 120 min, then 30 min, +30 s a move from move 41", "120 min, +10 s a move from move 41",
    "40 moves in 100 min, 20 more in 50 min, then 15 min, +30 s a move", "40 moves in 90 min, then 30 min, +30 s a move"]);
});
