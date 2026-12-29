import { Chess } from "chess.js";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { Engine } from "../bots/engine";
import { nodeEngine } from "../cli/nodeEngine";
import type { Session } from "../game/session";
import { schedule } from "./insight";
import { everySkill, Thinker } from "./thinker";

/** One for each test, so they can run side by side. */
let engines: Engine[] = [];
beforeAll(async () => { engines = [0, 1].map(nodeEngine); await Promise.all(engines.map((e) => e.start())); });
afterAll(() => engines.forEach((e) => e.close()));

/** Black's second move of two, with the thinker watching from the first. */
async function second(engine: Engine, before: string, first: string, reply: string) {
  const chess = new Chess(), session = { chess, get history() { return chess.history({ verbose: true }); }, userToMove: true, setup: { color: "b" }, periods: [{ minutes: 5, increment: 0 }], tc: { minutes: 5, increment: 0 } } as unknown as Session;
  before.split(" ").forEach((m) => chess.move(m));
  const thinker = new Thinker(engine, session, { skills: everySkill(20), seed: 1 }, false);
  const ready = () => new Promise<void>((done) => { thinker.onReady = done; thinker.update(); });
  await ready(); chess.move(first); chess.move(reply); await ready();
  return thinker.current!;
}
it.concurrent("shows the second move of a mate in two at once, to anyone who found the first", async () => {
  const a = await second(engines[0]!, "e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1", "Qxe4+", "Be2");
  expect(a.moves.find((m) => m.uci === a.best)!.san).toBe("Nf3#");
  expect(a.followUp).toBe(true);
  const like = schedule(a, { skills: everySkill(20), seed: 1, budgetMinutes: 21 }).likings.find((l) => l.uci === a.best)!;
  expect(like.at).toBeLessThanOrEqual(1000);
}, 30_000);
it.concurrent("gives nothing away after a quiet move", async () => {
  expect((await second(engines[1]!, "e4 e5 Nf3", "Nc6", "Bc4")).followUp).toBeUndefined();
}, 30_000);
