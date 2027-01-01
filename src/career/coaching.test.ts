import { beforeAll, expect, it } from "vitest";
import { loadBookFile } from "../cli/loadBook";
import { createRng } from "../chess/rng";
import { EVERYTHING, newCareer, playGame, playOut, playWeek, TESTER, type Robot } from "./autoplay";
import { Career } from "./career";
import { adviseDay, climb, coachHeard, coachQuiet, coachSays, guideTo, levelUp, nextMark, SKILL_GUIDE } from "./coaching";
import { ACTIVITIES, TOO_TIRED } from "./skills";
import { SKILLS, type Puzzle } from "./types";

const robot: Robot = { strength: () => 1500, likes: EVERYTHING, games: 40, train: true };
const puzzle = (n: number, due = 0): Puzzle => ({ id: `p${n}`, fen: "", best: "e4", also: [], line: [], skill: "Tactics", played: "a3", loss: 200, from: "", due, solved: 0 });
beforeAll(loadBookFile);

it("explains every skill, and each explanation gets better with the level", () => {
  expect(SKILL_GUIDE.map((g) => g.skill)).toEqual([...SKILLS]);
  for (const g of SKILL_GUIDE) { expect(g.at(20)).not.toBe(g.at(90)); expect(ACTIVITIES).toContain(g.train); }
  expect(guideTo("Time management").at(99)).toBe("0%");
  expect(levelUp("Tactics", 20, 60)).toMatch(/signalled after: \d+ s \(was \d+ s\)/);
  expect(levelUp("Openings", 20, 21)).toBeNull();
  expect([20, 40, 74, 95, 99].map(nextMark)).toEqual([40, 60, 75, 99, 99]);
});
it("says one thing for each game, a lesson only once, and nothing when asked to be quiet", () => {
  const c = Career.create(TESTER, 5), rng = createRng(2), heard: string[] = [];
  const first = coachSays(c)!;
  expect(first.id).toBe("placement");
  coachHeard(c, first.id);
  expect(coachSays(c)).toBeNull();
  for (let i = 0; i < 90; i++) {
    const t = c.turn();
    if (t?.kind === "game") c.finishGame({ score: playGame(c, 1500, rng), how: "checkmate", moves: ["e4", "e5"] });
    else if (c.data.phase === "week") { const o = c.options().find((x) => x.entry.event === "club-night" && x.eligible.ok); if (o && o.affordable && c.days === 6 && !c.data.busyWeek) c.enter(o.entry.key); else { c.advance(); delete c.data.busyWeek; } }
    const n = coachSays(c);
    if (n) { expect(n.text.join(" ")).not.toMatch(/undefined|NaN|null/); heard.push(n.id); coachHeard(c, n.id); expect(coachSays(c)).toBeNull(); }
  }
  expect(heard[0]).toBe("loop");
  for (const id of ["energy", "rating", "quiet", "money"]) expect(heard.filter((h) => h === id)).toHaveLength(1);
  expect(new Set(heard).size).toBe(heard.length);
  c.data.coach = { seen: [] };
  expect(coachSays(c)).not.toBeNull();
  coachQuiet(c, true);
  expect(coachSays(c)).toBeNull();
  // It is part of the save, and a save from before it has none.
  expect(Career.unpack(c.pack()).data.coach?.off).toBe(true);
});
it("advises rest when tired, puzzles when they are due, and the weakest skill otherwise", () => {
  const { career: c } = newCareer(7, robot);
  expect(adviseDay(c)!.activity).not.toBe("rest");
  c.data.puzzles = [1, 2, 3, 4].map((n) => puzzle(n, c.today));
  expect(adviseDay(c)!.activity).toBe("puzzles");
  c.data.puzzles = [];
  const at = (low: (typeof SKILLS)[number]) => { c.data.skills = { ...c.data.skills, levels: Object.fromEntries(SKILLS.map((s) => [s, s === low ? 20 : 50])) as typeof c.data.skills.levels }; return adviseDay(c)!.activity; };
  expect([at("Stamina"), at("Endgame"), at("Openings")]).toEqual(["fitness", "endgame", "opening"]);
  // A drill needs positions, so without any it looks further.
  expect(at("Composure")).not.toBe("drill");
  c.data.puzzles = [1, 2, 3].map((n) => puzzle(n, c.today + 9));
  expect(at("Composure")).toBe("drill");
  c.data.energy = TOO_TIRED - 1;
  expect(adviseDay(c)!.activity).toBe("rest");
  expect(c.blocked("fitness")).toMatch(/too tired/);
  expect(c.blocked("rest")).toBeNull();
});
it("uses energy in every kind of game, gets some back each week, and raises the quiet skills in club nights", () => {
  const { career: c, rng } = newCareer(11, robot), was = c.data.skills.levels.Stamina, have = c.data.skills.progress.Stamina;
  c.enter(c.options().find((o) => o.entry.event === "club-night")!.entry.key);
  const { game } = c.finishGame({ score: 1, how: "checkmate", moves: ["e4", "e5"] });
  expect(game.energy![0]).toBe(100);
  expect(game.energy![1]).toBeLessThan(97);
  expect(c.data.games[0]!.energy).toEqual(game.energy);
  playOut(c, robot, rng);
  expect(c.data.energy).toBeLessThan(90);
  expect(c.data.skills.levels.Stamina * 100 + c.data.skills.progress.Stamina).toBeGreaterThan(was * 100 + have);
  const low = (c.data.energy = 40);
  c.train("fitness");
  expect(c.data.energy).toBe(low - 5);
  c.advance();
  expect(c.data.energy).toBe(low - 5 + 12);
});
it("keeps a busy career going on about one rest day a week", () => {
  const { career: c, rng } = newCareer(13, robot), energy: number[] = [];
  for (let i = 0; i < 40; i++) { playWeek(c, robot, rng); energy.push(c.data.energy); }
  expect(Math.min(...energy)).toBeGreaterThan(20);
  const t = c.data.training!.days, all = Object.values(t).reduce((a, b) => a + b, 0);
  expect(t.rest! / all).toBeGreaterThan(0.05);
  expect(t.rest! / all).toBeLessThan(0.3);
  expect(climb(c)!.part).toBeGreaterThanOrEqual(0);
});
