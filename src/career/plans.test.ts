import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";
import { detectStructure, planCard } from "./plans";

const after = (moves: string) => { const c = new Chess(); for (const m of moves.replace(/\d+\./g, " ").trim().split(/\s+/)) c.move(m); return c.fen(); };
const cases: [string, string, "w" | "b", string][] = [
  ["Queen's Gambit, Exchange", "carlsbad", "w", "1.d4 d5 2.c4 e6 3.Nc3 Nf6 4.cxd5 exd5 5.Bg5 Be7 6.e3 O-O 7.Bd3 Nbd7 8.Qc2 Re8 9.Nge2 Nf8 10.O-O c6"],
  ["Caro-Kann, Exchange", "carlsbad", "b", "1.e4 c6 2.d4 d5 3.exd5 cxd5 4.Bd3 Nc6 5.c3 Nf6 6.Bf4 Bg4 7.Qb3 Qd7 8.Nd2 e6"],
  ["Queen's Gambit Accepted", "isolani", "w", "1.d4 d5 2.c4 dxc4 3.Nf3 Nf6 4.e3 e6 5.Bxc4 c5 6.O-O a6 7.a4 Nc6 8.Qe2 cxd4 9.Rd1 Be7 10.exd4 O-O"],
  ["Caro-Kann, Panov", "isolani", "w", "1.e4 c6 2.d4 d5 3.exd5 cxd5 4.c4 Nf6 5.Nc3 e6 6.Nf3 Be7 7.cxd5 Nxd5"],
  ["French, Tarrasch", "isolani", "b", "1.e4 e6 2.d4 d5 3.Nd2 c5 4.exd5 exd5 5.Ngf3 Nc6 6.Bb5 Bd6 7.dxc5 Bxc5 8.O-O Nge7 9.Nb3 Bb6"],
  ["Tartakower", "hanging", "b", "1.d4 d5 2.c4 e6 3.Nc3 Nf6 4.Bg5 Be7 5.e3 O-O 6.Nf3 h6 7.Bh4 b6 8.cxd5 Nxd5 9.Bxe7 Qxe7 10.Nxd5 exd5 11.Rc1 Be6 12.Qa4 c5 13.Qa3 Rc8 14.Bb5 a6 15.dxc5 bxc5"],
  ["Accelerated Dragon", "maroczy", "w", "1.e4 c5 2.Nf3 Nc6 3.d4 cxd4 4.Nxd4 g6 5.c4 Nf6 6.Nc3 d6 7.Be2 Nxd4 8.Qxd4 Bg7"],
  ["Hedgehog", "maroczy", "w", "1.c4 c5 2.Nf3 Nf6 3.Nc3 e6 4.g3 b6 5.Bg2 Bb7 6.O-O Be7 7.d4 cxd4 8.Qxd4 d6 9.e4 a6"],
  ["French, Advance", "french", "w", "1.e4 e6 2.d4 d5 3.e5 c5 4.c3 Nc6 5.Nf3 Qb6"],
  ["Classical French", "french", "w", "1.e4 e6 2.d4 d5 3.Nc3 Nf6 4.e5 Nfd7 5.f4 c5 6.Nf3 Nc6"],
  ["Caro-Kann, Advance", "french", "w", "1.e4 c6 2.d4 d5 3.e5 Bf5 4.Nf3 e6 5.Be2 Nd7"],
  ["King's Indian Attack", "french", "w", "1.e4 e6 2.d3 d5 3.Nd2 Nf6 4.Ngf3 c5 5.g3 Nc6 6.Bg2 Be7 7.O-O O-O 8.e5 Nd7 9.Re1 b5 10.d4 a5"],
  ["King's Indian, Mar del Plata", "kingsIndian", "w", "1.d4 Nf6 2.c4 g6 3.Nc3 Bg7 4.e4 d6 5.Nf3 O-O 6.Be2 e5 7.O-O Nc6 8.d5 Ne7 9.Ne1 Nd7 10.f3 f5"],
  ["Scheveningen", "scheveningen", "w", "1.e4 c5 2.Nf3 d6 3.d4 cxd4 4.Nxd4 Nf6 5.Nc3 e6 6.Be2 Be7 7.O-O O-O 8.f4 Nc6"],
  ["Caro-Kann, Classical", "caroSlav", "w", "1.e4 c6 2.d4 d5 3.Nc3 dxe4 4.Nxe4 Bf5 5.Ng3 Bg6 6.h4 h6 7.Nf3 Nd7 8.h5 Bh7 9.Bd3 Bxd3 10.Qxd3 e6"],
  ["Slav, Czech", "caroSlav", "w", "1.d4 d5 2.c4 c6 3.Nf3 Nf6 4.Nc3 dxc4 5.a4 Bf5 6.e3 e6 7.Bxc4 Bb4"],
  ["Stonewall Attack", "stonewall", "w", "1.d4 d5 2.e3 Nf6 3.Bd3 e6 4.f4 c5 5.c3 Nc6"],
  ["Dutch Stonewall", "stonewall", "b", "1.d4 f5 2.g3 Nf6 3.Bg2 e6 4.Nf3 d5 5.O-O Bd6 6.c4 c6 7.b3 Qe7"],
  ["Modern Benoni", "benoni", "w", "1.d4 Nf6 2.c4 c5 3.d5 e6 4.Nc3 exd5 5.cxd5 d6 6.e4 g6 7.Nf3 Bg7 8.Be2 O-O"],
];
/** The same position with colors swapped. */
const mirror = (fen: string) => { const [b, t] = fen.split(" "); return `${b!.split("/").reverse().join("/").replace(/[a-z]/gi, (c) => (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase()))} ${t === "w" ? "b" : "w"} - - 0 1`; };

describe("pawn structures", () => {
  it.each(cases)("%s is %s for %s", (_, id, owner, moves) => {
    const fen = after(moves);
    expect(detectStructure(fen)).toEqual({ id, owner });
    expect(detectStructure(mirror(fen))).toEqual({ id, owner: owner === "w" ? "b" : "w" });
  });
  it.each([
    ["the starting position", ""],
    ["an open game", "1.e4 e5 2.Nf3 Nc6 3.Bb5 a6 4.Ba4 Nf6 5.O-O Be7 6.Re1 b5 7.Bb3 d6 8.c3 O-O"],
    ["the French Exchange", "1.e4 e6 2.d4 d5 3.exd5 exd5 4.Nf3 Nf6"],
    ["the Najdorf with ...e5", "1.e4 c5 2.Nf3 d6 3.d4 cxd4 4.Nxd4 Nf6 5.Nc3 a6 6.Be2 e5 7.Nb3"],
    ["the Dragon", "1.e4 c5 2.Nf3 d6 3.d4 cxd4 4.Nxd4 Nf6 5.Nc3 g6 6.Be3 Bg7"],
    ["a Czech Benoni", "1.d4 Nf6 2.c4 c5 3.d5 e5 4.Nc3 d6 5.e4 Be7"],
    ["the Queen's Gambit Declined", "1.d4 d5 2.c4 e6 3.Nc3 Nf6 4.Nf3 Be7 5.Bg5 O-O 6.e3"],
    ["the Grünfeld", "1.d4 Nf6 2.c4 g6 3.Nc3 d5 4.cxd5 Nxd5 5.e4 Nxc3 6.bxc3 Bg7 7.Nf3 c5"],
    ["the London", "1.d4 d5 2.Bf4 Nf6 3.e3 e6 4.Nf3 c5 5.c3 Nc6"],
  ])("says nothing about %s", (_, moves) => expect(planCard(moves ? after(moves) : new Chess().fen())).toBeNull());
  it("says nothing in a bare endgame", () => expect(detectStructure("4r1k1/pp3ppp/2p5/3p4/3P4/4P3/PP3PPP/2R3K1 w - - 0 1")).toBeNull());
  it("turns the squares around when Black owns the structure", () => {
    const card = planCard(after(cases[17]![3]))!;
    expect(card.black[0]).toContain("knight on e4");
    expect(card.white[0]).toContain("hole on e5");
    for (const line of [card.idea, ...card.white, ...card.black]) expect(line).not.toMatch(/[{}]/);
    expect(planCard(after(cases[1]![3]))!.white.join()).toContain("dark-squared bishops");
  });
});
