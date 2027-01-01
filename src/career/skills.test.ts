import { expect, it } from "vitest";
import { STYLES } from "../players/pool";
import { addPoints, applyAwards, bagHalfMoves, botOverall, botSkills, eventAwards, gameAwards, levelCost, newSkills, overall, restEnergy, roundEnergy, timeTroubleSlowdown, trainingDay, weekEnergy } from "./skills";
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
  const quiet = { speed: "classical" as const, moves: [{ share: 0.06, signals: [{ skill: "Tactics" as const, found: true }] }, { share: 0.05, signals: [{ skill: "Composure" as const, found: false }] }], timeTrouble: false };
  expect(gameAwards(quiet).map((a) => [a.skill, a.points])).toEqual([["Tactics", 5], ["Calculation", 1], ["Positional", 1], ["Composure", 1]]);
  const long = gameAwards({ speed: "classical", moves: Array(50).fill(quiet.moves[0]), timeTrouble: true, heldMustResult: true });
  expect(long.reduce((s, a) => s + a.points, 0)).toBe(42);
  expect(gameAwards({ ...quiet, moves: [] })).toEqual([]);
  // The clock and your nerves learn from every full game, and most from a long one.
  const full = (speed: "classical" | "rapid" | "blitz", more = {}) => gameAwards({ speed, moves: Array(25).fill({ share: 0, signals: [] }), timeTrouble: false, ...more }).map((a) => [a.skill, a.points]);
  expect(full("rapid", { steady: true })).toEqual([["Time management", 3], ["Composure", 2], ["Composure", 2]]);
  expect(full("blitz", { timeTrouble: true })).toEqual([["Composure", 1]]);
  expect([2, 5, 8].map((n) => eventAwards(n)[0]?.points)).toEqual([undefined, 5, 8]);
  expect(applyAwards(newSkills(), eventAwards(9)).levels.Stamina).toBe(21);
});
it("trains, and a coach doubles it", () => {
  expect(trainingDay("puzzles", { solved: [...Array(9).fill("Tactics"), "Endgame", "Endgame"] }).awards.map((a) => [a.skill, a.points])).toEqual([["Tactics", 27], ["Endgame", 3]]);
  expect(trainingDay("endgame", { coach: true })).toMatchObject({ awards: [{ skill: "Endgame", points: 30 }], cost: 200 });
  expect(trainingDay("famous").awards.reduce((s, a) => s + a.points, 0)).toBe(15);
  expect(trainingDay("rest", { coach: true, age: 40 })).toEqual({ awards: [], energy: 14, cost: 0 });
  expect(trainingDay("fitness", { coach: true })).toMatchObject({ awards: [{ skill: "Stamina", points: 30 }], energy: -5, cost: 200 });
  expect(trainingDay("drill", { solved: Array(12).fill("Tactics") }).awards.map((a) => [a.skill, a.points])).toEqual([["Time management", 7.5], ["Composure", 7.5]]);
  expect(trainingDay("drill").awards).toEqual([]);
});
it("costs energy and slows down", () => {
  expect([roundEnergy(0), roundEnergy(99), roundEnergy(0, "rapid"), roundEnergy(0, "blitz"), restEnergy(39), restEnergy(40), weekEnergy(39), weekEnergy(40)]).toEqual([6, 3, 4, 1.5, 20, 14, 12, 8]);
  expect([timeTroubleSlowdown(0, 9, 100), timeTroubleSlowdown(99, 9, 100), timeTroubleSlowdown(20, 10, 100)]).toEqual([2, 1, 1]);
  expect([bagHalfMoves(0), bagHalfMoves(99)]).toEqual([2, 8]);
});
