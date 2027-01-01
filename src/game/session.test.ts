import { afterEach, describe, expect, it, vi } from "vitest";
import { Chess } from "chess.js";
import type { Engine } from "../bots/engine";
import { createRng } from "../chess/rng";
import { createPool } from "../players/pool";
import { Session, type SessionSetup } from "./session";
import { timeControl } from "./timeControls";

const player = createPool()[2]!;
/** An engine that has no opinions: the bot plays any legal move. */
const engine = { analyse: async () => ({ byDepth: [], depth: 0 }) } as unknown as Engine;
const make = (over: Partial<SessionSetup> = {}) => new Session({ player, elo: 1500, userElo: 1500, tc: timeControl("3+2"), color: "w", ...over }, engine, createRng(1));
const fake = () => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
/** So many half-moves of a legal game that is still going. */
function moves(plies: number): string[] {
  const chess = new Chess(), rng = createRng(4), out: string[] = [];
  while (out.length < plies) {
    const legal = chess.moves(), san = legal[Math.floor(rng() * legal.length)]!;
    chess.move(san);
    if (chess.isGameOver() || !chess.moves().length) chess.undo(); else out.push(san);
  }
  return out;
}
/** Any quiet move for the user. */
const anyMove = (s: Session) => { const m = s.chess.moves({ verbose: true }).find((x) => !/[#]/.test(x.san))!; return s.move(m.from, m.to, m.promotion); };
const min = 60_000;
afterEach(() => vi.useRealTimers());

describe("session", () => {
  it("recognises checkmate by the user, and stops", () => {
    const s = make({ moves: "e4 e5 Bc4 Nc6 Qh5 Nf6".split(" ") });
    s.start();
    expect(s.move("h5", "f7")).toBe(true);
    expect(s.result).toEqual({ score: 1, how: "checkmate" });
    expect(s.move("e1", "e2")).toBe(false);
  });
  it("gives you a moment before an instant reply, unless the bot is short of time", async () => {
    const reply = async (b: number, settleMs?: number) => {
      fake();
      const s = make({ moves: moves(8), clocks: { w: 180_000, b }, ...(settleMs ? { settleMs } : {}) });
      s.start(); anyMove(s);
      let ms = 0;
      for (; ms < 60_000 && s.history.length < 10 && !s.result; ms += 50) await vi.advanceTimersByTimeAsync(50);
      s.stop(); vi.useRealTimers();
      return ms;
    };
    expect(await reply(100_000, 450)).toBeGreaterThanOrEqual(450);
    expect(await reply(3000, 450)).toBe(await reply(3000));
  });
  it("refuses illegal moves", () => { const s = make(); s.start(); expect(s.move("e2", "e5")).toBe(false); expect(s.history).toHaveLength(0); s.stop(); });
  it("adds the increment, and loses on time", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const s = make({ moves: ["e4", "e5"], clocks: { w: 60_000, b: 60_000 } });
    s.start();
    vi.advanceTimersByTime(10_000);
    s.move("g1", "f3");
    expect(Math.round(s.clocks.w / 1000)).toBe(52);
    s.stop();
    const t = make({ moves: ["e4", "e5"], clocks: { w: 5_000, b: 60_000 } });
    t.start(); vi.advanceTimersByTime(5_100); t.tick();
    expect(t.result).toEqual({ score: 0, how: "time" });
  });
  it("calls a draw by repetition", () => {
    const s = make({ moves: "Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1".split(" "), color: "b" });
    // The bot is White; it is Black's (the user's) move, back to the start for the third time.
    s.start(); s.move("f6", "g8");
    expect(s.result?.how).toBe("threefold repetition");
  });
  it("draws when the flag falls against a bare king", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const s = make({ moves: ["e4", "e5"], clocks: { w: 1000, b: 1000 } });
    s.chess.load("k7/8/8/8/8/8/4P3/4K3 w - - 0 1");
    s.start(); vi.advanceTimersByTime(1200); s.tick();
    expect(s.result?.score).toBe(0.5);
  });
});

describe("periods", () => {
  it("adds time as soon as moves 40 and 60 are played", () => {
    fake();
    const s = make({ tc: timeControl("grandswiss"), moves: moves(78), clocks: { w: 5 * min, b: 9 * min } });
    expect([s.movesToNextPeriod("w"), s.movesToNextPeriod("b")]).toEqual([1, 1]);
    s.start(); vi.advanceTimersByTime(min); anyMove(s);
    expect(s.clocks.w).toBe(54 * min + 30_000);
    expect([s.movesToNextPeriod("w"), s.movesToNextPeriod("b")]).toEqual([20, 1]);
    s.stop();
    const t = make({ tc: timeControl("grandswiss"), moves: moves(118), clocks: { w: 5 * min, b: 9 * min } });
    t.start(); anyMove(t);
    expect(t.clocks.w).toBe(20 * min + 30_000);
    expect(t.movesToNextPeriod("w")).toBeNull();
    t.stop();
  });
  it("gives no increment before move 41 of a World Championship game", () => {
    fake();
    const at = (n: number) => { const s = make({ tc: timeControl("wc"), moves: moves(n), clocks: { w: min, b: min } }); s.start(); anyMove(s); s.stop(); return s.clocks.w; };
    expect([at(76), at(78), at(80)]).toEqual([min, 31 * min, min + 30_000]);
  });
  it("gives the bot its time too, and restores in the middle of a period", async () => {
    fake();
    const s = make({ tc: timeControl("wc"), moves: moves(79), clocks: { w: 31 * min, b: 2 * min } });
    s.start(); await vi.advanceTimersByTimeAsync(8000);
    expect(s.history).toHaveLength(80);
    expect(s.clocks.b).toBeGreaterThan(31 * min);
    vi.advanceTimersByTime(5000); s.stop();
    const back = make({ tc: timeControl("wc"), moves: s.chess.history(), clocks: { ...s.clocks } });
    expect(back.usedMs()).toBeCloseTo(s.usedMs(), 3);
    expect(back.movesToNextPeriod("w")).toBeNull();
    back.start(); anyMove(back);
    expect(back.clocks.w).toBeCloseTo(s.clocks.w + 30_000, 3);
    back.stop();
  });
});

describe("armageddon", () => {
  const rules = { whiteMs: 5 * min, blackMs: 3 * min, incrementMs: 0, drawWinsForBlack: true };
  it("starts each side on its own time, with its own increment", () => {
    fake();
    const s = make({ ...rules, moves: ["e4", "e5"] });
    expect(s.clocks).toEqual({ w: 5 * min, b: 3 * min });
    s.start(); vi.advanceTimersByTime(1000); s.move("g1", "f3");
    expect(s.clocks.w).toBe(5 * min - 1000);
    expect(s.usedMs()).toBe(1000);
    s.stop();
  });
  it("gives a draw to Black but still records a draw", () => {
    const draw = (color: "w" | "b") => { const s = make({ ...rules, color, moves: "Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1".split(" ").concat(color === "w" ? "Ng8" : []) }); s.start(); return s; };
    const b = draw("b"); b.move("f6", "g8");
    expect(b.result).toEqual({ score: 0.5, how: "threefold repetition", armageddon: "win" });
    const w = draw("w"); w.resign();
    expect(w.result).toEqual({ score: 0, how: "resignation", armageddon: "loss" });
    // Offered a draw that wins the tie, the bot takes it with Black and never with White.
    const x = draw("w"); x.offerDraw(); expect(x.result).toEqual({ score: 0.5, how: "agreement", armageddon: "loss" });
    const y = draw("b"); y.offerDraw(); expect(y.result).toBeNull(); y.stop();
  });
});

describe("thinking time", () => {
  const setup = { moves: ["e4", "e5"], clocks: { w: min, b: min } };
  it("counts real time and jumps, and survives leaving", () => {
    fake();
    const s = make(setup);
    s.start(); vi.advanceTimersByTime(4000);
    expect(s.advanceClock(20_000)).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(s.thinkingMs()).toBe(25_000);
    expect(s.clock("w")).toBe(35_000);
    s.stop(); vi.advanceTimersByTime(9000);
    expect(s.thinkingMs()).toBe(25_000);
    const back = make({ ...setup, clocks: { ...s.clocks }, thinkingMs: s.thinkingMs() });
    back.start(); vi.advanceTimersByTime(1000);
    expect(back.thinkingMs()).toBe(26_000);
    back.move("g1", "f3");
    expect(back.times).toEqual([{ ply: 2, spentMs: 26_000, clockMs: 36_000 }]);
    expect(back.thinkingMs()).toBe(0);
    expect(make({ ...setup, times: back.times }).times).toEqual(back.times);
    back.stop();
  });
  it("jumps only in full, on your turn, with 10 seconds left over, once both have moved", () => {
    fake();
    const s = make(setup);
    expect(s.canAdvance(1000)).toBe(false);
    s.start();
    expect(s.advanceClock(50_001)).toBe(false);
    expect(s.clock("w")).toBe(min);
    expect(s.advanceClock(50_000)).toBe(true);
    expect([s.clock("w"), s.usedMs()]).toEqual([10_000, 50_000 + min * 4]);
    s.move("g1", "f3");
    expect(s.canAdvance(1000)).toBe(false);
    s.stop();
    const first = make(); first.start(); expect(first.canAdvance(1000)).toBe(false); first.stop();
  });
  it("keeps each side's own clock when the game ends", () => {
    fake();
    const s = make({ moves: "e4 e5 Bc4 Nc6 Qh5 Nf6".split(" "), clocks: { w: 100_000, b: 50_000 } });
    s.start(); vi.advanceTimersByTime(3000); s.move("h5", "f7");
    expect(s.clocks).toEqual({ w: 99_000, b: 50_000 });
  });
});

it("refuses locked moves, by either name, but never all of them", () => {
  const s = make({ moves: ["e4", "e5"] });
  s.start();
  s.locked = new Set(["Nf3", "b1c3"]);
  expect([s.move("g1", "f3"), s.move("b1", "c3")]).toEqual([false, false]);
  s.locked = new Set(s.chess.moves());
  expect(s.move("g1", "f3")).toBe(true);
  expect(s.locked.size).toBe(0);
  s.stop();
});
it("says what the bot will play while it is still thinking, and refuses a locked premove", async () => {
  fake();
  const s = make({ moves: ["e4", "e5", "Nf3"], tc: timeControl("90+30") }), chosen: string[] = [];
  s.onBotChosen = (san) => { chosen.push(san); expect(s.history).toHaveLength(3); s.locked = new Set(["a2a3"]); };
  s.premove = { from: "a2", to: "a3" };
  s.start(); await vi.advanceTimersByTimeAsync(0);
  expect(chosen).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(8000);
  expect(s.history.map((m) => m.san)).toEqual(["e4", "e5", "Nf3", chosen[0]]);
  expect(s.premove).toBeNull();
  s.stop();
});

describe("draw offers", () => {
  /** Plays the bot's next move in games where it thinks it is level, one per opponent: how many bring an offer? */
  const level = [0, 0, 0, 0, 0, 0], solid = createPool().filter((p) => p.style === "Solid").slice(0, 30);
  const offers = async (over: Partial<SessionSetup>, plies = 61) => {
    fake();
    const played = moves(plies);
    const sessions = solid.map((p) => new Session({ player: p, elo: 1500, userElo: 1500, tc: timeControl("3+2"), color: "w", moves: played, evals: level, botOffersDraws: true, ...over }, engine, createRng(1)));
    sessions.forEach((s) => s.start());
    await vi.advanceTimersByTimeAsync(60_000);
    sessions.forEach((s) => s.stop());
    // Offering never changes the move.
    expect(new Set(sessions.map((s) => s.history[plies]?.san)).size).toBe(1);
    return sessions.filter((s) => s.drawOffer);
  };
  it("come only from a bot that is level, late enough, allowed to, and not in need of a win", async () => {
    const some = await offers({});
    expect(some.length).toBeGreaterThan(4); expect(some.length).toBeLessThan(20);
    expect((await offers({ userElo: 1420 })).length).toBeLessThan(some.length);
    for (const over of [{ botOffersDraws: undefined }, { botMustWin: true }, { evals: [0, 0, 40, 0, 0, 0] }, { drawFrom: 40 }, { drawOffers: { user: -99, bot: 44 } }]) expect(await offers(over)).toHaveLength(0);
    expect(await offers({}, 57)).toHaveLength(0);
  }, 30_000);
  it("can be accepted, survive a save, and are declined by moving", async () => {
    const [a, b] = await offers({});
    const saved = { moves: b!.chess.history(), drawOffers: { ...b!.drawOffers }, clocks: { ...b!.clocks } };
    expect(a!.acceptDraw()).toBe(true);
    expect(a!.result).toEqual({ score: 0.5, how: "agreement" });
    const back = make(saved);
    expect(back.drawOffer).toBe(true);
    back.start(); anyMove(back);
    expect([back.drawOffer, back.acceptDraw(), back.result]).toEqual([false, false, null]);
    back.stop();
  }, 30_000);
  it("wait for the event's move limit, whoever offers", () => {
    const can = (plies: number, over = {}) => { const s = make({ moves: moves(plies), drawFrom: 40, ...over }); return s.canOfferDraw(); };
    expect([can(78), can(79), can(78, { drawFrom: undefined })]).toEqual([false, true, true]);
    const s = make({ moves: moves(80), evals: [-100], botMustWin: true });
    s.start(); s.offerDraw(); expect([s.result, s.drawAnswer]).toEqual([null, "declined"]); s.stop();
  });
});
