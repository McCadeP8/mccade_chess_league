import { expect, it } from "vitest";
import { createRng } from "../chess/rng";
import { calendarFor, circuitPoints, circuitStandings, createWorld, eventsIn, nextWeek, packWorld, recordResult, resultOf, runWeek, simulated, unpackWorld, type EventId } from "./cycle";
import { createLeague, rankings } from "./league";

const weeksOf = (event: EventId, year: number) => calendarFor(year).filter((e) => e.event === event).map((e) => e.week);
it("puts the majors where the cycle has them, with something to enter every week", () => {
  for (const event of ["grand-swiss", "world-cup"] as const) expect([weeksOf(event, 2027).length, weeksOf(event, 2028).length, weeksOf(event, 2029).length]).toEqual([1, 0, 1]);
  for (const event of ["candidates", "olympiad", "world-championship"] as const) expect([weeksOf(event, 2027).length, weeksOf(event, 2028).length]).toEqual([0, 1]);
  for (let w = 1; w <= 52; w++) expect(eventsIn(2027, w).some((e) => e.event === "club-night")).toBe(true);
  expect(calendarFor(2028).every((e) => e.week + e.weeks - 1 <= 52)).toBe(true);
  expect(new Set(calendarFor(2027).map((e) => e.key)).size).toBe(calendarFor(2027).length);
});
it("works out Circuit points and counts the best five", () => {
  const field = [2800, 2780, 2760, 2740, 2720, 2700, 2700, 2640, 2400];
  // The top eight average 2730: half of 230 is 115.
  expect([1, 2, 3, 4, 5, 6, 8, 9].map((p) => circuitPoints(field, p))).toEqual([115, 92, 74.8, 57.5, 46, 28.8, 28.8, 0]);
  expect(circuitPoints([2400, 2300, 2200], 1)).toBe(0);
  const world = createWorld(createLeague(1, 2027));
  world.circuit = [10, 20, 30, 40, 50, 60].map((points) => ({ id: 5, year: 2027, event: "x", points }));
  expect(circuitStandings(world, 2027)).toEqual([{ id: 5, points: 200, events: 6 }]);
});
it("crowns, defends and passes on titles, and notices a triple crown", () => {
  const world = createWorld(createLeague(1, 2027)), first = world.champions.classical!, [, b] = rankings(world.league).map((p) => p.id) as [number, number];
  world.year = 2028; world.week = 48;
  recordResult(world, "world-championship", [first, b]);
  expect(world.reigns).toMatchObject([{ id: first, defences: 1 }]);
  recordResult(world, "world-championship", [b, first]);
  expect(world.reigns).toMatchObject([{ id: first, to: { year: 2028, week: 48 } }, { id: b, defences: 0 }]);
  recordResult(world, "world-rapid", [b, first]);
  expect(world.tripleCrowns).toEqual([]);
  expect(recordResult(world, "world-blitz", [b, first]).some((n) => /triple crown/.test(n.text))).toBe(true);
  expect(world.tripleCrowns).toEqual([{ id: b, year: 2028, week: 48 }]);
});
it("plays whole cycles: eight Candidates, one champion, and a save that comes back the same", () => {
  for (let seed = 1; seed <= 3; seed++) {
    let world = createWorld(createLeague(seed, 2027));
    const rng = createRng(seed), play = simulated(rng);
    for (let i = 0; i < 104; i++) {
      runWeek(world, play, rng); nextWeek(world, rng);
      if (i === 60) { const saved = JSON.stringify(packWorld(world)), back = unpackWorld(JSON.parse(saved)); expect(back).toEqual(world); world = back; }
    }
    expect(new Set(resultOf(world, "candidates", 2028)!.placings).size).toBe(8);
    expect(world.honours.filter((h) => h.event === "world-championship").map((h) => h.placings[0])).toEqual([world.champions.classical]);
    expect(world.reigns.filter((r) => r.speed === "classical" && !r.to)).toHaveLength(1);
    expect(Object.keys(world.national)).toHaveLength(26);
    expect(resultOf(world, "olympiad", 2028)!.placings).toHaveLength(5);
    expect(resultOf(world, "speed-chess", 2028)).toBeDefined();
  }
}, 60_000);
