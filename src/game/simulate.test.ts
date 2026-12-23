import { expect, it } from "vitest";
import { createRng } from "../chess/rng";
import { odds, simulateGame } from "./simulate";
import { playSwiss } from "./swiss";

it("matches real results: [white, black, White's score %, draws %] from the fitted games", () => {
  for (const [w, b, score, draws] of [[1550, 1550, 52, 23], [1950, 1750, 74, 20], [2300, 2300, 55, 44], [2350, 2250, 65, 37], [2475, 2475, 55, 54], [2575, 2375, 76, 29], [2620, 2620, 54, 54]] as const) {
    const o = odds(w, b);
    expect(Math.abs((o.win + o.draw / 2) * 100 - score), `${w}-${b} score`).toBeLessThan(6);
    expect(Math.abs(o.draw * 100 - draws), `${w}-${b} draws`).toBeLessThan(7);
  }
});
it("never gives an impossible chance", () => { for (let w = 800; w <= 2800; w += 100) for (let b = 800; b <= 2800; b += 100) { const o = odds(w, b); expect(Math.min(o.win, o.draw, o.loss)).toBeGreaterThanOrEqual(0); } });
it("runs a 200-player Swiss with no rematches and fair colours", () => {
  const rng = createRng(4), field = Array.from({ length: 200 }, (_, i) => ({ id: i, elo: 2400 + i }));
  const table = playSwiss(field, 11, (w, b) => simulateGame(w.elo, b.elo, rng), rng);
  expect(table.reduce((s, p) => s + p.score, 0)).toBe(1100);
  for (const p of table) { expect(new Set(p.met).size).toBe(11); expect(Math.abs(p.colour)).toBeLessThanOrEqual(3); }
});
it("gives an odd field one bye a round, never twice to the same player", () => {
  const rng = createRng(9), table = playSwiss(Array.from({ length: 51 }, (_, i) => ({ id: i, elo: 1500 + i })), 7, (w, b) => simulateGame(w.elo, b.elo, rng), rng);
  expect(table.filter((p) => p.bye)).toHaveLength(7);
});
it("always pairs a small Swiss of up to half as many rounds as players, without a rematch", () => {
  for (const n of [8, 9, 10, 12]) for (let seed = 0; seed < 200; seed++) {
    const rng = createRng(seed), table = playSwiss(Array.from({ length: n }, (_, i) => ({ id: i, elo: 1500 + i })), n >> 1, (w, b) => simulateGame(w.elo, b.elo, rng), rng);
    for (const p of table) expect(new Set(p.met).size).toBe(p.met.length);
  }
});
