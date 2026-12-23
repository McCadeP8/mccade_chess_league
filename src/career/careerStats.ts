/** The profile page's view of a career: its games as plain games, and its events, training and progress. */
import { openingName } from "../chess/openings";
import type { Career, CareerData, StoredGame } from "./career";
import { EVENT_NAMES, type EventId } from "./cycle";
import { NO_TRAINING, type StatGame } from "./stats";
import { SKILLS, type Skill } from "./types";

/** Games from before openings were kept with them are named once. */
const named = new WeakMap<StoredGame, string>();
const nameOf = (g: StoredGame) => { if (g.opening !== undefined) return g.opening; let n = named.get(g); if (n === undefined) named.set(g, (n = openingName(g.moves))); return n; };
const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
export function careerGames(career: Career): StatGame[] {
  return career.data.games.map((g): StatGame => {
    const p = career.person(g.opponent);
    return {
      speed: g.speed, color: g.color, score: g.score, how: g.how, moves: g.moves, opponent: g.opponent, name: g.opponentName, theirs: g.opponentElo, title: g.opponentTitle,
      country: p?.country ?? career.world.past[g.opponent]?.country, style: p?.style, mine: g.elo, when: `${g.label}, ${MONTHS[Math.min(11, Math.floor(((g.week - 1) * 12) / 52))]} ${g.year}`, opening: nameOf(g), clock: g.clock, quality: g.quality,
    };
  });
}
export interface EventRow { readonly name: string; readonly played: number; readonly won: number; readonly podiums: number; readonly best: number; readonly prize: number }
export function careerNumbers(d: CareerData) {
  const r = d.results, by = new Map<string, EventRow>(), top = <T,>(xs: readonly T[], f: (x: T) => number) => xs.reduce<T | null>((a, b) => (a === null || f(b) > f(a) ? b : a), null);
  for (const e of r) {
    const was = by.get(e.event) ?? { name: EVENT_NAMES[e.event as EventId] ?? e.name, played: 0, won: 0, podiums: 0, best: Infinity, prize: 0 };
    by.set(e.event, { ...was, played: was.played + 1, won: was.won + Number(e.place === 1), podiums: was.podiums + Number(e.place <= 3), best: Math.min(was.best, e.place), prize: was.prize + e.prize });
  }
  const points = Object.fromEntries(SKILLS.map((s) => [s, 0])) as Record<Skill, number>, why = new Map<string, number>();
  for (const g of d.games) for (const a of g.awards) { points[a.skill] += a.points; why.set(a.why, (why.get(a.why) ?? 0) + a.points); }
  const long = r.filter((e) => e.games >= 5), years = [...new Set(r.map((e) => e.year))].sort((a, b) => a - b), ranks = d.soloHistory.flatMap((h) => (h.rank ? [h.rank] : []));
  return {
    events: r.length, won: r.filter((e) => e.place === 1).length, podiums: r.filter((e) => e.place <= 3).length, prize: r.reduce((s, e) => s + e.prize, 0), biggest: top(r.filter((e) => e.prize > 0), (e) => e.prize),
    /** On average, the share of the field you finish ahead of. */ ahead: r.length ? (100 * r.reduce((s, e) => s + (e.of > 1 ? (e.of - e.place) / (e.of - 1) : 1), 0)) / r.length : null,
    performance: top(long, (e) => e.performance), gain: top(r.filter((e) => e.change.classical > 0), (e) => e.change.classical), slump: top(r.filter((e) => e.change.classical < 0), (e) => -e.change.classical),
    byEvent: [...by.values()].sort((a, b) => b.played - a.played), byYear: years.map((y) => { const of = r.filter((e) => e.year === y); return { year: y, events: of.length, won: of.filter((e) => e.place === 1).length, change: of.reduce((s, e) => s + e.change.classical, 0), prize: of.reduce((s, e) => s + e.prize, 0) }; }),
    rank: ranks.length ? Math.min(...ranks) : null, training: d.training ?? NO_TRAINING, points, why: [...why].sort((a, b) => b[1] - a[1]), puzzles: { all: d.puzzles.length, mastered: d.puzzles.filter((p) => p.solved >= 3).length }, endgames: d.solvedEndgames.length, famous: d.playedFamous.length,
  };
}
