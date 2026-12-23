import { expect, it } from "vitest";
import { createRng } from "../chess/rng";
import { createWorld, nextWeek, packWorld, recordResult, runWeek, simulated, unpackWorld } from "./cycle";
import { chooseField } from "./fields";
import { addUser, chooseRival, createLeague, recordHeadToHead } from "./league";
import { bestGames, records, retire, styleOf, trophyCase, type CareerGame } from "./legacy";
import type { LeaguePlayer } from "./types";

const you = (elo: number, birthYear = 2005): LeaguePlayer => ({ id: 0, name: "Ada You", country: "Japan", colors: { main: "#000", accent: "#fff" }, style: "Positional", title: "GM", tempo: 1, birthYear, ratings: { classical: elo, rapid: elo, blitz: elo } });
const game = (more: Partial<CareerGame>): CareerGame => ({ year: 2028, week: 3, event: "tata-masters", opponent: 4, opponentName: "X", opponentElo: 2700, score: 1, speed: "classical", ...more });

it("picks the best wins and a style from the games", () => {
  const big = game({ opponentElo: 2790 });
  expect(bestGames([game({}), big, game({ opponentElo: 2850, speed: "blitz" }), game({ opponentElo: 2800, score: 0.5 })])).toEqual([big, game({}), game({ opponentElo: 2850, speed: "blitz" })]);
  // An ordinary game: one own move in four captures and one in sixteen checks.
  const plain = (moves: number, every = 4, mark = "Bxf7") => Array.from({ length: moves * 2 }, (_, i) => ((i >> 1) % every === 0 ? mark : (i >> 1) % 16 === 1 ? "Qh5+" : (i >> 1) % 4 === 0 ? "Bxf7" : "Nf3"));
  const of = (moves: string[], more: Partial<CareerGame> = {}) => styleOf([game({ moves, color: "w", timeUsed: 0.7, score: 0, ...more })]);
  expect(of(plain(40, 5, "Qh5+"))).toBe("Attacker");
  expect(of(plain(40, 2))).toBe("Tactician");
  expect(of(plain(70))).toBe("Grinder");
  expect(of(plain(40), { score: 0.5 })).toBe("Solid");
  expect(of(plain(40), { timeUsed: 0.1 })).toBe("Trickster");
  expect(of(Array<string>(80).fill("Nf3"))).toBe("Positional");
  expect(styleOf([])).toBe("Positional");
});
it("retires a champion into the league, and a new career starts in the same world", () => {
  const league = createLeague(8, 2027), world = createWorld(league), rng = createRng(8), first = world.champions.classical!;
  addUser(league, you(2890)); chooseRival(league, rng);
  world.year = 2028; world.week = 48;
  recordResult(world, "world-championship", [0, first]);
  world.week = 52; world.peak = { id: 0, elo: 2890, year: 2028, week: 40 };
  recordResult(world, "world-rapid", [0, first, 7]); recordResult(world, "world-blitz", [0, first, 7]);
  recordHeadToHead(league, [1, 0, 0.5, 0.5].map((score) => ({ round: 1, white: 0, black: first, score: score as 0 | 0.5 | 1, tc: "wc", speed: "classical", kind: "main" })));
  const r = records(world);
  expect([r.youngestChampion, r.peak.id, r.beatsRealPeak, r.tripleCrowns[0]?.value]).toEqual([{ id: 0, name: "Ada You", value: 23 }, 0, true, 1]);
  expect(trophyCase(world, 0)).toHaveLength(3);
  const { character, summary, hall } = retire(world, { start: { year: 2027, week: 1 }, startElo: 1500, peakElo: 2890, titles: [], games: [game({}), game({ score: 0 })] });
  expect(summary.results.classical).toEqual({ wins: 1, draws: 0, losses: 1 });
  expect(summary.rivals.map((x) => x.id)).toContain(first);
  expect(hall.highlights.slice(0, 3)).toEqual(["World Champion", "World Rapid Champion", "World Blitz Champion"]);
  expect(character).toMatchObject({ legacy: true, name: "Ada You", title: "GM", ratings: { classical: 2890 } });
  expect([world.champions.classical, world.peak.id, world.reigns.at(-1)!.id]).toEqual([character.id, character.id, character.id]);
  expect(JSON.stringify(packWorld(world).honours)).not.toMatch(/\[0[,\]]/);
  expect(league.players).toHaveLength(10_000);

  addUser(league, { ...you(1400, 2012), name: "Next You" }); chooseRival(league, rng);
  expect(chooseField("norway", world, rng)).toContain(character.id);
  const play = simulated(rng);
  for (let i = 0; i < 30; i++) { runWeek(world, play, rng); nextWeek(world, rng); }
  expect(league.players).toHaveLength(10_001);
  expect(league.byId.get(character.id)!.legacy).toBe(true);
  expect(unpackWorld(JSON.parse(JSON.stringify(packWorld(world))))).toEqual(world);
}, 30_000);
