import { Chess } from "chess.js";
import { beforeAll, describe, expect, it } from "vitest";
import { theory } from "../bots/repertoire";
import { loadBookFile } from "../cli/loadBook";
import type { PositionAnalysis } from "./analyse";
import { arrowsAt as allArrows, EMPTY_BAG, learningPace, learnLine, playedInOpening, playedLine, type Bag } from "./bag";

beforeAll(loadBookFile);
/** Only the moves in the bag, without the new one. */
const arrowsAt = (...a: Parameters<typeof allArrows>) => allArrows(...a).filter((x) => x.tone !== "new");
const after = (moves: string) => { const c = new Chess(); moves.split(" ").filter(Boolean).forEach((m) => c.move(m)); return c; };
/** An analysis with these losses, and 20 for everything else. */
const judged = (chess: Chess, best: string, losses: Record<string, number>): PositionAnalysis => {
  const moves = chess.moves({ verbose: true }).map((m) => ({ san: m.san, uci: m.lan, cp: 0, loss: m.san === best ? 0 : (losses[m.san] ?? 20), lossAt: [], punish: [], looks: null, obvious: false, trick: null }));
  return { fen: chess.fen(), depth: 12, best: moves.find((m) => m.san === best)!.uci, bestLine: [best], endgame: false, moves, danger: null, mate: null, onlyMove: null, tactic: null };
};
const LINE = "e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Nb8 d4 Nbd7 Nbd2 Bb7 Bc2 Re8 Nf1 Bf8".split(" ");

describe("the opening bag", () => {
  it("shows a book move as an arrow the next time, by transposition too", () => {
    const c = after("e4 c5"), { bag, note } = playedInOpening(EMPTY_BAG, c, "Nf3", null, { elo: 1500 });
    expect(note.kind).toBe("saved");
    expect(arrowsAt(EMPTY_BAG, c, 1500)).toEqual([]);
    expect(arrowsAt(bag, after("e4 c5"), 1500)).toEqual([{ from: "g1", to: "f3", main: true }]);
    const other = playedInOpening(EMPTY_BAG, after("d4 Nf6 c4 e6"), "Nc3", null, { elo: 1500 }).bag;
    expect(arrowsAt(other, after("c4 Nf6 d4 e6"), 1500)).toHaveLength(1);
  });
  it("adds another good book move as a thinner arrow, not a mistake", () => {
    const c = after("e4 c5"), one = playedInOpening(EMPTY_BAG, c, "Nf3", null, { elo: 1500 }).bag, two = playedInOpening(one, c, "Nc3", judged(c, "Nf3", {}), { elo: 1500 });
    expect(two.note.kind).toBe("second");
    expect(arrowsAt(two.bag, c, 1500)).toEqual([{ from: "g1", to: "f3", main: true }, { from: "b1", to: "c3", main: false }]);
    expect(playedInOpening(two.bag, c, "Nc3", null, { elo: 1500 }).note.kind).toBe("known");
  });
  it("keeps every book move of a game and shows them all, whatever the rating", () => {
    const bag = playedLine(playedLine(EMPTY_BAG, LINE, "w"), ["d4", "d5", "c4"], "w"), d = new Chess();
    LINE.forEach((m, i) => { if (i % 2 === 0) expect(arrowsAt(bag, d, 800).length).toBeGreaterThan(0); d.move(m); });
    expect(arrowsAt(bag, new Chess(), 800).map((a) => a.to)).toEqual(["e4", "d4"]);
    expect(playedLine(bag, LINE, "w")).toBe(bag);
  });
  it("offers one book move more: another choice where you know some, and one step past the end of a line", () => {
    const fresh = (bag: Bag, moves: string) => allArrows(bag, after(moves), 1200).filter((a) => a.tone === "new"), bag = playedLine(EMPTY_BAG, ["e4", "e5", "Nf3"], "w");
    expect(fresh(EMPTY_BAG, "")).toHaveLength(1);
    expect(fresh(bag, "")).toHaveLength(1); expect(fresh(bag, "")[0]!.to).not.toBe("e4");
    expect(allArrows(bag, after("e4 e5"), 1200)).toHaveLength(2);
    expect(allArrows(bag, after("e4 c5"), 1200)).toMatchObject([{ tone: "new" }]); // a reply not met before
    expect(allArrows(bag, after("e4 e5 Nf3 Nc6"), 1200)).toMatchObject([{ tone: "new" }]);
    expect(allArrows(bag, after("e4 e5 Nf3 Nc6 Bb5 a6"), 1200)).toEqual([]); // Bb5 was the new one
    expect(allArrows(bag, after("d4 d5"), 1200)).toEqual([]);
  });
  it("puts the right arrow there after a mistake, whatever the rating", () => {
    const c = after("e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1"), wrong = "Rg8", a = judged(c, "b5", { [wrong]: 120 });
    const { bag, note } = playedInOpening(EMPTY_BAG, c, wrong, a, { elo: 800, learn: false });
    expect(note).toEqual({ kind: "mistake", correct: "b5" });
    expect(arrowsAt(bag, c, 800)).toEqual([{ from: "b7", to: "b5", main: true }]);
  });
  it("corrects with the commonest book move that is sound, or the engine's when there is no book", () => {
    const c = after("e4 c5");
    expect(playedInOpening(EMPTY_BAG, c, "Ke2", judged(c, "Nc3", { Ke2: 200, Nf3: 80 }), { elo: 1500 }).note.correct).not.toBe("Nf3");
    const far = after("a4 h5 h4 a5 Ra3 Rh6 Rg3");
    expect(playedInOpening(EMPTY_BAG, far, "Rb6", judged(far, "d5", { Rb6: 60 }), { elo: 1500 }).note).toEqual({ kind: "mistake", correct: "d5" });
  });
  it("is not bothered by small slips, or moves it cannot judge", () => {
    const c = after("a4 h5 h4 a5 Ra3 Rh6 Rg3");
    expect(playedInOpening(EMPTY_BAG, c, "Rb6", judged(c, "d5", { Rb6: 49 }), { elo: 1500 }).note.kind).toBe("none");
    expect(playedInOpening(EMPTY_BAG, c, "Rb6", null, { elo: 1500 }).note.kind).toBe("none");
  });
  it("fills by 2 to 8 half-moves a game in a career, up to the rating's limit", () => {
    expect([0, 20, 99].map(learningPace)).toEqual([2, 3, 8]);
    const o = { elo: 1600, speed: "rapid" as const, openings: 99 }, first = learnLine(EMPTY_BAG, LINE, "w", o);
    expect(first.added).toBe(8);
    expect(Object.keys(first.bag.moves)).toHaveLength(4);
    let bag = first.bag;
    for (let i = 0; i < 6; i++) bag = learnLine(bag, LINE, "w", o).bag;
    const full = learnLine(bag, LINE, "w", o);
    expect(full.added).toBe(0);
    expect(full.line.length).toBeLessThanOrEqual(theory(1600));
    expect(playedInOpening(EMPTY_BAG, new Chess(), "e4", null, { elo: 1600, learn: false }).bag).toBe(EMPTY_BAG);
  });
  it("is plain JSON", () => {
    const { bag } = learnLine(EMPTY_BAG, LINE, "b", { elo: 2000, speed: "classical", openings: 50 });
    expect(JSON.parse(JSON.stringify(bag))).toEqual(bag);
  });
});
