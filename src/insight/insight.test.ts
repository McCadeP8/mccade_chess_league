import { Chess } from "chess.js";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SKILLS, type Skills } from "../career/types";
import type { MoveFacts, PositionAnalysis } from "./analyse";
import { budgetOf, effectiveMs, followsUp, helpedBy, insightAt, jumpSizes, lastUsefulAt, reachOf, schedule, shortest, type Schedule } from "./insight";
import { boardOf, exchange, hangs, indexOf, swing } from "./see";
import { addSolo, NO_SOLO, ratingFor, soloLoss, soloStrength } from "./solo";

/** Recorded by src/insight/fixtures/record.ts, so no engine is needed here. */
const P = JSON.parse(readFileSync("src/insight/fixtures/analyses.json", "utf8")) as Record<string, PositionAnalysis>;
const skillsAt = (n: number, more: Partial<Skills> = {}) => ({ ...(Object.fromEntries(SKILLS.map((s) => [s, n])) as Skills), ...more });
const plan = (name: string, skill: number, seed = 1, more: Partial<Skills> = {}) => schedule(P[name]!, { skills: skillsAt(skill, more), seed, budgetMinutes: 110 });
const move = (name: string, san: string) => P[name]!.moves.find((m) => m.san === san)!;
const at = (s: Schedule, san: string) => s.crossings.find((c) => c.san === san)?.at ?? Infinity;
const kinds = (s: Schedule) => s.signals.map((x) => x.kind);
const HOUR = 3_600_000, LEVELS = [1, 20, 60, 99], SEEDS = [1, 2, 3, 4, 5];
const every = (check: (s: Schedule, a: PositionAnalysis, skill: number) => void) => { for (const name in P) for (const skill of LEVELS) for (const seed of SEEDS) check(plan(name, skill, seed), P[name]!, skill); };

describe("crossing out", () => {
  it("never touches the best move, and at 99 leaves it alone at the end", () => {
    every((s, a) => expect(s.crossings.some((c) => c.uci === a.best)).toBe(false));
    for (const name in P) for (const seed of SEEDS) expect(insightAt(plan(name, 99, seed), 99 * HOUR).left).toEqual([P[name]!.best]);
  });
  it("never brings a move back or loses a signal with more time", () => {
    every((s) => {
      let before = insightAt(s, 0);
      expect(before.left).toHaveLength(s.moves.length);
      for (let t = 1000; t < 3 * HOUR; t *= 1.4) {
        const now = insightAt(s, t);
        expect(now.left.every((m) => before.left.includes(m))).toBe(true);
        expect(before.signals.every((x) => now.signals.includes(x))).toBe(true);
        before = now;
      }
    });
  });
  it("keeps 5 moves at skill 20, 3 at 60 and 1 at 99, unless more than that are locked", () => {
    expect([20, 60, 99].map(shortest)).toEqual([5, 3, 1]);
    every((s, a, skill) => expect(insightAt(s, 99 * HOUR).left.length).toBeGreaterThanOrEqual(Math.min(shortest(skill), a.moves.filter((m) => !m.obvious).length)));
    expect(insightAt(plan("start", 20), 99 * HOUR).left).toHaveLength(5);
  });
  it("locks obvious blunders after three real seconds at any speed, and nothing else", () => {
    const blitz = schedule(P.sacrifice!, { skills: skillsAt(20), seed: 1, budgetMinutes: 4 });
    expect(blitz.crossings.find((c) => c.san === "Be6")).toMatchObject({ at: 3000, locked: true, real: true });
    expect(insightAt(blitz, 1500, 2999).locked.size).toBe(0);
    expect(insightAt(blitz, 1500, 3000).locked.has("c4e6")).toBe(true);
    every((s, a) => s.crossings.forEach((c) => expect(c.locked).toBe(a.moves.find((m) => m.uci === c.uci)!.obvious)));
  });
  it("sees a hanging queen at once, but the queen in Légal's Mate stays tempting", () => {
    expect(move("scholar", "Qg5").obvious && move("scholar", "Qh4").obvious).toBe(true);
    const trap = move("legal", "Bxd1");
    expect(trap.obvious).toBe(false);
    expect(trap.loss).toBeGreaterThan(1000);
    for (const seed of SEEDS) { const s = plan("legal", 60, seed); expect(at(s, "Bxd1")).toBeGreaterThan(60_000); expect(at(s, "Bf3")).toBe(3000); }
  });
  it("does not call ignoring a threat obvious", () => {
    // The bishop on a4 is attacked: leaving it there loses a piece, but locking those moves would give that away.
    for (const san of ["O-O", "h3", "d3", "Nc3"]) { expect(move("attacked", san).loss).toBeGreaterThan(150); expect(move("attacked", san).obvious).toBe(false); }
    expect(move("attacked", "Nxe5").obvious).toBe(true);
    // The same when mate in one is threatened.
    for (const san of ["a6", "Rb8", "Nf6", "Nge7"]) expect(move("scholar", san).obvious).toBe(false);
  });
  it("does not let a sound sacrifice stand out early", () => {
    expect(P.mate!.best).toBe("d2h6");
    const queens = P.mate!.moves.filter((m) => m.obvious && m.san.startsWith("Q")).map((m) => m.san);
    expect(queens.length).toBeGreaterThan(3);
    for (const seed of SEEDS) for (const skill of [20, 60, 99]) for (const san of queens) expect(at(plan("mate", skill, seed), san)).toBeGreaterThan(20_000);
  });
  it("leaves traps beyond your reach on the list for ever, and shows them to better players", () => {
    const tempting: MoveFacts = { ...move("quiet", "Nh4"), trick: 12 };
    const a = { ...P.quiet!, moves: P.quiet!.moves.map((m) => (m.san === "Nh4" ? tempting : m)) }, end = (skill: number) => insightAt(schedule(a, { skills: skillsAt(skill), seed: 1, budgetMinutes: 110 }), 99 * HOUR).left;
    expect(reachOf(20)).toBeLessThan(12);
    expect(end(20)).toContain("f3h4");
    expect(end(99)).toEqual([a.best]);
  });
  it("goes faster with skill, slower when slowed, and in step with the budget", () => {
    for (const seed of SEEDS) expect(at(plan("quiet", 99, seed), "g4")).toBeLessThan(at(plan("quiet", 20, seed), "g4"));
    const s = (budgetMinutes: number, slow = 1) => at(schedule(P.quiet!, { skills: skillsAt(60), seed: 3, budgetMinutes, slow }), "g4");
    expect(s(110) / s(22)).toBeCloseTo(5);
    expect(s(110, 1.5) / s(110)).toBeCloseTo(1.5);
  });
  it("uses Calculation for bad moves, Positional for lesser ones and Endgame instead when it is higher", () => {
    const [plain, calc, pos] = [plan("quiet", 20), plan("quiet", 20, 1, { Calculation: 90 }), plan("quiet", 20, 1, { Positional: 90 })];
    expect(at(calc, "g4")).toBeLessThan(at(plain, "g4")); expect(at(pos, "g4")).toBe(at(plain, "g4"));
    expect(at(pos, "g3")).toBeLessThan(at(plain, "g3")); expect(at(calc, "g3")).toBe(at(plain, "g3"));
    expect(plan("quiet", 20, 1, { Endgame: 99 })).toEqual(plain);
    expect(plan("tactic", 20, 1, { Endgame: 99 }).signals.every((x) => x.skill === "Endgame")).toBe(true);
  });
  it("lists the moves left in alphabetical order with crossed-out ones below", () => {
    const { list } = insightAt(plan("quiet", 60), 10 * 60_000), left = list.filter((m) => !m.crossed).map((m) => m.san);
    expect(left).toEqual([...left].sort());
    expect(list.findIndex((m) => m.crossed)).toBe(left.length);
    expect(list).toHaveLength(P.quiet!.moves.length);
  });
  it("shows the same things for the same position, time and seed, even after saving", () => {
    expect(JSON.parse(JSON.stringify(plan("fork", 60, 7)))).toEqual(plan("fork", 60, 7));
    expect(plan("fork", 60, 7)).not.toEqual(plan("fork", 60, 8));
  });
});

describe("moves that turn green", () => {
  const green = (name: string, san: string, skill = 99, seed = 1) => { const s = plan(name, skill, seed), l = s.likings.find((x) => x.uci === move(name, san).uci); return l?.at ?? Infinity; };
  it("are the best three at most, never a bad one, and always include the best at 99", () => {
    every((s, a, skill) => {
      expect(s.likings.length).toBeLessThanOrEqual(3);
      for (const l of s.likings) expect(a.moves.find((m) => m.uci === l.uci)!.loss).toBeLessThanOrEqual(60);
      if (skill === 99) expect(s.likings.some((l) => l.uci === a.best)).toBe(true);
    });
    expect(plan("start", 60).likings).toHaveLength(3);
  });
  it("come slowly, get greener with time and stop when a move is crossed out", () => {
    every((s) => {
      for (const l of s.likings) {
        const shade = (t: number) => insightAt(s, t).list.find((m) => m.uci === l.uci)!;
        expect(shade(l.from).liked).toBe(0);
        const half = shade((l.from + l.at) / 2), full = shade(l.at);
        expect(half.crossed ? half.liked : +half.liked.toFixed(3)).toBe(half.crossed ? 0 : 0.5);
        expect(full.liked).toBe(full.crossed ? 0 : 1);
      }
    });
  });
  it("take longer in sharp lines than for safe, simple moves, unless a signal gives the combination away", () => {
    const unsigned = (name: string, san: string, skill: number, seed: number) => schedule({ ...P[name]!, tactic: null, mate: null }, { skills: skillsAt(skill), seed, budgetMinutes: 110 }).likings.find((l) => l.uci === move(name, san).uci)?.at ?? Infinity;
    for (const seed of SEEDS) for (const skill of [60, 99]) {
      // Saving an attacked bishop is easy to trust; giving up the queen to win takes proof.
      expect(green("attacked", "Bb3", skill, seed) * 2).toBeLessThan(unsigned("sacrifice", "Nxe5", skill, seed));
      expect(green("start", "e4", skill, seed) * 2).toBeLessThan(unsigned("mate", "Qh6+", skill, seed));
    }
    const two = { ...P.start!, moves: P.start!.moves.map((m) => (m.san === "d4" ? { ...m, sharp: 6 } : m)) };
    for (const seed of SEEDS) { const l = schedule(two, { skills: skillsAt(99), seed, budgetMinutes: 110 }).likings; expect(l.at(-1)!.uci).toBe("d2d4"); }
  });
  it("leave out lines too deep for you, and come sooner with skill", () => {
    expect(move("fork", "f6").likedFrom).toBeGreaterThan(reachOf(20));
    expect(green("fork", "f6", 20)).toBe(Infinity);
    expect(green("fork", "f6", 99)).toBeLessThan(Infinity);
    expect(green("start", "e4", 99)).toBeLessThan(green("start", "e4", 20));
  });
  it("count as help, so they do not flatter your solo strength", () => {
    const s = { ...plan("start", 60), crossings: [], signals: [] }, first = Math.min(...s.likings.map((l) => l.from));
    expect(helpedBy(s, first)).toBe(false); expect(helpedBy(s, first + 1)).toBe(true);
  });
  it("say nothing for games saved before there were any", () => {
    const old = { ...P.start!, moves: P.start!.moves.map(({ sharp: _, likedFrom: __, ...m }) => m) };
    expect(schedule(old, { skills: skillsAt(99), seed: 1, budgetMinutes: 110 }).likings).toEqual([]);
  });
});

describe("signals", () => {
  it("announce a mate for either side, a tactic, danger and an only move", () => {
    for (const seed of SEEDS) {
      expect(plan("mate", 60, seed).signals.find((x) => x.kind === "mate")).toMatchObject({ mateIn: 2, side: "you", skill: "Calculation" });
      expect(plan("mated", 20, seed).signals.find((x) => x.kind === "mate")).toMatchObject({ mateIn: 1, side: "them" });
      expect(plan("tactic", 60, seed).signals.find((x) => x.kind === "tactic")).toMatchObject({ squares: ["d5"], skill: "Tactics" });
      expect(plan("attacked", 60, seed).signals.find((x) => x.kind === "danger")).toMatchObject({ squares: ["a4"] });
      expect(plan("attacked", 60, seed).signals.find((x) => x.kind === "onlyMove")).toMatchObject({ squares: [], skill: "Composure" });
    }
  });
  it("say nothing in quiet positions, or about a plain recapture", () => {
    for (const name of ["start", "quiet", "endgame"]) expect(kinds(plan(name, 99))).toEqual([]);
    expect(kinds(plan("recapture", 99))).not.toContain("tactic");
    expect(kinds(plan("recapture", 99))).not.toContain("onlyMove");
  });
  it("do not appear beyond your reach", () => {
    const far = { ...P.mate!, mate: { moves: 5, side: "you" as const, depth: 9 } }, seen = (skill: number) => kinds(schedule(far, { skills: skillsAt(skill), seed: 1, budgetMinutes: 110 }));
    expect(seen(20)).not.toContain("mate");
    expect(seen(60)).toContain("mate");
  });
});

describe("the clock", () => {
  it("has four friendly buttons that fit the time control", () => {
    expect(budgetOf(90, 30)).toBe(110);
    expect(jumpSizes(110)).toEqual([30, 120, 300, 900].map((s) => s * 1000));
    expect(jumpSizes(budgetOf(15, 10))).toEqual([5, 25, 60, 180].map((s) => s * 1000));
    const blitz = jumpSizes(budgetOf(3, 2));
    expect(new Set(blitz).size).toBe(4);
  });
  it("gives a jump everything that time would have shown, and remembers when you could have stopped", () => {
    const s = plan("tactic", 60), jump = 15 * 60_000, useful = lastUsefulAt(s, jump);
    expect(insightAt(s, jump)).toEqual(insightAt(s, jump - 1 + 1));
    expect(useful).toBeGreaterThan(0); expect(useful).toBeLessThanOrEqual(jump);
    expect(insightAt(s, useful)).toEqual(insightAt(s, jump));
    expect(insightAt(s, useful - 1)).not.toEqual(insightAt(s, jump));
  });
  it("counts for half in time trouble without Time management, from the moment it starts", () => {
    const t = { clockMs: 700_000, startMs: 6_000_000, timeManagement: 0 };
    expect(effectiveMs({ ...t, spentMs: 100_000 })).toBe(100_000);
    expect(effectiveMs({ ...t, spentMs: 300_000 })).toBe(200_000);
    expect(effectiveMs({ ...t, spentMs: 300_000, timeManagement: 99 })).toBe(300_000);
    expect(effectiveMs({ ...t, spentMs: 90_000, energy: 0 })).toBe(60_000);
  });
});

describe("the analysis", () => {
  it("keeps the best line, and the line that follows any move losing 30 or more", () => {
    for (const a of Object.values(P)) {
      expect(a.moves.find((m) => m.san === a.bestLine[0])!.uci).toBe(a.best);
      const c = new Chess(a.fen); a.bestLine.forEach((m) => c.move(m));
      for (const m of a.moves.filter((x) => x.loss >= 30)) { const d = new Chess(a.fen); d.move(m.san); expect(m.punish.length > 0 || d.isGameOver(), `${a.fen} ${m.san}`).toBe(true); m.punish.forEach((x) => d.move(x)); }
    }
  });
});

describe("counting captures", () => {
  it("counts every exchange on a square and what the move took", () => {
    const fen = "4k3/2p5/3p4/4n3/8/5N2/8/4K3 w - - 0 1";
    expect(hangs(boardOf(fen), "f3e5")).toBe(0);
    expect(hangs(boardOf(fen), "f3d4")).toBe(0);
    expect(exchange(boardOf("4k3/8/8/3p4/4N3/3P4/8/4K3 b - - 0 1"), indexOf("e4"), "b")).toBe(2);
  });
  it("knows a pinned piece cannot take", () => {
    expect(exchange(boardOf("4k3/4r3/8/8/1Q6/8/4R3/4K3 b - - 0 1"), indexOf("b4"), "b")).toBe(0);
    expect(exchange(boardOf("4k3/4n3/8/3Q4/8/8/8/4RK2 b - - 0 1"), indexOf("d5"), "b")).toBe(0);
    expect(exchange(boardOf("4k3/4n3/8/3Q4/8/8/8/5K2 b - - 0 1"), indexOf("d5"), "b")).toBe(9);
  });
  it("finds what a line wins once the captures finish", () => {
    const start = new Chess("r3k3/ppp5/8/3N4/8/8/5PPP/6K1 w - - 0 1");
    expect(swing(boardOf(start.fen()), ["d5c7", "e8d7", "c7a8"], "w")).toMatchObject({ gain: 6, ply: 3, takes: ["a8"] });
    expect(swing(boardOf(start.fen()), ["d5c7", "e8d7", "g1f1"], "w")).toBeNull();
  });
});

describe("solo strength", () => {
  it("counts only moves played before any help, and rises as losses fall", () => {
    const s = plan("quiet", 60), first = Math.min(...s.crossings.filter((c) => !c.locked).map((c) => c.at));
    expect(helpedBy(s, first - 1)).toBe(false);
    expect(soloLoss(P.quiet!, s, "g2g3", first - 1, false)).toBe(move("quiet", "g3").loss);
    expect(soloLoss(P.quiet!, s, "g2g3", first, false)).toBeNull();
    expect(soloLoss(P.quiet!, s, "g2g3", 0, true)).toBeNull();
    const many = (loss: number) => soloStrength(Array.from({ length: 40 }).reduce<typeof NO_SOLO>((x) => addSolo(x, loss), NO_SOLO))!;
    expect(soloStrength(NO_SOLO)).toBeNull();
    expect(many(15)).toBeGreaterThan(many(60));
    expect(ratingFor(1000)).toBeLessThanOrEqual(800);
  });
});

describe("combinations", () => {
  const best = (a: PositionAnalysis) => a.moves.find((m) => m.uci === a.best)!;
  it("turn green soon after the signal that announces them", () => {
    for (const name of ["tactic", "fork", "mate"]) for (const seed of SEEDS) {
      const s = plan(name, 60, seed), a = P[name]!, sign = s.signals.find((x) => x.kind === "tactic" || (x.kind === "mate" && x.side === "you"));
      if (sign) expect(s.likings.find((l) => l.uci === a.best)!.at).toBeLessThanOrEqual(sign.at * 1.3 + 1);
    }
  });
  it("show their later moves within a second, at any skill", () => {
    for (const skill of [20, 99]) {
      const s = schedule({ ...P.tactic!, followUp: true }, { skills: skillsAt(skill), seed: 1, budgetMinutes: 110 });
      expect(insightAt(s, 1000).list.find((m) => m.uci === P.tactic!.best)!.liked).toBe(1);
    }
  });
  it("are only followed up by someone who started them", () => {
    const now = P.tactic!, first = best(now), bad = now.moves.find((m) => m.loss >= 150)!;
    expect(now.tactic).not.toBeNull();
    expect(followsUp(now, first.san, "any", now)).toBe(true);
    expect(followsUp(now, bad.san, "any", now)).toBe(false);
    expect(followsUp(P.quiet, best(P.quiet!).san, "any", now)).toBe(false);
    const forcing = { ...P.quiet!, moves: P.quiet!.moves.map((m) => (m.uci === P.quiet!.best ? { ...m, san: "Qxe4+" } : m)) };
    expect(followsUp(forcing, "Qxe4+", "any", P.mate!)).toBe(true);
    expect(followsUp(P.quiet, best(P.quiet!).san, "any", P.mate!)).toBe(false);
    expect(followsUp(undefined, first.san, "any", now)).toBe(false);
    const mate = (moves: number) => ({ ...P.mate!, mate: { side: "you" as const, moves, depth: 3 } });
    expect(followsUp(mate(2), "x", "y", mate(1))).toBe(true);
    expect(followsUp(mate(2), "x", "y", mate(2))).toBe(false);
  });
});
