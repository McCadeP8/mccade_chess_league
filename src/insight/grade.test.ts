import { Chess } from "chess.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Engine } from "../bots/engine";
import { buildReview } from "../career/review";
import { momentsOf } from "../career/moments";
import { loadBookFile } from "../cli/loadBook";
import { nodeEngine } from "../cli/nodeEngine";
import { accuracy, gradeGame } from "./grade";
import { scanGame, type Scan } from "./scan";

let engine: Engine;
beforeAll(async () => { loadBookFile(); engine = nodeEngine(); await engine.start(); });
afterAll(() => engine.close());
const play = (text: string) => { const c = new Chess(); text.split(" ").forEach((m) => c.move(m)); return c.history({ verbose: true }); };

describe("grades", () => {
  it("cover both sides of a real game, from book to mate", async () => {
    const moves = play("e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#"), parts: number[] = [];
    const scan = (await scanGame(engine, moves.map((m) => m.san), { onPart: (s) => parts.push(s.length) }))!, g = gradeGame(moves, scan);
    expect(scan).toHaveLength(moves.length + 1);
    expect(parts[0]).toBe(4);
    expect(g).toHaveLength(moves.length);
    expect(g[0]!.grade).toBe("book");
    expect(["mistake", "blunder", "miss"]).toContain(g[8]!.grade); // 5.Nxf7 walks into it
    expect(["best", "great"]).toContain(g.at(-1)!.grade);
    expect(g.at(-1)!.after).toBeGreaterThan(95);
    expect(accuracy(g, "b")!).toBeGreaterThan(accuracy(g, "w")!);
    expect(g[8]!.best).not.toBe("Nxf7");
  }, 30_000);
  // A quiet position with made-up scores, out of book.
  const moves = play("a3 h6 h3 a6 a4"), scan = (...cps: number[]): Scan => cps.map((cp, i) => ({ cp, second: cp - 10, line: [i === 4 ? "a4" : "zz"] }));
  it("follow what a move costs", () => {
    const grade = (after: number) => gradeGame(moves.slice(0, 3), scan(0, 0, 0, after))[2]!.grade;
    expect([-1, 10, 40, 80, 170, 400].map(grade)).toEqual(["best", "excellent", "good", "inaccuracy", "mistake", "blunder"]);
  });
  it("call it a miss when a gift is handed back", () => {
    expect(gradeGame(moves.slice(0, 3), scan(0, 0, 400, 0))[2]!.grade).toBe("miss");
    expect(gradeGame(moves.slice(0, 3), scan(0, 0, 400, 300))[2]!.grade).toBe("blunder");
  });
  it("only cover what has been scanned", () => { expect(gradeGame(moves, scan(0, 0, 0))).toHaveLength(2); expect(gradeGame(moves, [])).toEqual([]); });
});
it("one move that is several things is one moment", () => {
  const m = { ply: 4, fen: new Chess().fen(), played: "Nxe5", best: "Nxd4", also: [], bestCp: 40, playedCp: -500, bestLine: ["Nxd4"], playedLine: ["Nxe5", "Qg5"], book: false, thinkMs: 1000, lastUsefulMs: null, signals: [{ kind: "danger" as const, dueMs: 2000 }], traps: [{ san: "Nxe5", loss: 540, line: ["Nxe5", "Qg5"] }] };
  const calm = { ...m, ply: 6, played: "O-O", best: "O-O", bestCp: 0, playedCp: 0, signals: [], traps: [{ san: "Qxb7", loss: 300, line: ["Qxb7", "Rb8"] }] };
  const all = momentsOf(buildReview({ moves: [m, calm], budgetMs: 60_000 }), ["", "", "", "", "Nxe5", "", "O-O"]);
  // Missed signals that cost nothing are left out.
  const free = momentsOf(buildReview({ moves: [{ ...m, playedCp: 38, playedLine: ["Nxe5"], traps: [], signals: [{ kind: "tactic", dueMs: 10 }] }], budgetMs: 60_000 }), ["", "", "", "", "Nxe5"], () => 0.2);
  expect(free).toEqual([]);
  expect(all.map((x) => [x.ply, x.kinds, x.good])).toEqual([[4, ["turning", "trap", "missed"], false], [6, ["dodged"], true]]);
});
