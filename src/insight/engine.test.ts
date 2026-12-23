import { describe, expect, it } from "vitest";
import { Engine } from "../bots/engine";

/** A pretend Stockfish: a search ends when told to, or when stopped. */
function fake() {
  const sent: string[] = [];
  let hear: (l: string) => void = () => undefined, searching = false;
  const finish = () => { if (!searching) return; searching = false; hear("info depth 3 seldepth 4 multipv 1 score cp 25 nodes 9 pv e2e4 e7e5 g1f3\nbestmove e2e4"); };
  const engine = new Engine({ send: (l) => { sent.push(l); if (l.startsWith("go")) searching = true; if (l === "stop") queueMicrotask(finish); }, listen: (fn) => { hear = fn; }, close: () => undefined });
  return { sent, engine, finish };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe("sharing the engine", () => {
  it("sends a bot's search exactly as before, and keeps the whole line", async () => {
    const { sent, engine, finish } = fake(), a = engine.analyse("", { depth: 3, multiPv: 5, ms: 60, history: { moves: ["d2d4"] } });
    finish();
    expect(await a).toMatchObject({ depth: 3, stopped: false });
    expect((await a).byDepth[3]!.get("e2e4")).toBe(25);
    expect((await a).lines[3]!.get("e2e4")).toBe("e2e4 e7e5 g1f3");
    expect(sent).toEqual(["setoption name MultiPV value 5", "position startpos moves d2d4", "go depth 3 movetime 60"]);
  });
  it("stops a background search as soon as a bot needs to move, and clears what it left behind", async () => {
    const { sent, engine, finish } = fake(), order: string[] = [];
    const back = engine.analyse("A", { depth: 12, multiPv: 30, background: true }).then((a) => { order.push("background"); return a; });
    const waiting = engine.analyse("B", { depth: 12, multiPv: 30, background: true }).then(() => order.push("next"));
    const bot = engine.analyse("C", { depth: 3, multiPv: 5 }).then((a) => { order.push("bot"); return a; });
    expect((await back).stopped).toBe(true);
    await tick(); finish();
    expect((await bot).stopped).toBe(false);
    await tick(); finish(); await waiting;
    expect(order).toEqual(["background", "bot", "next"]);
    expect(sent.slice(sent.indexOf("stop"), sent.indexOf("position fen C"))).toContain("ucinewgame");
  });
  it("can give up on a search, running or waiting", async () => {
    const { sent, engine } = fake(), c = new AbortController();
    const running = engine.analyse("A", { depth: 12, multiPv: 30, background: true, signal: c.signal }), waiting = engine.analyse("B", { depth: 12, multiPv: 30, signal: c.signal, background: true });
    c.abort();
    expect((await running).stopped && (await waiting).stopped).toBe(true);
    expect(sent.some((l) => l.includes("fen B"))).toBe(false);
  });
});
