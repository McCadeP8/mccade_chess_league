/**
 * The chess year and the two-year World Championship cycle: what is played
 * when, what each result leads to, and who the champions are. The world is
 * plain data, apart from the league, which `packLeague` saves separately.
 */
import type { Rng } from "../chess/rng";
import type { Ratings, Speed } from "../players/pool";
import { CATALOGUE, type EventId as CatalogueId } from "../tournament/catalogue";
import { games, simulateEvent, table, teams } from "../tournament/event";
import { USER, type Entrant, type GameLog } from "../tournament/types";
import { chooseField } from "./fields";
import { ageIn, applyRated, december, label, monthly, packLeague, rankings, unpackLeague, upsets, type League, type PackedLeague } from "./league";
import { monthOf, type CircuitResult, type GameDate, type Honour, type News } from "./types";

export const EVENT_NAMES = {
  "club-night": "Club night", "local-open": "Local open", "state-championship": "State championship", "national-open": "National open", "international-open": "International open",
  "im-invitational": "IM norm invitational", "gm-invitational": "GM norm invitational", "national-championship": "National championship",
  "tata-masters": "Tata Steel Masters", "tata-challengers": "Tata Steel Challengers", norway: "Norway Chess", "grand-swiss": "Grand Swiss", "world-cup": "World Cup", candidates: "Candidates", "world-championship": "World Championship",
  "world-rapid": "World Rapid Championship", "world-blitz": "World Blitz Championship", "speed-qualifier": "Speed Chess qualifier", "speed-chess": "Speed Chess Championship", olympiad: "Olympiad",
} as const;
export type EventId = keyof typeof EVENT_NAMES;
/** Each event's name in the tournament catalogue. */
export const SPEC_ID: Record<EventId, CatalogueId> = {
  "club-night": "club", "local-open": "local", "state-championship": "state", "national-open": "national", "international-open": "international", "im-invitational": "imNorm", "gm-invitational": "gmNorm", "national-championship": "nationalChampionship",
  "tata-masters": "tataMasters", "tata-challengers": "tataChallengers", norway: "norway", "grand-swiss": "grandSwiss", "world-cup": "worldCup", candidates: "candidates", "world-championship": "worldChampionship",
  "world-rapid": "worldRapid", "world-blitz": "worldBlitz", "speed-qualifier": "speedQualifier", "speed-chess": "speedChess", olympiad: "olympiad",
};

/** Something to enter: the weeks it takes, and which part of it, as Speed Chess is played in two. */
export interface CalendarEntry { readonly key: string; readonly event: EventId; readonly year: number; readonly week: number; readonly weeks: number; readonly part?: "opening" | "finals" }
export type Route = "World Cup" | "Grand Swiss" | "Circuit" | "Rating";
export interface Qualifier { readonly id: number; readonly route: Route }
/** One spell as champion. No `to` while it lasts. */
export interface Reign { readonly id: number; readonly speed: Speed; readonly from: GameDate; to?: GameDate; defences: number; readonly age: number }
export interface World {
  league: League;
  readonly startYear: number;
  year: number; week: number;
  champions: Record<Speed, number | null>;
  reigns: Reign[];
  tripleCrowns: { id: number; year: number; week: number }[];
  honours: Honour[];
  circuit: CircuitResult[];
  /** The top 60 of each monthly classical list, and the player, for the last year and a half: [id, rating]. */
  lists: { year: number; month: number; top: [number, number][] }[];
  /** Who has qualified so far for the next Candidates. */
  candidates: Qualifier[];
  /** Who plays the champion next. */
  challenger: number | null;
  /** Latest champion of each country, nationally and of the state championship. */
  national: Record<string, number>; state: Record<string, number>;
  /** Invitations the player turned down: "event:year". */
  declined: string[];
  /** Rated classical games the player has played. */
  activity: { year: number; week: number; games: number }[];
  /** The Speed Chess field between December and the finals in February. */
  speedField: number[] | null;
  /** The highest classical rating anyone has reached here. */
  peak: { id: number; elo: number; year: number; week: number };
  /** People in the records who have left the league. */
  past: Record<number, { name: string; country: string; birthYear: number }>;
}

/** Year 1 has the Grand Swiss and World Cup; year 2 the Candidates, Olympiad and title match. */
export const cycleYear = (year: number): 1 | 2 => (Math.abs(year - 2027) % 2 ? 2 : 1);
/** [event, first week, weeks, only in this year of the cycle, part] */
const DATES: readonly (readonly [EventId, number, number, (1 | 2 | 0)?, ("opening" | "finals")?])[] = [
  ["tata-masters", 2, 3], ["tata-challengers", 2, 3], ["speed-chess", 6, 1, 0, "finals"], ["candidates", 13, 3, 2], ["norway", 22, 2], ["national-championship", 32, 2],
  ["grand-swiss", 36, 2, 1], ["olympiad", 36, 2, 2], ["world-cup", 45, 4, 1], ["world-championship", 46, 3, 2], ["speed-qualifier", 49, 1], ["speed-chess", 50, 1, 0, "opening"], ["world-rapid", 52, 1], ["world-blitz", 52, 1],
  ["state-championship", 16, 1],
  ...[7, 22, 29, 42].map((w) => ["national-open", w, 2] as const), ...[9, 17, 25, 40].map((w) => ["international-open", w, 2] as const),
  ...[11, 19, 27, 38, 46].flatMap((w) => [["im-invitational", w, 2], ["gm-invitational", w, 2]] as const),
  ...[1, 5, 12, 20, 24, 30, 34, 41, 44, 48, 51].map((w) => ["local-open", w, 1] as const),
  ...Array.from({ length: 52 }, (_, i) => ["club-night", i + 1, 1] as const),
];
export function calendarFor(year: number): CalendarEntry[] {
  return DATES.filter(([, , , only]) => !only || only === cycleYear(year))
    .map(([event, week, weeks, , part]) => ({ key: `${event}:${year}:${week}`, event, year, week, weeks, ...(part ? { part } : {}) })).sort((a, b) => a.week - b.week);
}
export const eventsIn = (year: number, week: number) => calendarFor(year).filter((e) => e.week === week);

/** Weeks since year 0, for comparing dates. */
export const weekNumber = (d: GameDate) => d.year * 52 + d.week;
export const dateOf = (w: GameDate): GameDate => ({ year: w.year, week: w.week });
/** An event's result in a year. */
export const resultOf = (world: World, event: EventId, year: number) => world.honours.findLast((h) => h.event === event && h.year === year);
export const personIn = (world: World, id: number) => world.league.byId.get(id) ?? world.past[id];
const nameIn = (world: World, id: number) => { const p = world.league.byId.get(id); return p ? label(p) : world.past[id]?.name ?? "Unknown"; };

/** A new world: the strongest player is champion, and the first rating list is out. */
export function createWorld(league: League): World {
  const year = league.startYear, best = rankings(league)[0]!;
  const world: World = {
    league, startYear: year, year, week: 1, champions: { classical: best.id, rapid: null, blitz: null },
    reigns: [{ id: best.id, speed: "classical", from: { year, week: 1 }, defences: 0, age: ageIn(best, year) }], tripleCrowns: [], honours: [], circuit: [], lists: [], candidates: [], challenger: null,
    national: {}, state: {}, declined: [], activity: [], speedField: null, peak: { id: best.id, elo: best.ratings.classical, year, week: 1 }, past: {},
  };
  publishList(world);
  return world;
}
export type PackedWorld = Omit<World, "league"> & { league: PackedLeague };
/** The whole world as plain data, ready for a save. */
export const packWorld = (world: World): PackedWorld => ({ ...world, league: packLeague(world.league) });
export const unpackWorld = (saved: PackedWorld): World => ({ ...structuredClone({ ...saved, league: null }), league: unpackLeague(saved.league) });
/** Keeps the record for the highest rating up to date. */
export function notePeak(world: World, id: number, elo: number): void { if (elo > world.peak.elo) world.peak = { id, elo, ...dateOf(world) }; }
function publishList(world: World): void {
  const list = rankings(world.league), top = list.filter((p, i) => i < 60 || p.id === USER).map((p): [number, number] => [p.id, p.ratings.classical]);
  world.lists = [...world.lists.filter((l) => l.year !== world.year || l.month !== monthOf(world.week)), { year: world.year, month: monthOf(world.week), top }].slice(-18);
  notePeak(world, ...top[0]!);
}
/** Counts the player's rated classical games, which the rating place asks for. */
export function noteGames(world: World, games: number): void {
  if (games) world.activity.push({ ...dateOf(world), games });
  world.activity = world.activity.filter((a) => a.year >= world.year - 1);
}
const declineKey = (event: EventId, year: number) => `${event}:${year}`;
/** Turns down an invitation for this year, or for the year given. The place goes to whoever is next. */
export function decline(world: World, event: EventId, year = world.year): void {
  if (!hasDeclined(world, event, year)) world.declined.push(declineKey(event, year));
  refreshCandidates(world);
}
export const hasDeclined = (world: World, event: EventId, year = world.year) => world.declined.includes(declineKey(event, year));

/** Circuit points by place, as a share of the event's worth. */
export const CIRCUIT_SHARES = [1, 0.8, 0.65, 0.5, 0.4, 0.25, 0.25, 0.25] as const;
/** Half of how far the average of the eight strongest is above 2500, times the share for the place. */
export function circuitPoints(ratings: readonly number[], place: number): number {
  const top = [...ratings].sort((a, b) => b - a).slice(0, 8), mean = top.reduce((a, b) => a + b, 0) / Math.max(1, top.length);
  return Math.max(0, Math.round((mean - 2500) * 5 * (CIRCUIT_SHARES[place - 1] ?? 0)) / 10);
}
/** A calendar year's standings: everyone's best five events. */
export function circuitStandings(world: World, year: number): { id: number; points: number; events: number }[] {
  const by = new Map<number, number[]>();
  for (const c of world.circuit) if (c.year === year) by.set(c.id, [...(by.get(c.id) ?? []), c.points]);
  return [...by].map(([id, p]) => ({ id, points: Math.round(p.sort((a, b) => b - a).slice(0, 5).reduce((a, b) => a + b, 0) * 10) / 10, events: p.length })).sort((a, b) => b.points - a.points || a.id - b.id);
}
/** Average rating over the six lists from August to January, best first, for everyone on all six and active enough. */
export function ratingAverages(world: World, january: number): { id: number; average: number }[] {
  const lists = world.lists.filter((l) => (l.year === january - 1 && l.month >= 8) || (l.year === january && l.month === 1));
  if (lists.length < 6) return [];
  const played = world.activity.filter((a) => a.year === january - 1).reduce((n, a) => n + a.games, 0);
  return lists[0]!.top.map(([id]) => { const elos = lists.flatMap((l) => l.top.filter(([p]) => p === id).map(([, e]) => e)); return { id, average: elos.reduce((a, b) => a + b, 0) / 6, all: elos.length === 6 }; })
    .filter((r) => r.all && (r.id !== USER || played >= 40)).sort((a, b) => b.average - a.average || a.id - b.id).map(({ id, average }) => ({ id, average }));
}
/** The year of the next Candidates still to be played. */
export const nextCandidates = (world: World) => (cycleYear(world.year) === 1 ? world.year + 1 : resultOf(world, "candidates", world.year) ? world.year + 2 : world.year);
/**
 * Who has qualified for a year's Candidates, in the order the places were decided. A place won
 * by someone already in, or by the champion, goes to the next in line. `fill` completes the
 * eight by rating if some of the qualifying events were never played.
 */
export function qualifiers(world: World, year: number, { fill = false, user = true } = {}): Qualifier[] {
  const out: Qualifier[] = [], taken = new Set<number>(), done = (season: number) => world.year > season;
  if (world.champions.classical !== null) taken.add(world.champions.classical);
  if (!user || hasDeclined(world, "candidates", year)) taken.add(USER);
  const take = (route: Route, ids: readonly number[], places: number) => {
    for (const id of ids) { if (!places) return; if (taken.has(id) || !world.league.byId.has(id)) continue; taken.add(id); out.push({ id, route }); places--; }
  };
  const circuit = (season: number) => circuitStandings(world, season).map((c) => c.id), early = year - 2 >= world.startYear;
  if (early && done(year - 2)) take("Circuit", circuit(year - 2), 1);
  take("Grand Swiss", resultOf(world, "grand-swiss", year - 1)?.placings ?? [], 2);
  take("World Cup", resultOf(world, "world-cup", year - 1)?.placings ?? [], 3);
  // A new world has only one season behind it, so both places come from that one.
  if (done(year - 1)) take("Circuit", circuit(year - 1), early ? 1 : 2);
  take("Rating", ratingAverages(world, year).map((r) => r.id), 1);
  if (fill) take("Rating", rankings(world.league).map((p) => p.id), 8 - out.length);
  return out;
}
/** Works out the qualifiers again, and tells of new ones. */
export function refreshCandidates(world: World): News[] {
  const old = new Set(world.candidates.map((q) => q.id)), year = nextCandidates(world);
  world.candidates = qualifiers(world, year);
  return world.candidates.filter((q) => !old.has(q.id)).map((q) => ({ ...dateOf(world), kind: q.id === USER ? "you" : "league", players: [q.id], text: `${nameIn(world, q.id)} qualifies for the ${year} Candidates (${q.route})` }));
}

const CROWNS: Partial<Record<EventId, Speed>> = { "world-championship": "classical", "world-rapid": "rapid", "world-blitz": "blitz" };
/** How many places to remember; three unless something later depends on more. */
const REMEMBER: Partial<Record<EventId, number>> = { "grand-swiss": 24, "world-cup": 24, candidates: 8, "speed-qualifier": 24, olympiad: 5 };
const QUIET: readonly EventId[] = ["club-night", "local-open", "state-championship", "national-open", "im-invitational", "gm-invitational", "speed-qualifier", "national-championship"];
export const speedOf = (event: EventId): Speed => (event === "world-rapid" || event === "club-night" ? "rapid" : event === "world-blitz" || event === "speed-chess" || event === "speed-qualifier" ? "blitz" : "classical");
function crown(world: World, speed: Speed, id: number): News {
  const date = dateOf(world), holder = world.champions[speed], reign = world.reigns.findLast((r) => r.speed === speed && !r.to), title = speed === "classical" ? "World Champion" : `World ${speed === "rapid" ? "Rapid" : "Blitz"} Champion`;
  if (holder === id && reign) { reign.defences++; return { ...date, kind: "champion", players: [id], text: `${nameIn(world, id)} remains ${title}` }; }
  if (reign) reign.to = date;
  world.champions[speed] = id;
  world.reigns.push({ id, speed, from: date, defences: 0, age: ageIn(world.league.byId.get(id)!, world.year) });
  return { ...date, kind: "champion", players: [id], text: `${nameIn(world, id)} is the new ${title}` };
}
/**
 * Takes in a finished event: its honours, Circuit points, titles and places in later events.
 * `order` is everyone from first to last (for the Olympiad, team by team). Call it before the
 * event's rating changes are applied, as Circuit points use the ratings from its start, or pass
 * those as `start`. Only an open's top section leads anywhere.
 */
export function recordResult(world: World, event: EventId, order: readonly number[], info: { section?: string; country?: string; start?: ReadonlyMap<number, Ratings> } = {}): News[] {
  const { league } = world, date = dateOf(world), winner = order[0], news: News[] = [], lower = /^under/i.test(info.section ?? "");
  if (winner === undefined) return news;
  const country = event === "olympiad" ? league.byId.get(winner)?.country : info.country;
  world.honours.push({ event, ...date, placings: order.slice(0, REMEMBER[event] ?? 3), ...(info.section ? { section: info.section } : {}), ...(country ? { country } : {}) });
  if (order.length >= 6 && !lower && !["speed-chess", "speed-qualifier", "olympiad", "world-championship"].includes(event)) {
    const speed = speedOf(event), field = order.map((id) => (info.start?.get(id) ?? league.byId.get(id)?.ratings)?.[speed] ?? 0);
    order.slice(0, 8).forEach((id, i) => { const points = circuitPoints(field, i + 1); if (points > 0) world.circuit.push({ id, year: world.year, event, points }); });
  }
  if (country && !lower && (event === "national-championship" || event === "state-championship")) {
    // Guests can fill a small country's field, but only its own players can be its champion.
    const best = order.find((id) => league.byId.get(id)?.country === country);
    if (best !== undefined) (event === "national-championship" ? world.national : world.state)[country] = best;
  }
  if (event === "candidates") world.challenger = winner;
  if (event === "speed-chess") world.speedField = null;
  const speed = CROWNS[event];
  if (speed) {
    const { classical, rapid, blitz } = world.champions, had = classical === winner && rapid === winner && blitz === winner;
    news.push(crown(world, speed, winner));
    if (event === "world-championship") world.challenger = null;
    const now = world.champions;
    if (!had && now.classical === winner && now.rapid === winner && now.blitz === winner) {
      world.tripleCrowns.push({ id: winner, ...date });
      news.push({ ...date, kind: "champion", players: [winner], text: `${nameIn(world, winner)} holds all three world titles: the triple crown` });
    }
  } else if (event === "olympiad") news.push({ ...date, kind: "winner", players: order.slice(0, 5), text: `${country} win the Olympiad` });
  else if (winner === USER || !QUIET.includes(event) || (event === "national-championship" && country === league.byId.get(USER)?.country)) {
    news.push({ ...date, kind: winner === USER ? "you" : "winner", players: [winner], text: `${nameIn(world, winner)} wins the ${EVENT_NAMES[event]}${info.section && lower ? ` (${info.section})` : ""}` });
  }
  return [...news, ...refreshCandidates(world)];
}

/** Plays an event nobody is watching: everyone in finishing order, and the games if ratings should change. */
export type Play = (event: EventId, ids: readonly number[], world: World) => { readonly order: readonly number[]; readonly games?: readonly GameLog[] };
/** Entrants for the tournament module, rated at the event's own speed. */
export const entrants = (world: World, event: EventId, ids: readonly number[]): Entrant[] => ids.map((id) => { const { name, country, title, ratings } = world.league.byId.get(id)!; return { id, name, country, title, ratings, elo: ratings[speedOf(event)] }; });
/** The usual way to play them: in full, by the tournament module. */
export const simulated = (rng: Rng): Play => (event, ids, world) => {
  const done = simulateEvent(CATALOGUE[SPEC_ID[event]].spec, entrants(world, event, ids), Math.floor(rng() * 2 ** 32)), rows = table(done);
  return { order: event === "olympiad" ? rows.flatMap((r) => teams(done)[r.id]!.members.map((m) => m.id)) : rows.map((r) => r.id), games: games(done) };
};
/**
 * Plays every event that ends this week without the player. `skip` holds the calendar keys of
 * events the player is in, whose results come through `recordResult` instead. If the player is
 * in the Speed Chess, skip both parts and leave `speedField` alone.
 */
export function runWeek(world: World, play: Play, rng: Rng, skip: ReadonlySet<string> = new Set()): News[] {
  const news: News[] = [], home = world.league.byId.get(USER)?.country ?? "United States";
  const run = (event: EventId, ids: readonly number[], info: Parameters<typeof recordResult>[3] = {}) => {
    const { order, games: played = [] } = play(event, ids, world);
    news.push(...(QUIET.includes(event) ? [] : upsets(world.league, played, EVENT_NAMES[event], dateOf(world))), ...recordResult(world, event, order, info));
    // Online games do not change official ratings.
    if (event !== "speed-chess" && event !== "speed-qualifier") applyRated(world.league, played, world.year);
  };
  for (const e of calendarFor(world.year)) {
    if (e.week + e.weeks - 1 !== world.week) continue;
    const mine = skip.has(e.key), field = (more: object = {}) => chooseField(e.event, world, rng, { user: false, ...more });
    if (e.event === "national-championship") {
      // The player's own championship is skipped by its key; every other country still holds one.
      for (const country of [...new Set(world.league.players.map((p) => p.country))].sort()) if (!mine || country !== home) run(e.event, field({ country }), { country });
    } else if (mine || e.event === "club-night" || e.event === "local-open") continue;
    else if (e.part === "opening") world.speedField = field();
    else if (e.part === "finals") { const ids = world.speedField?.filter((id) => world.league.byId.has(id)) ?? []; if (ids.length === 16) run(e.event, ids); else world.speedField = null; }
    else if (e.event === "state-championship") run(e.event, field({ country: home, section: "Championship" }), { country: home, section: "Championship" });
    else run(e.event, field(e.event === "national-open" ? { section: "Open" } : {}), e.event === "national-open" ? { section: "Open" } : {});
  }
  return news;
}
/** Moves on a week. A new month brings rating changes and a new list; a new year, retirements and newcomers. */
export function nextWeek(world: World, rng: Rng): { news: News[]; newMonth: boolean; newYear: boolean } {
  const month = monthOf(world.week), news: News[] = [], newYear = world.week === 52;
  if (newYear) {
    const { champions: c, league } = world, keep = [c.classical, c.rapid, c.blitz, world.challenger, ...world.candidates.map((q) => q.id), ...(world.speedField ?? [])].filter((id) => id !== null);
    const out = december(league, world.year, rng, keep), known = new Set([...world.reigns.map((r) => r.id), ...world.tripleCrowns.map((t) => t.id), ...world.honours.flatMap((h) => h.placings), world.peak.id, ...Object.keys(league.headToHead).map(Number)]);
    for (const { id, name, country, birthYear } of out.retired) if (known.has(id)) world.past[id] = { name, country, birthYear };
    news.push(...out.news);
    world.year++; world.week = 1;
    world.circuit = world.circuit.filter((r) => r.year >= world.year - 3);
    world.declined = world.declined.filter((d) => Number(d.split(":")[1]) >= world.year);
  } else world.week++;
  const newMonth = newYear || monthOf(world.week) !== month;
  if (newMonth) { news.push(...monthly(world.league, dateOf(world), rng).news); publishList(world); news.push(...refreshCandidates(world)); }
  return { news, newMonth, newYear };
}
