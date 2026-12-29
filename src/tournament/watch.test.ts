import { afterAll, beforeAll, expect, it } from "vitest";
import type { Engine } from "../bots/engine";
import { loadBookFile } from "../cli/loadBook";
import { nodeEngine } from "../cli/nodeEngine";
import { WatchedGame } from "./watch";

/** Three, so the games can be played side by side. */
let engines: Engine[] = [];
beforeAll(async () => { loadBookFile(); engines = [0, 1, 2].map(nodeEngine); await Promise.all(engines.map((e) => e.start())); });
afterAll(() => engines.forEach((e) => e.close()));
const player = (id: number, elo: number) => ({ id, elo, style: "Solid" as const, tempo: 1 });
const make = (engine: Engine, score: 0 | 0.5 | 1, seed: string, at = 0.6) => new WatchedGame({ white: 1, black: 2, board: 1, score, at, seed }, player(1, 1500), player(2, 1550), "classical", engine);

it.concurrent.each([[1, "a", 0], [0, "b", 1], [0.5, "c", 2], [1, "d", 0], [0, "e", 1], [0.5, "f", 2]] as const)("a game decided as %s (%s) gets there on the board", async (score, seed, n) => {
  const engine = engines[n]!, g = make(engine, score, seed);
  await g.play(Infinity, () => true);
  expect(g.over).toBe(true);
  expect(g.moves.length).toBeGreaterThan(20);
  if (g.how === "checkmate") expect(g.moves.at(-1)!.color).toBe(score === 1 ? "w" : "b");
  const a = await engine.analyse(g.chess.fen(), { depth: 10, multiPv: 1 }), cp = [...(a.byDepth[a.depth]?.values() ?? [])][0] ?? 0, white = g.chess.turn() === "w" ? cp : -cp;
  if (score === 0.5) expect(g.chess.isDraw() || Math.abs(white) < 250).toBe(true);
  else if (g.how === "resignation") expect((score === 1 ? 1 : -1) * white).toBeGreaterThan(250);
  else expect(g.how).toBe("checkmate");
}, 40_000);
it.concurrent("plays the same game again, however it is cut up, and says how far it should be", async () => {
  const one = make(engines[0]!, 1, "same"), two = make(engines[1]!, 1, "same");
  await one.play(40, () => true);
  for (const n of [5, 17, 40]) await two.play(n, () => true);
  expect(two.moves.map((m) => m.san)).toEqual(one.moves.map((m) => m.san));
  expect([one.due(0), one.due(0.3), one.due(0.6)]).toEqual([0, Math.floor(one.length / 2), Infinity]);
}, 40_000);
