/**
 * Plays whole careers with a simulated player, to check the pace of the climb.
 *   npm run career-sim -- [careers per strength] [years] [strengths, such as 1500,1800,2100]
 * Your games are decided from a strength, not played out: your own strength at
 * the board plus what your skills add. LIFT comes from npm run insight-match.
 */
import { EVERYTHING, newCareer, playWeek, type Robot } from "../career/autoplay";
import type { Career, EventSummary } from "../career/career";
import { overall } from "../career/skills";
import { createRng } from "../chess/rng";
import { USER } from "../tournament/types";

/**
 * Points of strength added with every skill at 99, by the player's own strength, and the part of that
 * each level brings. All from full games (npm run insight-match), mostly by a 1600: 34 games at 99,
 * 7 to 17 at each other level, so good to about 100 points. 2100 and 2400 are estimates. Losses per move on
 * a bank of positions (soloTable.ts lift) put skill 60 some 500 points too high, so they are not used.
 */
export const LIFT: readonly (readonly [number, number])[] = [[1200, 1600], [1600, 1250], [1800, 1100], [2100, 830], [2400, 540]];
export const SHARE: readonly (readonly [number, number])[] = [[20, 0.08], [60, 0.21], [75, 0.6], [85, 0.78], [92, 0.89], [99, 1]];
function between(table: readonly (readonly [number, number])[], x: number): number {
  const i = Math.max(1, table.findIndex(([a]) => a >= x)), [x0, y0] = table[i - 1]!, [x1, y1] = table[i]!;
  return y0 + (y1 - y0) * Math.max(0, Math.min(1, (x - x0) / (x1 - x0)));
}
export const lift = (base: number, level: number) => between(LIFT, base) * between(SHARE, level);
const strength = (base: number) => (c: Career) => {
  const s = c.data.skills.levels, thinking = (s.Calculation * 2 + s.Tactics + s.Positional * 2 + s.Endgame) / 6;
  return base + lift(base, thinking) - (c.data.energy < 50 ? 1 - c.data.energy / 50 : 0) * 60;
};

const [careers = "4", years = "10", bases = "1200,1500,1800,2100"] = process.argv.slice(2);
const mid = (xs: readonly number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[xs.length >> 1]! : NaN);
const shown = (xs: readonly number[], of: number) => (xs.length ? `${mid(xs).toFixed(1)} (${xs.length} of ${of})` : `never (0 of ${of})`);
for (const base of bases.split(",").map(Number)) {
  const NM: number[] = [], IM: number[] = [], GM: number[] = [], match: number[] = [], champion: number[] = [], start: number[] = [], games: number[] = [], money: number[] = [], elo: number[][] = [], ovr: number[][] = [];
  for (let n = 0; n < Number(careers); n++) {
    const robot: Robot = { strength: strength(base), likes: EVERYTHING, games: 35, train: true }, { career: c, rng } = newCareer(1000 + n * 17 + base, robot);
    start.push(c.me.ratings.classical);
    const first = c.world.year, done = new Set<number[]>();
    const mark = (list: number[]) => { if (!done.has(list)) { done.add(list); list.push(c.world.year - first + c.world.week / 52); } };
    let played = 0;
    const see = (s: EventSummary) => {
      if (s.change.classical) played += s.games;
      for (const t of s.titles) mark(t === "NM" ? NM : t === "IM" ? IM : GM);
      if (s.event === "world-championship") mark(match);
    };
    while (c.world.year < first + Number(years)) {
      playWeek(c, robot, createRng(Math.floor(rng() * 2 ** 32)), see);
      if (c.world.champions.classical === USER) mark(champion);
      if (c.world.week === 1) { const y = c.world.year - first - 1; (elo[y] ??= []).push(c.me.ratings.classical); (ovr[y] ??= []).push(overall(c.data.skills.levels)); }
    }
    games.push(played / Number(years)); money.push(c.data.money);
  }
  const of = Number(careers);
  console.log(`\nOwn strength ${base}: starts at ${mid(start)}, ${Math.round(mid(games))} rated games a season, ends with $${Math.round(mid(money)).toLocaleString("en-US")}`);
  console.log(`  rating after each season  ${elo.map(mid).join("  ")}`);
  console.log(`  overall skill             ${ovr.map(mid).join("    ")}`);
  console.log(`  seasons to NM ${shown(NM, of)}, IM ${shown(IM, of)}, GM ${shown(GM, of)}, title match ${shown(match, of)}, champion ${shown(champion, of)}`);
}
