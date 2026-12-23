/**
 * Runs the living league without a player and checks it stays real:
 *   npm exec tsx src/cli/leagueSim.ts [years] [seed]          every event played in full, a report each December
 *   npm exec tsx src/cli/leagueSim.ts cycles [count] [seed]   two-year cycles in new leagues: eight Candidates, one champion
 */
import { createRng } from "../chess/rng";
import { createWorld, nextWeek, packWorld, personIn, resultOf, runWeek, simulated, type World } from "../career/cycle";
import { ageIn, createLeague, rankings } from "../career/league";
import { records } from "../career/legacy";

const [mode, ...rest] = process.argv.slice(2), cycles = mode === "cycles", count = Number((cycles ? rest[0] : mode) ?? (cycles ? 100 : 10)), seed = Number((cycles ? rest[1] : rest[0]) ?? 1);
const who = (w: World, id: number | null | undefined) => (id === null || id === undefined ? "nobody" : personIn(w, id)?.name ?? `#${id}`);
let slowest = 0, spent = 0, months = 0;
/** One world for some years, looking at it each week once its events are over. */
function live(s: number, years: number, look: (w: World) => void): World {
  const world = createWorld(createLeague(s, 2027)), rng = createRng(s), play = simulated(rng);
  let start = performance.now();
  for (let y = 0; y < years; y++) for (let w = 0; w < 52; w++) {
    runWeek(world, play, rng);
    look(world);
    if (nextWeek(world, rng).newMonth) { const ms = performance.now() - start; slowest = Math.max(slowest, ms); spent += ms; months++; start = performance.now(); }
  }
  return world;
}
if (cycles) {
  let good = 0, changed = 0;
  const routes: Record<string, number> = {};
  for (let i = 0; i < count; i++) {
    let before: number | null = null, qualified = "";
    const world = live(seed + i, 2, (w) => {
      if (w.year !== 2028 || w.week !== 12) return;
      before = w.champions.classical; qualified = w.candidates.map((q) => q.route).sort().join(", ");
    });
    const eight = resultOf(world, "candidates", 2028)?.placings ?? [], titles = world.honours.filter((h) => h.event === "world-championship"), now = world.champions.classical;
    if (new Set(eight).size === 8 && !eight.includes(before!) && titles.length === 1 && titles[0]!.placings[0] === now && world.reigns.filter((r) => r.speed === "classical" && !r.to).length === 1) good++;
    else console.log(`Seed ${seed + i} went wrong: ${new Set(eight).size} Candidates, ${titles.length} title matches`);
    if (before !== now) changed++;
    routes[qualified] = (routes[qualified] ?? 0) + 1;
  }
  console.log(`${good} of ${count} cycles gave eight different Candidates and one champion; the title changed hands in ${changed}. Places by route:`, routes);
} else {
  const world = live(seed, count, (w) => {
    if (w.week !== 52) return;
    const list = rankings(w.league), over = (n: number) => list.filter((p) => p.ratings.classical >= n).length, gms = list.filter((p) => p.title === "GM").length, top = list.slice(0, 10).map((p) => p.ratings.classical);
    console.log(`${w.year}: 2700+ ${over(2700)}, 2600+ ${over(2600)}, 2500+ ${over(2500)}, 2300+ ${over(2300)}, 2000+ ${over(2000)}, GMs ${gms}, IMs ${list.filter((p) => p.title === "IM").length}, top ten ${top[0]} to ${top[9]}, aged ${(list.slice(0, 10).reduce((n, p) => n + ageIn(p, w.year), 0) / 10).toFixed(0)}, champion ${who(w, w.champions.classical)}, rapid ${who(w, w.champions.rapid)}, blitz ${who(w, w.champions.blitz)}${count <= 3 ? `\n  Candidates so far: ${w.candidates.map((q) => `${who(w, q.id)} (${q.route})`).join(", ")}` : ""}`);
  });
  const saved = packWorld(world), kb = (v: unknown) => (JSON.stringify(v).length / 1024).toFixed(0);
  console.log("Records", JSON.stringify(records(world)));
  console.log(`Save: league ${kb(saved.league)} KB, world ${kb({ ...saved, league: null })} KB`);
}
console.log(`A simulated month took ${(spent / months).toFixed(0)} ms, ${slowest.toFixed(0)} at most`);
