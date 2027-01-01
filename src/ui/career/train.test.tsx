import { readFileSync } from "node:fs";
import { Chess } from "chess.js";
import { renderToString } from "react-dom/server";
import type { ReactNode } from "react";
import { beforeAll, describe, expect, it } from "vitest";
import { repertoireOf } from "../../bots/repertoire";
import { newCareer, playOut, type Robot } from "../../career/autoplay";
import type { Career, StoredGame } from "../../career/career";
import { ENDGAMES } from "../../career/endgames";
import { guessTurns, type FamousFile } from "../../career/famous";
import { makePuzzles, pickDue } from "../../career/puzzles";
import { buildReview, type ReviewMove } from "../../career/review";
import { loadBookFile } from "../../cli/loadBook";
import { bookMoves, openingName, positionKey } from "../../chess/openings";
import { EMPTY_BAG } from "../../insight/bag";
import { DEFAULT_LOOK } from "../themes";
import { BookBrowser } from "./BookBrowser";
import { CareerContext, type CareerUI } from "./context";
import { ReviewScreen } from "./ReviewScreen";
import { DayDone, Drill, Endgames, Guess, Lesson, PlayOut, Puzzles, Scout, Study, Together, Training } from "./Training";
import * as t from "./train-lib";

beforeAll(loadBookFile);
const ROBOT: Robot = { strength: () => 1500, likes: ["club-night"], games: 60, train: true };
const text = (c: Career, screen: ReactNode) => {
  const ui: CareerUI = { career: c, act: (f) => f(c), view: { at: "training" }, go: () => undefined, back: () => undefined, look: DEFAULT_LOOK, options: { sound: false, fastThink: true, dots: true, touchMove: true, pressClock: true }, exit: () => undefined };
  return renderToString(<CareerContext.Provider value={ui}>{screen}</CareerContext.Provider>).replace(/<!-- -->/g, "").replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
};
const GAME = "e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#".split(" ");
/** A career that has just finished an event, with one game replaced by a famous trap and reviewed. */
function afterEvent(seed = 4) {
  const { career: c, rng } = newCareer(seed, ROBOT);
  c.enter(c.options().find((o) => o.entry.event === "club-night")!.entry.key);
  playOut(c, ROBOT, rng);
  const all = t.playLine(GAME), move = (ply: number, over: Partial<ReviewMove> = {}): ReviewMove => ({ ply, fen: all[ply]!.before, played: GAME[ply]!, best: GAME[ply]!, also: [], bestCp: 0, playedCp: 0, bestLine: [GAME[ply]!], playedLine: [GAME[ply]!], book: false, thinkMs: 60_000, lastUsefulMs: null, signals: [], traps: [], ...over });
  const bad = move(6, { best: "Nxd4", bestCp: 40, playedCp: -500, bestLine: ["Nxd4", "exd4", "O-O"], playedLine: GAME.slice(6, 9), loses: 3, traps: [{ san: "Nxe5", loss: 540, line: ["Nxe5", "Qg5"] }], signals: [{ kind: "danger", dueMs: 90_000 }] });
  const puzzles = makePuzzles([{ fen: bad.fen, played: bad.played, best: bad.best, also: ["c3"], loss: 540, line: bad.bestLine, winsMaterialOrMates: true, onlyMove: false, missedShownTactic: false }], "Club night, round 1", c.today);
  const review = buildReview({ moves: [move(4, { gap: 60 }), bad], budgetMs: 1_800_000, openings: ["Italian Game"], corrections: [{ fen: bad.fen, played: "Nxe5", correct: "Nxd4" }], puzzles });
  const id = c.data.games[0]!.id;
  c.data.games = c.data.games.map((g) => (g.id === id ? { ...g, moves: GAME, color: "w" as const, times: [], insight: {} as StoredGame["insight"] } : g));
  return { c, id, review, puzzles, attach: () => c.attachReview(id, review, { puzzles }) };
}

describe("moves in words", () => {
  it("numbers lines and reads what people type", () => {
    expect(t.lineText(1, ["e5", "Nf3", "Nc6"])).toBe("1… e5 2. Nf3 Nc6");
    expect(["nf3", "Nf3", "g1f3", " e4 "].map((s) => t.readMove(t.START, s)?.san)).toEqual(["Nf3", "Nf3", "Nf3", "e4"]);
    expect([t.readMove(t.START, "Ke2"), t.readMove(t.START, "")]).toEqual([null, null]);
    expect(t.readMove("4k3/8/8/8/8/8/8/4K2R w K - 0 1", "0-0")?.san).toBe("O-O");
    expect(t.plyOfFen(t.playLine(["e4", "e5", "Nf3"]).at(-1)!.after)).toBe(3);
    expect([t.evalText(10), t.evalText(-230), t.evalText(9970), t.evalText(-9990)]).toEqual(["About level", "2.3 pawns better for them", "Mate in 3 for you", "Mate in 1 for them"]);
    expect([45_000, 200_000, 900_000, 59_700].map(t.span)).toEqual(["45 s", "3 min 20 s", "15 min", "1 min"]);
    expect(t.describe("4k3/8/8/8/8/8/8/4K2R w K - 0 1")).toBe("White to move. White: king e1, rook h1. Black: king e8.");
  });
  it("judges every move at the deepest finished depth", () => {
    const fen = "7k/8/8/8/8/8/8/K7 w - - 0 1", d2 = new Map([["a1a2", 5], ["a1b1", 40], ["a1b2", 90]]), a = { byDepth: [undefined, undefined, d2, new Map([["a1a2", 900]])], lines: [undefined, undefined, new Map([["a1b2", "a1b2 h8g8"]]), undefined], depth: 3, stopped: false };
    const all = t.judgeAll(fen, a);
    expect(all.get("Kb2")).toEqual({ loss: 0, line: ["Kb2", "Kg8"] });
    expect(all.get("Ka2")!.loss).toBe(85);
    expect(t.top(fen, a)).toMatchObject({ san: "Ka2", cp: 900 });
  });
});

describe("the book", () => {
  it("finds openings by name, with a line that really gets there", () => {
    const ix = new t.NameIndex(8);
    while (!ix.step());
    expect(ix.found.length).toBeGreaterThan(700);
    for (const q of ["caro-kann", "queens gambit declined", "Grunfeld", "ruy lopez berlin"]) {
      const [hit] = ix.search(q);
      expect(hit, q).toBeDefined();
      expect(openingName(hit!.sans), q).toBe(hit!.name);
    }
    expect(ix.search("zzz")).toEqual([]);
    expect(ix.search("  ")).toEqual([]);
  }, 30_000);
  it("shows how often each level plays each move", () => {
    const rows = t.shares(bookMoves(t.START));
    expect(rows[0]!.move.san).toBe("e4");
    for (const b of [0, 1, 2, 3]) expect(rows.reduce((s, r) => s + (r.percent?.[b] ?? 0), 0)).toBeCloseTo(100);
  });
  it("finds a line for nearly every opening in a scouting report", () => {
    const { career: c } = newCareer(3, ROBOT);
    let found = 0, all = 0;
    for (const p of c.world.league.players.filter((_, i) => i % 2500 === 5)) {
      const r = repertoireOf({ ...p, title: p.title === "NM" ? "" : p.title }, p.ratings.classical);
      for (const [names, start] of [[r.white, []], [r.e4, ["e4"]], [r.d4, ["d4"]]] as const) {
        const finder = new t.LineFinder(names, start);
        while (!finder.step());
        for (const n of names) {
        const l = finder.found.get(n);
        all++;
        if (l) { found++; expect(openingName(l).split(",")[0]).toBe(n); expect(l.slice(0, start.length)).toEqual(start); }
      } }
    }
    expect(found / all).toBeGreaterThan(0.9);
  }, 60_000);
  it("knows who plays a line", () => {
    const { career: c } = newCareer(3, ROBOT), players = t.sampleOf(c.world.league.players.map((p) => ({ ...p, title: p.title === "NM" ? "" as const : p.title })), 1500, 20);
    expect(players).toHaveLength(40);
    expect(players.every((p, i) => i === 20 || !i || p.ratings.classical <= players[i - 1]!.ratings.classical)).toBe(true);
    const starts = ["e4", "d4", "c4", "Nf3"].map((s) => players.filter((p) => t.plays(p, t.playLine([s, "e5"]), "w")).length);
    // Everybody has one usual first move.
    expect(starts.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(40);
    expect(starts[0]).toBeGreaterThan(3);
  });
  it("counts your results by position, however you got there", () => {
    const a = "d4 Nf6 c4 e6".split(" "), b = "c4 e6 d4 Nf6".split(" "), key = positionKey(t.playLine(a).at(-1)!.after);
    // The en passant square is not part of the key, so these meet.
    const games = [{ moves: a, color: "w" as const, score: 1, opponent: "A" }, { moves: b, color: "w" as const, score: 0.5, opponent: "B" }, { moves: ["e4"], color: "w" as const, score: 0, opponent: "C" }];
    expect(t.tally(games.filter((g) => t.positionsOf(g.moves).has(key)))).toEqual({ games: 2, wins: 1, draws: 1, losses: 0 });
  });
});

describe("the bag", () => {
  it("adds, reorders and removes moves without touching the old bag", () => {
    let bag = t.addToBag(EMPTY_BAG, t.START, "e4");
    bag = t.addToBag(t.addToBag(bag, t.START, "d4"), t.START, "d4");
    expect(t.bagAt(bag, t.START).map((m) => m.san)).toEqual(["e4", "d4"]);
    expect(t.bagAt(t.makeMain(bag, t.START, "d4"), t.START).map((m) => m.san)).toEqual(["d4", "e4"]);
    expect(t.removeFromBag(t.removeFromBag(bag, t.START, "e4"), t.START, "d4")).toEqual({ moves: {} });
    expect(EMPTY_BAG).toEqual({ moves: {} });
    const reply = t.playLine(["e4", "c5"]).at(-1)!.after;
    expect(t.bagLines(t.addToBag(bag, reply, "Nf3"), "w")).toEqual(expect.arrayContaining([["e4", "c5", "Nf3"], ["d4"]]));
    expect(t.bagLines(bag, "b")).toEqual([]);
  });
  it("fills an older career's bag from its games, once", () => {
    const { c, id } = afterEvent(), third = t.playLine(GAME.slice(0, 4)).at(-1)!.after;
    c.data.games = c.data.games.filter((g) => g.id === id); c.data.bag = EMPTY_BAG; delete c.data.bagComplete;
    c.completeBag();
    expect(t.bagAt(c.data.bag, t.START).map((m) => m.san)).toEqual(["e4"]);
    expect(t.bagAt(c.data.bag, third).map((m) => m.san)).toEqual(["Bc4"]);
    c.data.bag = EMPTY_BAG; c.completeBag();
    expect(c.data.bag).toBe(EMPTY_BAG);
  });
  it("teaches exactly what the training day saves", () => {
    const { c } = afterEvent(), sans = "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6".split(" ");
    const one = t.lessonOf(c, sans, "b")!;
    expect(one.fresh).toBe(true);
    expect(one.sans.length - one.from).toBe(4);
    c.train("opening", { line: { sans: one.sans, color: "b" } });
    t.playLine(one.sans).forEach((m, i) => { if (i >= one.from && m.color === "b") expect(t.bagAt(c.data.bag, m.before).map((x) => x.san)).toContain(m.san); });
    const two = t.lessonOf(c, sans, "b")!;
    expect(two.from).toBeGreaterThan(one.from);
    expect(t.studyChoices(c).some((x) => x.color === "b" && x.from === "In your bag")).toBe(true);
  });
});

describe("other training", () => {
  it("picks the moments that swung your last event, then what you found", () => {
    const { c, attach } = afterEvent(), before = t.keyMoments(t.eventGames(c));
    expect(before.moments).toEqual([]);
    expect(before.waiting).toBe(1);
    attach();
    const { moments } = t.keyMoments(t.eventGames(c));
    expect(moments.map((m) => [m.ply, m.answer, m.good])).toEqual([[4, "Bc4", true], [6, "Nxd4", false]]);
    expect(t.keyMoments(t.eventGames(c), 1).moments[0]!.answer).toBe("Nxd4");
  });
  it("has famous games worth guessing, and a new one each time", () => {
    const file = JSON.parse(readFileSync("public/famous.json", "utf8")) as FamousFile;
    expect(file.games.every((g) => guessTurns(g).length >= 5)).toBe(true);
    const first = t.pickFamous(file, [], 3)!;
    expect(t.pickFamous(file, [first.id], 3)!.id).not.toBe(first.id);
    expect(t.pickFamous(file, file.games.map((g) => g.id), -1)).not.toBeNull();
  });
  it("ends endgames properly", () => {
    const e = ENDGAMES.find((x) => x.id === "bishop-pawn")!, chess = new Chess(e.fen);
    expect(chess.turn()).toBe(e.side);
    expect(t.verdict(e.fen, [], e.side)).toBeNull();
    expect(t.verdict(t.START, t.playLine(["f3", "e5", "g4", "Qh4#"]), "b")).toEqual({ result: 1, how: "checkmate" });
    expect(t.verdict(t.START, t.playLine("Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1 Ng8".split(" ")), "w")?.result).toBe(0.5);
    expect([t.agreesToDraw(9, 0), t.agreesToDraw(10, 60), t.agreesToDraw(10, 200), t.agreesToDraw(25, 400), t.agreesToDraw(40, 9000)]).toEqual([false, true, false, true, false]);
  });
});

describe("the screens", () => {
  it("offer a day's training, with reasons where something is not possible", () => {
    const { c, attach } = afterEvent();
    let page = text(c, <Training />);
    expect(page).toContain("No puzzles yet");
    expect(page).toContain("Your games are still being looked through");
    expect(page).toContain("You have no opponent to scout yet");
    attach();
    page = text(c, <Training />);
    expect(page).toContain("1 due");
    expect(page).not.toContain("still being looked through");
    expect(text(c, <DayDone day={{ activity: "puzzles", points: [{ skill: "Tactics", points: 3 }], levels: [{ skill: "Tactics", from: 20, to: 21 }], energy: -3, left: 60, cost: 200, note: "Done." }} days={2} onMore={() => undefined} onDone={() => undefined} />)).toMatch(/\+3.*Tactics.*20 → 21.*\$200/);
  });
  it("review a game as soon as its review is there, and show old ones without", () => {
    const { c, id, attach } = afterEvent();
    expect(text(c, <ReviewScreen gameId={id} />)).toContain("Looking through your game");
    attach();
    const scored = t.playLine(GAME), scan = [...scored.map((m, i) => ({ cp: i === 7 ? 500 : 0, second: -5, line: [i === 6 ? "Nxd4" : m.san] })), { cp: -10_000, line: [] }];
    c.attachScan(id, scan);
    const page = text(c, <ReviewScreen gameId={id} />);
    expect(page).toMatch(/Overview.*Key moments 2.*Your clock.*Takeaways/);
    expect(page).toContain("Only the 2 key moments");
    expect(page).toMatch(/Accuracy.*Blunder.*Costs 20 points or more/);
    const placement = c.data.games.find((g) => g.event === "placement")!;
    expect(text(c, <ReviewScreen gameId={placement.id} />)).toContain("There is no review of this game");
    expect(text(c, <ReviewScreen gameId={9999} />)).toContain("no longer kept");
  });
  it("start every activity", () => {
    const { c, attach } = afterEvent(), spend = () => true, none = () => undefined;
    attach();
    expect(text(c, <Puzzles spend={spend} />)).toMatch(/Position 1 of 1.*White to move.*You played.*Nxe5.*it was about 5.4 pawns worse/);
    expect(text(c, <Study spend={spend} />)).toContain("Lines you play or have met");
    expect(text(c, <Lesson choice={{ name: "Ruy Lopez", sans: "e4 e5 Nf3 Nc6 Bb5".split(" "), color: "b", from: "" }} spend={spend} onOther={none} />)).toContain("New today");
    expect(text(c, <Endgames spend={spend} />)).toContain("Queen against king");
    expect(text(c, <PlayOut endgame={ENDGAMES[3]!} spend={spend} onAgain={none} onOther={none} />)).toContain("Hold the draw");
    const file = JSON.parse(readFileSync("public/famous.json", "utf8")) as FamousFile;
    expect(text(c, <Guess game={file.games[0]!} spend={spend} />)).toContain("Guess 1 of 15");
    expect(text(c, <Together moments={t.keyMoments(t.eventGames(c)).moments} spend={spend} />)).toMatch(/Moment 1 of 2.*asks how/);
    expect(text(c, <Scout spend={spend} seen={false} onDone={none} />)).toContain("no opponent to scout");
    c.advance();
    c.enter(c.options().find((o) => o.entry.event === "club-night")!.entry.key);
    expect(text(c, <Scout spend={spend} seen={false} onDone={none} />)).toContain("Scout them");
    expect(text(c, <Scout spend={spend} seen onDone={none} />)).toMatch(/With White|Against 1\. e4/);
  });
  it("open the book inside and outside a career", () => {
    const { c } = afterEvent();
    expect(text(c, <BookBrowser onBack={() => undefined} />)).toContain("Your bag as White");
    const outside = renderToString(<BookBrowser onBack={() => undefined} />);
    expect(outside).toContain("Opening book");
    expect(outside).not.toContain("Your bag as");
  });
  it("solving a due puzzle sends it away for three days", () => {
    const { c, attach } = afterEvent();
    attach();
    const due = pickDue(c.data.puzzles, c.today);
    c.train("puzzles", { tried: due, solved: due });
    expect(pickDue(c.data.puzzles, c.today)).toEqual([]);
  });
});
