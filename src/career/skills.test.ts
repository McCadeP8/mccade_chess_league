import { expect, it } from "vitest";
import { STYLES } from "../players/pool";
import { addPoints, applyAwards, bagHalfMoves, botOverall, botSkills, energySlowdown, eventAwards, gameAwards, levelCost, newSkills, overall, restEnergy, roundEnergy, timeTroubleSlowdown, trainingDay } from "./skills";
import { SKILLS } from "./types";

it("levels up for 8 points at 20 and 69 at 98, and stops at 99", () => {
  expect(Math.round(levelCost(20))).toBe(8);
  expect(Math.round(levelCost(98))).toBe(69);
  const s = addPoints(newSkills(), "Tactics", levelCost(20) + 1);
  expect([s.levels.Tactics, Math.round(s.progress.Tactics * 1e6) / 1e6, s.levels.Endgame]).toEqual([21, 1, 20]);
  const top = addPoints(s, "Tactics", 1e6);
  expect([top.levels.Tactics, top.progress.Tactics]).toEqual([99, 0]);
  expect(overall(newSkills().levels)).toBe(20);
});
it("gives other players skills that match their rating", () => {
  expect([800, 1800, 2800].map(botOverall)).toEqual([40, 70, 99]);
  for (const style of STYLES) for (let id = 1; id < 60; id++) {
    const classical = 800 + ((id * 137) % 2001), skills = botSkills({ id, style, ratings: { classical } });
    expect(overall(skills)).toBe(botOverall(classical));
    for (const s of SKILLS) { expect(skills[s]).toBeGreaterThanOrEqual(1); expect(skills[s]).toBeLessThanOrEqual(99); }
  }
  const at = (id: number, style: (typeof STYLES)[number]) => botSkills({ id, style, ratings: { classical: 2500 } });
  expect(at(5, "Grinder")).toEqual(at(5, "Grinder"));
  expect(at(5, "Grinder")).not.toEqual(at(6, "Grinder"));
  expect(at(5, "Grinder").Endgame).toBeGreaterThan(at(5, "Tactician").Endgame);
});
it("awards points for a game, at most 30 for signals and thinking", () => {
  const quiet = { classical: true, moves: [{ share: 0.06, signals: [{ skill: "Tactics" as const, found: true }] }, { share: 0.05, signals: [{ skill: "Composure" as const, found: false }] }], timeTrouble: false };
  expect(gameAwards(quiet).map((a) => [a.skill, a.points])).toEqual([["Tactics", 5], ["Calculation", 1], ["Positional", 1], ["Composure", 1], ["Time management", 5]]);
  const long = gameAwards({ classical: true, moves: Array(50).fill(quiet.moves[0]), timeTrouble: true, heldMustResult: true });
  expect(long.reduce((s, a) => s + a.points, 0)).toBe(40);
  expect(gameAwards({ ...quiet, moves: [], classical: false })).toEqual([]);
  expect(eventAwards(8)).toEqual([]);
  expect(applyAwards(newSkills(), eventAwards(9)).levels.Stamina).toBe(21);
});
it("trains, and a coach doubles it", () => {
  expect(trainingDay("puzzles", { solved: [...Array(9).fill("Tactics"), "Endgame", "Endgame"] }).awards.map((a) => [a.skill, a.points])).toEqual([["Tactics", 27], ["Endgame", 3]]);
  expect(trainingDay("endgame", { coach: true })).toMatchObject({ awards: [{ skill: "Endgame", points: 30 }], cost: 200 });
  expect(trainingDay("famous").awards.reduce((s, a) => s + a.points, 0)).toBe(15);
  expect(trainingDay("rest", { coach: true, age: 40 })).toEqual({ awards: [], energy: 10, cost: 0 });
});
it("costs energy and slows down", () => {
  expect([roundEnergy(0), roundEnergy(99), restEnergy(39), restEnergy(40)]).toEqual([4, 2, 15, 10]);
  expect([100, 50, 25, 0].map(energySlowdown)).toEqual([1, 1, 1.25, 1.5]);
  expect([timeTroubleSlowdown(0, 9, 100), timeTroubleSlowdown(99, 9, 100), timeTroubleSlowdown(20, 10, 100)]).toEqual([2, 1, 1]);
  expect([bagHalfMoves(0), bagHalfMoves(99)]).toEqual([2, 8]);
});
