import { beforeEach, describe, expect, it } from "vitest";
import { createRng } from "../chess/rng";
import { createWorld, decline, noteGames, qualifiers, recordResult, refreshCandidates, type EventId, type World } from "./cycle";
import { chooseField, olympiadTeams, pickField, userEligible } from "./fields";
import { addUser, chooseRival, createLeague, rankings } from "./league";
import type { LeaguePlayer } from "./types";

let world: World;
const you = (): LeaguePlayer => world.league.byId.get(0)!;
const rate = (classical: number, blitz = classical, rapid = classical) => { you().ratings = { classical, rapid, blitz }; };
const top = (n: number, from = 0) => rankings(world.league).filter((p) => p.id).slice(from, from + n).map((p) => p.id);
const win = (event: EventId, year: number, week: number, order = [0, ...top(11, 300)], info = {}) => { const { year: y, week: w } = world; Object.assign(world, { year, week }); recordResult(world, event, order, info); Object.assign(world, { year: y, week: w }); };
const elo = (id: number) => world.league.byId.get(id)!.ratings.classical, mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
beforeEach(() => {
  const league = createLeague(6, 2027);
  addUser(league, { id: 0, name: "You", country: "United States", colors: { main: "#000", accent: "#fff" }, style: "Positional", title: "", tempo: 1, birthYear: 2011, ratings: { classical: 1500, rapid: 1500, blitz: 1500 } });
  world = createWorld(league); world.year = 2028; world.week = 20;
});

it("fills every field to size with different players, and leaves you out unless you qualify", () => {
  const sizes: Partial<Record<EventId, number>> = { "tata-masters": 14, "tata-challengers": 14, norway: 6, "grand-swiss": 116, "world-cup": 206, candidates: 8, "world-championship": 2, "world-rapid": 230, "world-blitz": 230, "speed-chess": 16, "speed-qualifier": 200, "national-championship": 12, olympiad: 130, "club-night": 24, "local-open": 32, "state-championship": 40, "national-open": 100, "international-open": 200, "im-invitational": 10, "gm-invitational": 10 };
  for (const [event, n] of Object.entries(sizes) as [EventId, number][]) {
    const ids = chooseField(event, world, createRng(3));
    expect([event, ids.length, new Set(ids).size, ids.includes(0)]).toEqual([event, n, n, false]);
  }
});
it("fills a small country's events with guests of a similar strength", () => {
  for (const country of ["Japan", "South Korea", "Ireland"]) {
    expect(chooseField("national-championship", world, createRng(1), { country })).toHaveLength(12);
    expect(chooseField("state-championship", world, createRng(1), { country })).toHaveLength(40);
  }
  expect(olympiadTeams(world)).toHaveLength(26);
  expect(olympiadTeams(world).every((t) => t.ids.length === 5 && t.ids.every((id) => world.league.byId.get(id)!.country === t.country))).toBe(true);
});
it("always makes a norm possible in the invitationals", () => {
  for (const [event, average, own] of [["im-invitational", 2230, (p: LeaguePlayer) => p.title === "GM" || p.title === "IM"], ["gm-invitational", 2380, (p: LeaguePlayer) => p.title === "GM"]] as const) for (const country of ["United States", "Japan", "Russia"]) for (let s = 0; s < 15; s++) {
    Object.assign(you(), { country }); rate(2400);
    const foes = chooseField(event, world, createRng(s), { user: true }).filter((id) => id).map((id) => world.league.byId.get(id)!), from = new Map<string, number>();
    for (const p of foes) from.set(p.country, (from.get(p.country) ?? 0) + 1);
    expect(foes).toHaveLength(9);
    expect(mean(foes.map((p) => p.ratings.classical))).toBeGreaterThanOrEqual(average);
    expect(foes.filter(own).length).toBeGreaterThanOrEqual(3);
    expect(foes.filter((p) => ["GM", "IM", "FM"].includes(p.title)).length).toBeGreaterThanOrEqual(5);
    expect(from.size).toBeGreaterThanOrEqual(3);
    expect(from.get(country) ?? 0).toBeLessThanOrEqual(5);
    expect(Math.max(...from.values())).toBeLessThanOrEqual(6);
  }
});
it("keeps sections to their ratings and brings the rival along", () => {
  const r = chooseRival(world.league, createRng(1));
  const fields = Array.from({ length: 40 }, (_, s) => chooseField("local-open", world, createRng(s), { user: true }));
  expect(fields.every((f) => f.includes(0) && f.every((id) => elo(id) < 1800))).toBe(true);
  const met = fields.filter((f) => f.includes(r.id)).length;
  expect(met).toBeGreaterThan(12); expect(met).toBeLessThan(40);
  expect(chooseField("national-open", world, createRng(1), { section: "Open" }).every((id) => elo(id) >= 2000)).toBe(true);
});
it("follows the rules for the majors", () => {
  const champion = world.champions.classical!, [challengers, tata] = top(2, 200) as [number, number];
  win("tata-challengers", 2027, 4, [challengers, ...top(13, 400)]); win("tata-masters", 2028, 4, [tata, ...top(13)]);
  expect(chooseField("tata-masters", world, createRng(1)).slice(0, 2)).toEqual([challengers, champion]);
  expect(chooseField("tata-masters", world, createRng(1)).slice(2).every((id) => top(20).includes(id))).toBe(true);
  expect(chooseField("norway", world, createRng(1))).toEqual([champion, tata, ...top(8).filter((id) => id !== champion).slice(0, 4)]);
  for (const e of ["grand-swiss", "world-cup"] as const) expect(chooseField(e, world, createRng(1))).not.toContain(champion);
  expect(chooseField("tata-challengers", world, createRng(1)).every((id) => elo(id) >= 2550 && elo(id) <= 2680)).toBe(true);
});

describe("every way in works for the player", () => {
  const routes: [string, EventId, () => void, string][] = [
    ["Masters by winning the Challengers", "tata-masters", () => win("tata-challengers", 2027, 4), "Won last year's Challengers"],
    ["Challengers by winning an open", "tata-challengers", () => win("international-open", 2027, 41), "Won an international open"],
    ["Norway by winning Tata Steel", "norway", () => win("tata-masters", 2028, 4), "Won Tata Steel"],
    ["Norway by rating", "norway", () => rate(2850), "By rating"],
    ["Grand Swiss by rating", "grand-swiss", () => rate(2660), "Top 100 by rating"],
    ["Grand Swiss by winning an open", "grand-swiss", () => win("international-open", 2028, 18), "Won an international open or national championship"],
    ["Grand Swiss by winning the national championship", "grand-swiss", () => win("national-championship", 2027, 33, undefined, { country: "United States" }), "Won an international open or national championship"],
    ["World Cup by winning the national championship", "world-cup", () => win("national-championship", 2027, 33, undefined, { country: "United States" }), "National champion"],
    ["World Cup by rating", "world-cup", () => rate(2600), "By rating"],
    ["World Rapid by a rating in any speed", "world-rapid", () => rate(1500, 2560), "Rated 2550 or more"],
    ["World Blitz by winning the national championship", "world-blitz", () => win("national-championship", 2027, 33, undefined, { country: "United States" }), "National champion"],
    ["World Blitz by a medal", "world-blitz", () => win("world-blitz", 2027, 52, [...top(2, 9), 0, ...top(9, 50)]), "Medalist last year"],
    ["Speed Chess by blitz rating", "speed-chess", () => rate(1500, 2900), "Top blitz rating"],
    ["Speed Chess through the qualifier", "speed-chess", () => win("speed-qualifier", 2028, 49, [...top(7, 300), 0, ...top(20, 400)]), "Came through the qualifier"],
    ["Speed Chess as a finalist", "speed-chess", () => win("speed-chess", 2028, 6, [...top(1, 300), 0, ...top(14, 400)]), "Finalist last year"],
    ["National championship as state champion", "national-championship", () => win("state-championship", 2028, 16, undefined, { country: "United States", section: "Championship" }), "State champion"],
    ["National championship by rating", "national-championship", () => rate(2790), "Among the top players in United States"],
    ["Olympiad by rating", "olympiad", () => rate(2790), "One of the top five in United States"],
    ["The match by winning the Candidates", "world-championship", () => win("candidates", 2028, 15, [0, ...top(7, 2)]), "Won the Candidates"],
    ["The match as champion", "world-championship", () => { win("world-championship", 2027, 48, [0, 5]); win("candidates", 2028, 15, top(8, 2)); }, "World Champion"],
    ["The match when the challenger cannot play", "world-championship", () => { win("candidates", 2028, 15, [99999, 0, ...top(6, 2)]); }, "Next from the Candidates"],
  ];
  for (const [name, event, arrange, why] of routes) it(name, () => {
    expect(userEligible(event, world).ok).toBe(false);
    arrange();
    expect(userEligible(event, world)).toMatchObject({ ok: true, reason: why });
    expect(chooseField(event, world, createRng(8))).toContain(0);
    expect(chooseField(event, world, createRng(8), { user: false })).not.toContain(0);
    decline(world, event);
    expect(userEligible(event, world).ok).toBe(false);
    expect(chooseField(event, world, createRng(8))).not.toContain(0);
  });
  it("invitations by lottery come to someone who keeps qualifying for them", () => {
    let masters = 0, challengers = 0, swiss = 0;
    for (let y = 2028; y < 2068; y++) { world.year = y; rate(2770); if (userEligible("tata-masters", world).ok) masters++; rate(2620); if (userEligible("tata-challengers", world).ok) challengers++; rate(2500); if (userEligible("grand-swiss", world).ok) swiss++; }
    expect(masters).toBeGreaterThan(15); expect(masters).toBeLessThan(40);
    expect(challengers).toBeGreaterThan(0); expect(swiss).toBeLessThan(15);
  });
  it("an accepted invitation holds when ratings move", () => {
    const ids = chooseField("tata-masters", world, createRng(1), { user: true });
    expect(ids).toContain(0); expect(ids).toHaveLength(14);
  });
  it("opens go by rating and title", () => {
    expect([userEligible("international-open", world).ok, userEligible("im-invitational", world).ok, userEligible("gm-invitational", world).ok, userEligible("speed-qualifier", world).ok, userEligible("club-night", world).ok]).toEqual([false, false, false, false, true]);
    rate(2350); you().title = "FM";
    expect([userEligible("international-open", world).ok, userEligible("im-invitational", world).ok, userEligible("gm-invitational", world).ok, userEligible("speed-qualifier", world).ok]).toEqual([true, true, true, true]);
  });
});

describe("the Candidates", () => {
  const swiss = (order: number[]) => win("grand-swiss", 2027, 37, order), cup = (order: number[]) => win("world-cup", 2027, 48, order);
  const list = (mine: number) => { world.lists = [8, 9, 10, 11, 12, 1].map((month) => ({ year: month === 1 ? 2028 : 2027, month, top: [[0, mine], ...top(30, 1).map((id): [number, number] => [id, elo(id)])] })); };
  const mine = () => { refreshCandidates(world); return world.candidates.find((q) => q.id === 0)?.route; };
  it("takes you by the Grand Swiss, World Cup, Circuit and rating", () => {
    swiss([...top(1, 30), 0, ...top(20, 40)]); expect(mine()).toBe("Grand Swiss");
    world.honours = []; world.circuit = []; cup([...top(2, 30), 0, ...top(20, 40)]); expect(mine()).toBe("World Cup");
    world.honours = []; world.circuit = [{ id: 0, year: 2027, event: "norway", points: 90 }, { id: top(1, 9)[0]!, year: 2027, event: "norway", points: 100 }]; expect(mine()).toBe("Circuit");
    world.circuit = []; list(2850); expect(mine()).toBeUndefined();
    world.activity = [{ year: 2027, week: 20, games: 39 }]; expect(mine()).toBeUndefined();
    world.activity.push({ year: 2027, week: 30, games: 1 }); expect(mine()).toBe("Rating");
    expect(userEligible("candidates", world)).toMatchObject({ ok: true, via: "qualification" });
    noteGames(world, 3); expect(world.activity).toHaveLength(3);
    decline(world, "candidates"); expect(mine()).toBeUndefined();
  });
  it("passes on places won twice or by the champion, and always finds eight", () => {
    const champion = world.champions.classical!, order = top(20, 10);
    world.circuit = [];
    swiss([champion, ...order]); cup([order[0]!, champion, ...order.slice(1)]);
    world.circuit = [order[0]!, champion, order[8]!, order[9]!].map((id, i) => ({ id, year: 2027, event: "x", points: 100 - i }));
    list(1500);
    const q = qualifiers(world, 2028);
    expect(q.map((x) => x.id).slice(0, 7)).toEqual([order[0], order[1], order[2], order[3], order[4], order[8], order[9]]);
    expect(new Set(q.map((x) => x.id)).size).toBe(8);
    expect(pickField("candidates", world, createRng(1)).map((p) => p.id)).toEqual(q.map((x) => x.id));
  });
  it("takes one from each of the last two seasons later on", () => {
    world.year = 2030;
    world.circuit = [2028, 2029].flatMap((year, i) => top(3, 10 + i * 5).map((id, k) => ({ id, year, event: "x", points: 50 - k })));
    expect(qualifiers(world, 2030)).toEqual([{ id: top(1, 10)[0], route: "Circuit" }, { id: top(1, 15)[0], route: "Circuit" }]);
  });
});
