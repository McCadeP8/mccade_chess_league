import { expect, it } from "vitest";
import { Chess } from "chess.js";
import { createRng, type Rng } from "../chess/rng";
import { gainMs, nextPeriod, timeControl } from "../game/timeControls";
import { acceptsDraw, scoresAt, thinkTime, wantsToResign, type Situation } from "./bot";

it("forgets a move's early score once deeper search drops it from the list", () => {
  const byDepth = [undefined, new Map([["a", 90], ["b", 10]]), new Map([["b", 12], ["c", 8]]), new Map([["b", 15]])];
  const scores = scoresAt({ byDepth, depth: 3 }, 16, 2);
  expect([...scores]).toEqual([["b", 12], ["c", 8]]);
});
it("resigns only when strong and lost for a while", () => {
  expect(wantsToResign(2500, [-700, -720, -800], 60_000)).toBe(true);
  expect(wantsToResign(2500, [0, -720, -800], 60_000)).toBe(false);
  expect(wantsToResign(1000, [-2000, -2000, -2000], 60_000)).toBe(false);
});
it("turns down draws when better", () => {
  expect(acceptsDraw(2000, 2000, [200], 60, "Solid")).toBe(false);
  expect(acceptsDraw(2000, 2000, [0], 60, "Solid")).toBe(true);
});

/** A game at some move, as far as the clock is concerned. */
const atPly = (ply: number) => new Chess(`4k3/8/8/8/8/8/8/4K2R ${ply % 2 ? "b" : "w"} - - 0 ${Math.floor(ply / 2) + 1}`);
const who = (tempo: number) => ({ id: 1, style: "Solid" as const, tempo });
/** The formula from before there were periods. */
function oldThinkTime(ply: number, clockMs: number, incrementMs: number, tempo: number, difficulty: number, rng: Rng) {
  const normal = Math.sqrt(-2 * Math.log(Math.max(1e-9, rng()))) * Math.cos(2 * Math.PI * rng());
  const share = clockMs / Math.max(16, 42 - ply / 2) + incrementMs * 0.7, opening = ply < 10 ? 0.35 : ply < 20 ? 0.8 : 1.15;
  return Math.max(250, Math.min(share * opening * tempo * difficulty * Math.exp(normal * 0.45), clockMs * 0.18, clockMs - 150));
}
it("thinks exactly as long as it always did in games of one period", () => {
  const draw = createRng(5), a = createRng(9), b = createRng(9);
  for (let i = 0; i < 2000; i++) {
    const ply = Math.floor(draw() * 200), clockMs = draw() ** 3 * 5_400_000, incrementMs = [0, 2000, 10_000, 30_000][i % 4]!, tempo = 0.55 + draw(), difficulty = 0.15 + draw() * 1.2;
    expect(thinkTime({ chess: atPly(ply), player: who(tempo), elo: 2000, speed: "classical", clockMs, incrementMs, nextPeriod: undefined }, difficulty, a)).toBe(oldThinkTime(ply, clockMs, incrementMs, tempo, difficulty, b));
  }
  expect(a()).toBe(b());
});
it("reaches move 40 with no increment, whatever its habits, without rushing", () => {
  const { periods } = timeControl("wc"), rng = createRng(3);
  for (const tempo of [0.55, 1, 1.6]) for (const difficulty of [0.35, 1, 1.3]) {
    let clockMs = 120 * 60_000;
    for (let n = 0; n < 40; n++) {
      const s: Situation = { chess: atPly(n * 2), player: who(tempo), elo: 2700, speed: "classical", clockMs, incrementMs: 0, nextPeriod: nextPeriod(periods, n) };
      const t = thinkTime(s, difficulty, rng);
      expect(t).toBeLessThan(clockMs);
      clockMs -= t;
      if (n === 39) expect(clockMs).toBeGreaterThan(10_000);
      clockMs += gainMs(periods, n + 1);
    }
    if (tempo === 1 && difficulty === 1) expect(clockMs).toBeLessThan(70 * 60_000);
  }
  // Even with almost nothing left, it moves in time.
  for (const clockMs of [100, 300, 2000]) expect(thinkTime({ chess: atPly(76), player: who(1.6), elo: 2700, speed: "classical", clockMs, incrementMs: 0, nextPeriod: nextPeriod(periods, 38) }, 1.3, rng)).toBeLessThan(clockMs);
});
