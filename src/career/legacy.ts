/**
 * What a career leaves behind: the world's records, a trophy case, the summary
 * on retirement, the Hall of Fame, and the old character playing on in the league.
 */
import type { Speed, Style } from "../players/pool";
import type { Score } from "../game/elo";
import { USER, type AnyTitle } from "../tournament/types";
import { EVENT_NAMES, personIn, weekNumber, type EventId, type World } from "./cycle";
import { ageIn, belowPeak, joinLeague, removePlayers, rivals, type HeadToHead } from "./league";
import type { GameDate, LeaguePlayer } from "./types";

/** The highest classical rating anyone has reached in real life: Magnus Carlsen, May 2014. */
export const REAL_PEAK = 2882;
export interface Held { readonly id: number; readonly name: string; readonly value: number }
export interface Records {
  /** In weeks, as classical champion without a break. */ readonly longestReign: Held | null;
  /** Classical title defences, all reigns together. */ readonly mostDefences: Held | null;
  /** Age on winning the classical title. */ readonly youngestChampion: Held | null;
  /** Times someone has come to hold all three titles. */ readonly tripleCrowns: readonly Held[];
  readonly peak: Held; readonly beatsRealPeak: boolean;
}
export function records(world: World): Records {
  const name = (id: number) => personIn(world, id)?.name ?? "Unknown", held = (id: number, value: number): Held => ({ id, name: name(id), value });
  const best = (xs: readonly Held[], lowest = false) => xs.reduce<Held | null>((a, b) => (!a || (lowest ? b.value < a.value : b.value > a.value) ? b : a), null);
  const tally = (ids: readonly (readonly [number, number])[]) => { const m = new Map<number, number>(); for (const [id, n] of ids) m.set(id, (m.get(id) ?? 0) + n); return [...m].map(([id, n]) => held(id, n)); };
  const reigns = world.reigns.filter((r) => r.speed === "classical");
  return {
    longestReign: best(reigns.map((r) => held(r.id, weekNumber(r.to ?? world) - weekNumber(r.from)))),
    mostDefences: best(tally(reigns.map((r) => [r.id, r.defences] as const)).filter((h) => h.value > 0)),
    // The first champion was given the title, not won it.
    youngestChampion: best(reigns.slice(1).map((r) => held(r.id, r.age)), true),
    tripleCrowns: tally(world.tripleCrowns.map((t) => [t.id, 1] as const)).sort((a, b) => b.value - a.value),
    peak: held(world.peak.id, world.peak.elo), beatsRealPeak: world.peak.elo > REAL_PEAK,
  };
}

export interface Trophy { readonly event: string; readonly name: string; readonly section?: string; /** Years of each 1st, 2nd and 3rd place. */ readonly places: readonly [number[], number[], number[]] }
/** Someone's top-three finishes, the events they won most first. For the Olympiad, only gold is remembered. */
export function trophyCase(world: World, id: number): Trophy[] {
  const by = new Map<string, Trophy>();
  for (const h of world.honours) {
    const place = h.event === "olympiad" ? (h.placings.includes(id) ? 0 : -1) : h.placings.indexOf(id);
    if (place < 0 || place > 2) continue;
    const key = `${h.event}|${h.section ?? ""}`, t = by.get(key) ?? { event: h.event, name: EVENT_NAMES[h.event as EventId] ?? h.event, ...(h.section ? { section: h.section } : {}), places: [[], [], []] as [number[], number[], number[]] };
    t.places[place]!.push(h.year); by.set(key, t);
  }
  const worth = (t: Trophy) => t.places[0].length * 100 + t.places[1].length * 10 + t.places[2].length;
  return [...by.values()].sort((a, b) => worth(b) - worth(a));
}

/** One of the player's games, as the career keeps it. */
export interface CareerGame extends GameDate { readonly event: string; readonly opponent: number; readonly opponentName: string; readonly opponentElo: number; readonly score: Score; readonly speed: Speed; /** Every move of the game, in SAN. */ readonly moves?: readonly string[]; readonly color?: "w" | "b"; /** Share of the player's own time used, 0 to 1. */ readonly timeUsed?: number }
export interface CareerRecord { readonly start: GameDate; readonly startElo: number; readonly peakElo: number; readonly titles: readonly (GameDate & { readonly title: AnyTitle })[]; readonly games: readonly CareerGame[] }
/** Wins against the strongest opponents, classical games counting for more than faster ones. */
export function bestGames(games: readonly CareerGame[], most = 5): CareerGame[] {
  const worth = (g: CareerGame) => g.opponentElo - (g.speed === "classical" ? 0 : g.speed === "rapid" ? 100 : 200);
  return games.filter((g) => g.score === 1).sort((a, b) => worth(b) - worth(a)).slice(0, most);
}
/** The style that sets these games apart most from ordinary ones. The averages are estimates. */
export function styleOf(games: readonly CareerGame[]): Style {
  const seen = games.filter((g) => g.moves?.length);
  if (!seen.length) return "Positional";
  const avg = (f: (g: CareerGame) => number, from = seen) => from.reduce((n, g) => n + f(g), 0) / from.length;
  const share = (mark: RegExp) => avg((g) => { const own = g.moves!.filter((_, i) => (i % 2 ? "b" : "w") === (g.color ?? "w")); return own.filter((m) => mark.test(m)).length / Math.max(1, own.length); });
  const checks = (share(/[+#]/) - 0.06) / 0.03, captures = (share(/x/) - 0.22) / 0.05, length = (avg((g) => g.moves!.length / 2) - 40) / 10, draws = (avg((g) => Number(g.score === 0.5)) - 0.35) / 0.2;
  const timed = seen.filter((g) => g.timeUsed !== undefined), quick = timed.length ? (0.5 - avg((g) => g.timeUsed!, timed)) / 0.2 : 0;
  const scores: [Style, number][] = [["Attacker", checks], ["Tactician", captures], ["Positional", -(captures + checks) / 1.6], ["Solid", draws], ["Grinder", length], ["Trickster", quick]];
  return scores.reduce((a, b) => (b[1] > a[1] ? b : a))[0];
}

export interface CareerSummary {
  readonly name: string; readonly country: string; readonly title: AnyTitle; readonly from: number; readonly to: number; readonly age: number;
  readonly startElo: number; readonly peakElo: number; readonly finalElo: number;
  readonly results: Record<Speed, HeadToHead>; readonly best: readonly CareerGame[]; readonly titles: CareerRecord["titles"];
  readonly reigns: readonly { readonly speed: Speed; readonly from: number; readonly to: number | null; readonly defences: number }[];
  readonly trophies: readonly Trophy[]; readonly rivals: readonly { readonly id: number; readonly name: string; readonly first: boolean; readonly record: HeadToHead }[];
  /** World records held, in words. */ readonly records: readonly string[];
}
export function careerSummary(world: World, career: CareerRecord): CareerSummary {
  const user = world.league.byId.get(USER);
  if (!user) throw new Error("There is no player in this world");
  const none = (): HeadToHead => ({ wins: 0, draws: 0, losses: 0 }), results: Record<Speed, HeadToHead> = { blitz: none(), rapid: none(), classical: none() };
  for (const g of career.games) results[g.speed][g.score === 1 ? "wins" : g.score === 0 ? "losses" : "draws"]++;
  const r = records(world), mine = (h: Held | null) => h?.id === USER, held: string[] = [];
  if (mine(r.longestReign)) held.push(`Longest reign: ${(r.longestReign!.value / 52).toFixed(1)} years`);
  if (mine(r.mostDefences)) held.push(`Most title defences: ${r.mostDefences!.value}`);
  if (mine(r.youngestChampion)) held.push(`Youngest champion: ${r.youngestChampion!.value}`);
  if (mine(r.tripleCrowns[0] ?? null)) held.push(`Most triple crowns: ${r.tripleCrowns[0]!.value}`);
  if (mine(r.peak)) held.push(`Highest rating: ${r.peak.value}`);
  if (career.peakElo > REAL_PEAK) held.push(`Rated higher than anyone in real life: ${career.peakElo}, past ${REAL_PEAK}`);
  return {
    name: user.name, country: user.country, title: user.title, from: career.start.year, to: world.year, age: ageIn(user, world.year), startElo: career.startElo, peakElo: career.peakElo, finalElo: user.ratings.classical,
    results, best: bestGames(career.games), titles: career.titles, reigns: world.reigns.filter((x) => x.id === USER).map((x) => ({ speed: x.speed, from: x.from.year, to: x.to?.year ?? null, defences: x.defences })),
    trophies: trophyCase(world, USER), rivals: rivals(world.league).slice(0, 5).map(({ id, first, record }) => ({ id, first, record, name: personIn(world, id)?.name ?? "Unknown" })), records: held,
  };
}
/** A line in the Hall of Fame. `id` is the character's number in the league from now on. */
export interface HallEntry { readonly id: number; readonly name: string; readonly country: string; readonly title: AnyTitle; readonly from: number; readonly to: number; readonly peakElo: number; readonly highlights: readonly string[] }
export function hallEntry(id: number, s: CareerSummary): HallEntry {
  const count = (n: number, one: string) => (n > 1 ? `${one} (${n} times)` : one), won = s.trophies.filter((t) => t.places[0].length && !/^under/i.test(t.section ?? ""));
  const crowns = (["classical", "rapid", "blitz"] as const).flatMap((sp) => { const r = s.reigns.filter((x) => x.speed === sp), n = r.reduce((a, x) => a + 1 + x.defences, 0); return n ? [count(n, sp === "classical" ? "World Champion" : `World ${sp === "rapid" ? "Rapid" : "Blitz"} Champion`)] : []; });
  const wins = won.filter((t) => !t.event.startsWith("world-") || t.event === "world-cup").slice(0, 5).map((t) => count(t.places[0].length, `${t.name} winner`));
  return { id, name: s.name, country: s.country, title: s.title, from: s.from, to: s.to, peakElo: s.peakElo, highlights: [...crowns, ...s.records, ...wins] };
}

/**
 * Ends the player's career. Their character stays in the league under a new number, with their
 * final ratings and honours and a style taken from their games, and the world is ready for `addUser`.
 */
export function retire(world: World, career: CareerRecord): { character: LeaguePlayer; summary: CareerSummary; hall: HallEntry } {
  const { league } = world, summary = careerSummary(world, career), { id: _, ...user } = league.byId.get(USER)!;
  removePlayers(league, new Set([USER]));
  const character = joinLeague(league, { ...user, ratings: { ...user.ratings }, legacy: true, style: styleOf(career.games) }, user.ratings.classical + belowPeak(ageIn(user, world.year)));
  // Still 10,000: the lowest-rated player bows out.
  const last = league.players.filter((p) => !p.legacy && p.id !== league.rival).reduce((a, b) => (b.ratings.classical < a.ratings.classical ? b : a));
  removePlayers(league, new Set([last.id]));
  const to = (id: number) => (id === USER ? character.id : id), maybe = (id: number | null) => (id === null ? null : to(id));
  const named = <T extends { readonly id: number }>(xs: readonly T[]) => xs.map((x) => ({ ...x, id: to(x.id) })), all = (r: Record<string, number>) => Object.fromEntries(Object.entries(r).map(([k, id]) => [k, to(id)]));
  const { classical, rapid, blitz } = world.champions;
  Object.assign(world, {
    champions: { classical: maybe(classical), rapid: maybe(rapid), blitz: maybe(blitz) }, challenger: maybe(world.challenger), reigns: named(world.reigns), tripleCrowns: named(world.tripleCrowns),
    honours: world.honours.map((h) => ({ ...h, placings: h.placings.map(to) })), circuit: named(world.circuit), lists: world.lists.map((l) => ({ ...l, top: l.top.map(([id, e]) => [to(id), e]) })),
    candidates: named(world.candidates), national: all(world.national), state: all(world.state), speedField: world.speedField?.map(to) ?? null, peak: { ...world.peak, id: to(world.peak.id) }, declined: [], activity: [],
  } satisfies Partial<World>);
  league.headToHead = {}; league.rival = null;
  return { character, summary, hall: hallEntry(character.id, summary) };
}
