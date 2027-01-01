import { renderToString } from "react-dom/server";
import { beforeAll, expect, it } from "vitest";
import { newCareer, type Robot } from "../career/autoplay";
import { coachSays } from "../career/coaching";
import { buildReview, withoutInsight } from "../career/review";
import { loadBookFile } from "../cli/loadBook";
import { CoachBox } from "./career/Coach";
import { CareerContext, type CareerUI } from "./career/context";
import { Guide } from "./career/Guide";
import { GameViewer } from "./career/ReviewScreen";
import { playLine } from "./career/train-lib";
import { Drill } from "./career/Training";
import { asStored } from "./quickLook";
import { loadOptions, type GameRecord } from "./store";
import { DEFAULT_LOOK } from "./themes";

beforeAll(loadBookFile);
const MOVES = "e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#".split(" "), nothing = () => undefined;
const words = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
const record: GameRecord = { date: "2027-01-01T10:00:00.000Z", opponentId: 5, opponent: "Ross Morris", opponentElo: 2145, speed: "blitz", tc: "3+2", color: "w", score: 0, how: "checkmate", opening: "", moves: MOVES, rated: false, change: 0, rating: 2000 };
const all = playLine(MOVES);
const review = buildReview({
  moves: [{ ply: 6, fen: all[6]!.before, played: "Nxe5", best: "Nxd4", also: [], bestCp: 40, playedCp: -500, bestLine: ["Nxd4", "exd4"], playedLine: ["Nxe5", "Qg5"], loses: 3, book: false, thinkMs: 9000, lastUsefulMs: 2000, traps: [{ san: "Nxe5", loss: 540, line: ["Nxe5", "Qg5"] }, { san: "c3", loss: 300, line: ["c3"] }], signals: [{ kind: "danger", dueMs: 90_000 }] }],
  budgetMs: 260_000, openings: [], corrections: [{ fen: all[6]!.before, played: "Nxe5", correct: "Nxd4" }], puzzles: [],
});

it("reviews a quick game without talk of points, puzzles or a bag", () => {
  const show = (r: typeof review, times = true) => words(renderToString(<GameViewer game={asStored(record, { date: record.date, review: r, ...(times ? { times: [{ ply: 6, spentMs: 9000, clockMs: 150_000 }] } : {}) } as Parameters<typeof asStored>[1])} waiting={false} look={DEFAULT_LOOK} options={loadOptions()} back={nothing} />));
  const text = show(review);
  expect(text).toContain("You lost by checkmate against Ross Morris (2145)");
  expect(text).toContain("Your clock");
  expect(text).not.toContain("Takeaways");
  expect(text).not.toMatch(/undefined|NaN/);
  expect(show(review, false)).not.toContain("Your clock");
});
it("leaves out what only the move list could have shown when it was off", () => {
  const r = withoutInsight(review);
  expect(r.walkedPast.every((m) => m.was === "alone")).toBe(true);
  expect(r.traps.every((x) => x.fellForIt)).toBe(true);
  expect([r.clock.wastedMs, r.puzzles.length, r.bag.corrections.length]).toEqual([0, 0, 0]);
  expect(r.turningPoints).toEqual(review.turningPoints);
});
it("draws the coach, the guide and the clock drill", () => {
  const robot: Robot = { strength: () => 1400, likes: ["club-night"], games: 60, train: false }, { career: c } = newCareer(3, robot);
  const ui: CareerUI = { career: c, act: (f) => f(c), view: { at: "home" }, go: nothing, back: nothing, look: DEFAULT_LOOK, options: loadOptions(), exit: nothing };
  const show = (x: JSX.Element) => { const t = words(renderToString(<CareerContext.Provider value={ui}>{x}</CareerContext.Provider>)); expect(t).not.toMatch(/undefined|NaN|null/); return t; };
  expect(show(<CoachBox note={coachSays(c)!} onClose={nothing} />)).toContain("How your career works");
  const guide = show(<Guide />);
  for (const word of ["Time management", "Solo strength", "Energy", "Money", "Stage"]) expect(guide).toContain(word);
  expect(show(<Drill spend={() => true} />)).toContain("no positions");
  c.data.puzzles = [1, 2, 3].map((n) => ({ id: `${n}`, fen: all[6]!.before, best: "Nxd4", also: [], line: ["Nxd4"], skill: "Tactics" as const, played: "Nxe5", loss: 540, from: "", due: 0, solved: 0 }));
  expect(show(<Drill spend={() => true} />)).toContain("3 positions from your own games, 20 seconds each");
});
