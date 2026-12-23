import { Chess } from "chess.js";
import { beforeAll, describe, expect, it } from "vitest";
import { bookChoice, familiar, repertoireOf, theory } from "../bots/repertoire";
import { loadBookFile } from "../cli/loadBook";
import { createPool } from "../players/pool";
import { bookMoves, bookSize, openingName } from "./openings";
import { createRng } from "./rng";

beforeAll(loadBookFile);
const after = (moves: string) => { const c = new Chess(); moves.split(" ").filter(Boolean).forEach((m) => c.move(m)); return c; };

describe("opening book", () => {
  it("is built from many real games and names thousands of openings", () => {
    const s = bookSize();
    expect(s.games).toBeGreaterThan(100_000);
    expect(s.names).toBeGreaterThan(3500);
  });
  it("names openings, including through a transposition", () => {
    expect(openingName("e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6".split(" "))).toMatch(/Sicilian Defense: Najdorf/);
    expect(openingName("e4 e5 Nf3 Nc6 Bb5".split(" "))).toBe("Ruy Lopez");
    expect(openingName("c4 Nf6 d4 g6 Nc3 d5".split(" "))).toMatch(/Grünfeld/);
  });
  it("counts what each level really plays: 1.e4 is commonest, and everything is legal", () => {
    const first = bookMoves(new Chess().fen()).map((m) => ({ san: m.san, n: m.counts!.reduce((a, b) => a + b, 0) })).sort((a, b) => b.n - a.n);
    expect(first[0]!.san).toBe("e4");
    expect(first[1]!.san).toBe("d4");
    const rng = createRng(5);
    for (let g = 0; g < 60; g++) { const c = new Chess(); for (let m = bookMoves(c.fen()); m.length && c.history().length < 40; m = bookMoves(c.fen())) c.move(m[Math.floor(rng() * m.length)]!.san); }
  });
});
describe("repertoires", () => {
  const pool = createPool();
  it("know 5 moves at the bottom, 10 at a good club level and 20 at the top", () => {
    expect(theory(800)).toBe(10);
    expect(theory(1850)).toBeGreaterThanOrEqual(19);
    expect(theory(2500)).toBe(40);
    expect(familiar(2500)).toBe(1);
  });
  it("give a beginner a couple of openings and a grandmaster several", () => {
    const weak = pool.filter((p) => p.ratings.classical < 1100).slice(0, 25), strong = pool.filter((p) => p.title === "GM").slice(0, 25);
    const size = (ps: typeof pool) => ps.reduce((s, p) => { const r = repertoireOf(p, p.ratings.classical); return s + r.white.length + r.e4.length + r.d4.length; }, 0) / ps.length;
    expect(size(weak)).toBeGreaterThan(2);
    expect(size(strong)).toBeGreaterThan(size(weak));
  });
  it("are kept from game to game by weaker players", () => {
    const p = pool.find((x) => x.ratings.classical > 900 && x.ratings.classical < 1100)!, rng = createRng(1);
    const replies = Array.from({ length: 20 }, () => bookChoice(after("e4"), p, 1000, "rapid", rng));
    expect(new Set(replies).size).toBeLessThanOrEqual(2);
  });
  it("match real life across the league: 1.e4 and the Sicilian at their true frequency", () => {
    const rng = createRng(2), masters = pool.filter((p) => p.ratings.classical >= 2400);
    const share = (start: string, san: string) => masters.filter((p) => bookChoice(after(start), p, p.ratings.classical, "classical", rng) === san).length / masters.length;
    const real = (start: string, san: string) => { const m = bookMoves(after(start).fen()); return m.find((x) => x.san === san)!.counts![3]! / m.reduce((s, x) => s + (x.counts?.[3] ?? 0), 0); };
    for (const [start, san] of [["", "e4"], ["", "d4"], ["e4", "c5"], ["e4", "e5"], ["d4", "Nf6"]] as const) expect(Math.abs(share(start, san) - real(start, san)), `${start} ${san}`).toBeLessThan(0.13);
  });
});
