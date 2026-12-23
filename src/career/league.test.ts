import { expect, it } from "vitest";
import { createRng } from "../chess/rng";
import type { GameLog } from "../tournament/types";
import { addUser, ageIn, applyRated, chooseRival, createLeague, december, milestones, monthly, packLeague, rankings, recordHeadToHead, removePlayers, rivals, unpackLeague, upsets, type League } from "./league";
import type { LeaguePlayer } from "./types";

const you = (elo: number, country = "United States"): LeaguePlayer => ({ id: 0, name: "You", country, colors: { main: "#000", accent: "#fff" }, style: "Positional", title: "", tempo: 1, birthYear: 2011, ratings: { classical: elo, rapid: elo, blitz: elo } });
const count = (l: League, elo: number) => l.players.filter((p) => p.id && p.ratings.classical >= elo).length, gms = (l: League) => l.players.filter((p) => p.title === "GM").length;
const game = (white: number, black: number, score: 0 | 0.5 | 1, more: Partial<GameLog> = {}): GameLog => ({ round: 1, white, black, score, tc: "wc", speed: "classical", kind: "main", ...more });

it("starts with ages 10 to 75, the same for the same seed", () => {
  const l = createLeague(4, 2027), ages = l.players.map((p) => ageIn(p, 2027));
  expect([Math.min(...ages), Math.max(...ages)]).toEqual([10, 75]);
  expect(createLeague(4, 2027).players).toEqual(l.players);
  expect(createLeague(5, 2027).players).not.toEqual(l.players);
});
it("keeps its size, its shape and its grandmasters over ten years, and saves small", () => {
  const l = createLeague(9, 2027), rng = createRng(9), start = { gms: gms(l), strong: count(l, 2300) };
  addUser(l, you(1500)); chooseRival(l, rng);
  for (let year = 2027; year < 2037; year++) {
    for (let m = 0; m < 12; m++) {
      monthly(l, { year, week: 1 + m * 4 }, rng);
      const top = count(l, 2700);
      if (top < 20 || top > 45) throw new Error(`${top} above 2700 in ${year}`);
    }
    const { retired, joined } = december(l, year, rng);
    expect(retired.length).toBeGreaterThan(20);
    expect(retired.every((p) => ageIn(p, year) > 60) && joined.every((p) => ageIn(p, year) >= 13 && ageIn(p, year) <= 19)).toBe(true);
    expect(l.players).toHaveLength(10_001);
    expect(new Set(l.players.map((p) => p.name)).size).toBe(10_001);
    expect(Math.abs(gms(l) / start.gms - 1)).toBeLessThan(0.15);
  }
  expect(Math.abs(count(l, 2300) / start.strong - 1)).toBeLessThan(0.1);
  expect(l.byId.get(0)!.ratings.classical).toBe(1500);
  const text = JSON.stringify(packLeague(l));
  expect(text.length).toBeLessThan(400 * 1024);
  expect(unpackLeague(JSON.parse(text))).toEqual(l);
}, 60_000);
it("finds a rival of your country, strength and age, even where nobody fits, who follows you up to 2750", () => {
  for (const [elo, country] of [[1500, "United States"], [820, "Japan"], [2200, "South Korea"]] as const) {
    const l = createLeague(2, 2027), rng = createRng(1);
    addUser(l, you(elo, country));
    const r = chooseRival(l, rng);
    expect(r.country).toBe(country);
    expect(Math.abs(r.ratings.classical - elo)).toBeLessThanOrEqual(50);
    expect(Math.abs(r.birthYear - 2011)).toBeLessThanOrEqual(2);
    expect(unpackLeague(JSON.parse(JSON.stringify(packLeague(l))))).toEqual(l);
    for (const [goal, near] of [[elo + 300, elo + 300], [2850, 2750]] as const) {
      l.byId.get(0)!.ratings = { classical: goal, rapid: goal, blitz: goal };
      for (let m = 0; m < 24; m++) monthly(l, { year: 2027, week: 10 }, rng);
      expect(Math.abs(l.byId.get(r.id)!.ratings.classical - near)).toBeLessThan(80);
      expect(l.byId.get(r.id)!.ratings.classical).toBeLessThanOrEqual(2751);
    }
  }
});
it("rates everyone but you, from the ratings at the start, and not armageddon", () => {
  const l = createLeague(3, 2027), [a, b] = rankings(l) as [LeaguePlayer, LeaguePlayer];
  addUser(l, you(2700));
  a.ratings = { classical: 2700, rapid: 2700, blitz: 2700 }; b.ratings = { classical: 2700, rapid: 2700, blitz: 2700 };
  applyRated(l, [game(a.id, b.id, 1), game(a.id, b.id, 1), game(a.id, 0, 0.5), game(b.id, a.id, 1, { armageddon: true }), game(a.id, b.id, 0, { speed: "blitz" })], 2027);
  expect([a.ratings, b.ratings]).toEqual([{ classical: 2710, rapid: 2700, blitz: 2690 }, { classical: 2690, rapid: 2700, blitz: 2710 }]);
  expect(l.byId.get(0)!.ratings.classical).toBe(2700);
});
it("calls a close score over four games a rivalry", () => {
  const l = createLeague(3, 2027);
  addUser(l, you(1500));
  recordHeadToHead(l, [game(0, 7, 1), game(7, 0, 1), game(0, 7, 0.5), game(0, 8, 1), game(0, 8, 1), game(8, 0, 0), game(8, 0, 0)]);
  expect(rivals(l)).toEqual([]);
  recordHeadToHead(l, [game(7, 0, 0)]);
  expect(rivals(l)).toEqual([{ id: 7, first: false, record: { wins: 2, draws: 1, losses: 1 } }]);
  removePlayers(l, new Set([7]));
  expect(l.byId.has(7)).toBe(false);
});
it("writes up upsets and your milestones", () => {
  const l = createLeague(3, 2027), list = rankings(l), [best, weak] = [list[0]!, list[1000]!], date = { year: 2027, week: 9 };
  expect(upsets(l, [game(weak.id, best.id, 1), game(best.id, list[1]!.id, 0), game(best.id, weak.id, 0.5)], "Tata", date).map((n) => n.players)).toEqual([[weak.id, best.id]]);
  const say = (elo: number, before: number, best: number, was: number, rank: number) => milestones(you(elo), { elo: before, best, rank: was }, rank, date).map((n) => n.text);
  expect(say(2012, 1990, 1995, 1200, 990)).toEqual(["You passes 2000 for the first time", "You enters the world top 1000"]);
  expect(say(2012, 1990, 2005, 900, 890)).toEqual([]);
});
