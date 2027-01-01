import { afterAll, beforeAll, expect, it } from "vitest";
import type { Engine } from "../bots/engine";
import { newSkills, applyAwards, trainingDay } from "../career/skills";
import { loadBookFile } from "../cli/loadBook";
import { nodeEngine } from "../cli/nodeEngine";
import { afterGame, type FinishedGame } from "./afterGame";
import { EMPTY_BAG } from "./bag";
import { everySkill } from "./thinker";

let engine: Engine;
beforeAll(async () => { loadBookFile(); engine = nodeEngine(); await engine.start(); });
afterAll(() => engine.close());

// The Blackburne Shilling Gambit. Black has 7...Nf3 mate and takes a pawn with check instead.
const moves = "e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nxc2+ Qxc2 Qxc2".split(" ");
const game = (spentMs: number): FinishedGame => ({
  moves, color: "b", speed: "classical", from: "Club night, round 2", today: 12,
  times: moves.flatMap((_, ply) => (ply % 2 === 0 ? [] : [{ ply, spentMs: ply === 13 ? spentMs : 5000, clockMs: 3_000_000 }])),
  insight: { skills: everySkill(60), seed: 4, startMs: 3_600_000, budgetMinutes: 80, elo: 1500 },
});
it.each([400, 1200, 6000])("%i ms a move: turns a tactic missed in a real game into a puzzle that raises Tactics", async (ms) => {
  const r = (await afterGame(engine, game(5000), { bag: () => EMPTY_BAG, ms }))!;
  const missed = r.puzzles.find((p) => p.played === "Nxc2+")!;
  expect(missed.best).toBe("Nf3#");
  expect(missed.skill).toBe("Tactics");
  expect(missed.from).toBe("Club night, round 2");
  // Not always a turning point: the move played wins the queen, so the result was hardly in doubt.
  expect(r.review.walkedPast.map((x) => [x.played, x.best])).toContainEqual(["Nxc2+", "Nf3#"]);
  expect(r.review.clock.moves.length).toBe(8);
  const before = newSkills(), after = applyAwards(before, trainingDay("puzzles", { solved: [missed.skill, missed.skill, missed.skill, missed.skill] }).awards);
  expect(after.levels.Tactics).toBeGreaterThan(before.levels.Tactics);
}, 60_000);
it("says how long you kept thinking once there was nothing more to see", async () => {
  const quick = (await afterGame(engine, game(5000), { bag: () => EMPTY_BAG, ms: 400 }))!, slow = (await afterGame(engine, game(3_000_000), { bag: () => EMPTY_BAG, ms: 400 }))!;
  expect(slow.review.clock.wastedMs).toBeGreaterThan(quick.review.clock.wastedMs + 600_000);
  expect(slow.awards.some((a) => a.why === "Long think")).toBe(true);
}, 60_000);
