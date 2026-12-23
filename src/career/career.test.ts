import { expect, it } from "vitest";
import { createRng } from "../chess/rng";
import { EVERYTHING, newCareer, playOut, playWeek, TESTER, type Robot } from "./autoplay";
import { Career, type EventSummary } from "./career";
import { others } from "./league";

const robot = (strength: number, more: Partial<Robot> = {}): Robot => ({ strength: () => strength, likes: EVERYTHING, games: 45, train: true, ...more });

it("goes from placement through a club night and a local open", () => {
  const { career: c, rng } = newCareer(3, robot(1450));
  expect(c.data.placement).toHaveLength(5);
  expect(c.me.ratings.classical).toBeGreaterThan(900);
  expect(c.world.league.rival).not.toBeNull();
  const open = c.options().find((o) => o.entry.event === "local-open")!;
  c.enter(open.entry.key);
  expect(c.data.money).toBe(460);
  const s = playOut(c, robot(1450), rng)!;
  expect(s.games).toBe(5);
  expect(c.data.phase).toBe("week");
  expect(c.options()).toEqual([]);
  c.train("rest");
  c.advance();
  expect(c.world.week).toBe(2);
  c.enter(c.options().find((o) => o.entry.event === "club-night")!.entry.key);
  expect(playOut(c, robot(1450), rng)!.games).toBe(4);
});
it("saves and loads in the middle of an event without changing what follows", () => {
  const { career: a } = newCareer(8, robot(1500));
  a.enter(a.options().find((o) => o.entry.event === "local-open")!.entry.key);
  a.finishGame({ score: 1, how: "checkmate", moves: ["e4", "e5"] });
  const b = Career.unpack(JSON.parse(JSON.stringify(a.pack())));
  expect(b.turn()).toEqual(a.turn());
  const x = playOut(a, robot(1500), createRng(5)), y = playOut(b, robot(1500), createRng(5));
  expect(y).toEqual(x);
  a.advance(); b.advance();
  expect(JSON.parse(JSON.stringify(b.pack()))).toEqual(JSON.parse(JSON.stringify(a.pack())));
});
it("has no time for a club night in the last week of a long event", () => {
  const { career: c, rng } = newCareer(21, robot(1700));
  c.data.money = 5000;
  for (let n = 0; n < 60; n++) {
    const open = c.options().find((o) => o.entry.event === "national-open");
    if (!open) { c.advance(); continue; }
    const week = c.world.week;
    c.enter(open.entry.key); playOut(c, robot(1700), rng);
    expect(c.world.week).toBe(week + open.entry.weeks - 1);
    expect(c.options()).toEqual([]);
    c.advance();
    expect(c.options().length).toBeGreaterThan(0);
    return;
  }
  throw new Error("There was no national open");
});
it("placement cannot award a title", () => {
  const { career: c } = newCareer(5, robot(3200));
  expect(c.me.ratings.classical).toBe(2200);
  expect(c.me.title).toBe("");
});
it("takes a prodigy through two whole cycles, and into the next generation", () => {
  const seen: EventSummary[] = [], { career: c, rng } = newCareer(11, robot(2900));
  while (c.world.year < 2031) playWeek(c, robot(2900), rng, (s) => seen.push(s));
  expect(c.me.title).toBe("GM");
  expect(c.data.titles.map((t) => t.title)).toEqual(["NM", "IM", "GM"]);
  expect(others(c.world.league)).toHaveLength(10_000);
  expect(new Set(seen.map((s) => s.event)).size).toBeGreaterThan(8);
  expect(c.world.honours.filter((h) => h.event === "candidates")).toHaveLength(2);
  expect(c.world.honours.filter((h) => h.event === "speed-chess")).toHaveLength(3);
  const summary = c.retire();
  expect(summary.peakElo).toBeGreaterThan(2600);
  const heir = c.successor({ ...TESTER, name: "Next One" }, 77);
  playOut(heir, robot(1500), rng);
  expect(heir.world.league.players.filter((p) => p.legacy)).toHaveLength(1);
  expect(others(heir.world.league)).toHaveLength(10_000);
  playWeek(heir, robot(1500), rng);
}, 120_000);
