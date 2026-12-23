/**
 * The living league: ages, monthly rating changes, titles, retirements and
 * newcomers, head-to-head records and the player's rivals. The starting pool
 * never changes; everything else is worked out from the career's seed.
 */
import { createRng, type Rng } from "../chess/rng";
import { expectedScore } from "../game/elo";
import { COUNTRIES, displayLast } from "../players/names";
import { createPool, MIN_ELO, POOL_SIZE, SPEEDS, STYLES, type Ratings, type Speed } from "../players/pool";
import { USER, type AnyTitle, type GameLog } from "../tournament/types";
import type { GameDate, LeaguePlayer, News } from "./types";

/** The player's results against someone. */
export interface HeadToHead { wins: number; draws: number; losses: number }
/** Change it only through the functions here: `byId` and `peaks` have to follow `players`. Save it with `packLeague`. */
export interface League {
  readonly seed: number;
  /** The year it began, which the starting ages count from. */
  readonly startYear: number;
  /** Everyone playing now, lowest number first. The player, once added, is number 0. */
  players: LeaguePlayer[];
  byId: Map<number, LeaguePlayer>;
  /** The classical rating each player has in them at their best age. */
  peaks: Map<number, number>;
  nextId: number;
  headToHead: Record<number, HeadToHead>;
  /** The rival who joined your club on day one. */
  rival: number | null;
}

export const normal = (rng: Rng) => Math.sqrt(-2 * Math.log(Math.max(1e-9, rng()))) * Math.cos(2 * Math.PI * rng());
const between = (lo: number, hi: number, v: number) => Math.min(hi, Math.max(lo, v));
/** Rounds up or down by chance, so changes smaller than a point still add up. */
const chanceRound = (v: number, rng: Rng) => Math.floor(v + rng());
/** A number fixed by its parts: the same inputs always give the same one. */
export function hash(...parts: (string | number)[]): number {
  let h = 2166136261;
  for (const c of parts.join("|")) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return (h ^ (h >>> 15)) >>> 0;
}
export const ageIn = (p: { readonly birthYear: number }, year: number) => year - p.birthYear;
/** Points below their best at an age: strength rises to 28, holds until 38, then slowly falls. */
export const belowPeak = (age: number) => (age < 28 ? 2.4 * (28 - age) ** 2 : age <= 38 ? 0 : 3.5 * (age - 38) + 0.14 * (age - 38) ** 2);

/** A believable age for a rating and title. */
function drawAge(elo: number, title: AnyTitle, rng: Rng): number {
  const [mean, spread, min, max] = elo >= 2700 ? [28, 6, 17, 45] : elo >= 2600 ? [31, 8, 16, 55] : title === "GM" ? [38, 12, 15, 74] : title === "IM" ? [39, 14, 14, 75] : elo >= 2200 ? [38, 16, 13, 75] : elo >= 1600 ? [39, 18, 11, 75] : [34, 19, 10, 75];
  for (;;) { const age = Math.round(mean! + normal(rng) * spread!); if (age >= min! && age <= max!) return age; }
}
export function createLeague(seed: number, year: number): League {
  const peaks = new Map<number, number>();
  const players = createPool().map((p): LeaguePlayer => {
    const rng = createRng(hash(seed, "age", p.id)), age = drawAge(p.ratings.classical, p.title, rng);
    // How much more a young player has in them varies a lot; nobody is destined for much above the top of the list.
    const more = age < 28 ? belowPeak(age) * (0.35 + 0.75 * rng()) : belowPeak(age);
    peaks.set(p.id, Math.round(Math.max(p.ratings.classical, Math.min(2820, p.ratings.classical + more))));
    return { ...p, ratings: { ...p.ratings }, birthYear: year - age };
  });
  return { seed, startYear: year, players, byId: new Map(players.map((p) => [p.id, p])), peaks, nextId: players.length + 1, headToHead: {}, rival: null };
}
/** Puts the player (id 0) in the list, in place of any earlier one. */
export function addUser(league: League, user: LeaguePlayer): void {
  if (user.id !== USER) throw new Error("The player must have id 0");
  league.players = [user, ...league.players.filter((p) => p.id !== USER)];
  league.byId.set(USER, user);
}
export function removePlayers(league: League, ids: ReadonlySet<number>): void {
  league.players = league.players.filter((p) => !ids.has(p.id));
  for (const id of ids) { league.byId.delete(id); league.peaks.delete(id); }
}
/** Adds a player with the next number and returns them. */
export function joinLeague(league: League, player: Omit<LeaguePlayer, "id">, peak: number): LeaguePlayer {
  const p: LeaguePlayer = { ...player, id: league.nextId++ };
  league.players.push(p); league.byId.set(p.id, p); league.peaks.set(p.id, Math.round(peak));
  return p;
}
export const others = (league: League) => league.players.filter((p) => p.id !== USER);
/** Strongest first. */
export const rankings = (league: League, speed: Speed = "classical"): LeaguePlayer[] => [...league.players].sort((a, b) => b.ratings[speed] - a.ratings[speed] || a.id - b.id);
export const label = (p: { readonly title: AnyTitle; readonly name: string }) => (p.title ? `${p.title} ${p.name}` : p.name);

/** The starting list's ratings from the top down: the shape the league keeps. */
let ladder: number[] | null = null;
const startingLadder = () => (ladder ??= createPool().map((p) => p.ratings.classical).sort((a, b) => b - a));
const GMS = 1325, IMS = 2460;
/** Moves a player's classical rating, and the other two with it. Those also wander around it a little. */
function shift(p: LeaguePlayer, by: number, rng: Rng): void {
  const old = p.ratings, classical = Math.max(MIN_ELO, chanceRound(old.classical + by, rng)), moved = classical - old.classical, wander = classical > 2300 ? 7 : 13;
  const other = (v: number, home: number) => Math.max(MIN_ELO, chanceRound(v + moved + (classical + home - v - moved) * 0.035 + normal(rng) * wander, rng));
  p.ratings = { classical, rapid: other(old.rapid, 0), blitz: other(old.blitz, (1 - p.tempo) * 90) };
}
/** One month: ratings drift with age and luck, the rival follows the player, and titles are earned. */
export function monthly(league: League, date: GameDate, rng: Rng): { news: News[] } {
  const news: News[] = [], target = startingLadder(), field = rankings(league).filter((p) => p.id !== USER), user = league.byId.get(USER);
  field.forEach((p, i) => {
    if (p.id === league.rival && user) {
      const mine = p.ratings.classical;
      const goal = between(MIN_ELO, Math.max(2750, mine), mine + (user.ratings.classical - mine) / 3 + normal(rng) * 12);
      shift(p, goal - mine, rng);
      return;
    }
    const elo = p.ratings.classical, expected = (league.peaks.get(p.id) ?? elo) - belowPeak(ageIn(p, date.year));
    // The last part holds the whole list to its real shape: each place is drawn toward the rating it started with.
    // It never changes who is ahead of whom, only the distances.
    const shape = ((target[i] ?? MIN_ELO) - elo) * 0.15;
    shift(p, between(-25, 25, (expected - elo) * 0.03) + normal(rng) * (elo > 2300 ? 5 : 9) + shape, rng);
  });
  const count = (t: AnyTitle) => field.reduce((n, p) => n + (p.title === t ? 1 : 0), 0);
  // Slower when there are more titles than the real world has, faster when there are fewer.
  const gmPace = 0.08 * Math.min(3, (GMS / count("GM")) ** 8), imPace = 0.08 * Math.min(3, (IMS / Math.max(1, count("IM"))) ** 8);
  const made: LeaguePlayer[] = [];
  for (const p of field) {
    const elo = p.ratings.classical, t = p.title;
    if (elo < 2200 || t === "GM") continue;
    const u = rng();
    if (elo >= 2500 && u < gmPace) { p.title = "GM"; made.push(p); }
    else if (t === "IM") continue;
    else if (elo >= 2400 && u < imPace) p.title = "IM";
    else if (t === "FM") continue;
    else if (elo >= 2300 && u < 0.08) p.title = "FM";
    else if (t !== "CM" && elo < 2300 && u < 0.004) p.title = "CM";
  }
  // The rival, compatriots and the youngest make the news first.
  const interest = (p: LeaguePlayer) => (p.id === league.rival ? 200 : 0) + (p.country === user?.country ? 50 : 0) - ageIn(p, date.year);
  for (const p of made.sort((a, b) => interest(b) - interest(a)).slice(0, 3)) news.push({ ...date, kind: "title", players: [p.id], text: `${p.name} (${p.country}) becomes a grandmaster at ${ageIn(p, date.year)}` });
  return { news };
}

const pickOne = <T,>(xs: readonly T[], rng: Rng) => xs[Math.floor(rng() * xs.length)]!;
/** Everything about a newcomer that follows from their number, so a save need not hold it. */
function newcomerLook(league: League, id: number, country: string) {
  const rng = createRng(hash(league.seed, "new", id)), style = pickOne(STYLES, rng), hue = Math.floor(rng() * 360);
  return {
    country, style, tempo: between(0.55, 1.6, 1 + normal(rng) * 0.22 - (style === "Trickster" ? 0.2 : 0) + (style === "Grinder" ? 0.12 : 0)),
    colors: { main: `hsl(${hue} ${Math.round(35 + rng() * 40)}% ${Math.round(18 + rng() * 12)}%)`, accent: `hsl(${Math.round(hue + 60 + rng() * 240) % 360} ${Math.round(70 + rng() * 25)}% ${Math.round(58 + rng() * 10)}%)` },
  };
}
/** The year turns: some players over 60 retire and teenagers take their places, so there are always 10,000 besides the player. */
export function december(league: League, year: number, rng: Rng, keep: readonly number[] = []): { news: News[]; retired: LeaguePlayer[]; joined: LeaguePlayer[] } {
  const stay = new Set([USER, ...keep]);
  if (league.rival !== null) stay.add(league.rival);
  const retired = league.players.filter((p) => { const age = ageIn(p, year); return age > 60 && !stay.has(p.id) && (age >= 75 || rng() < 0.08 + 0.025 * (age - 60)); });
  removePlayers(league, new Set(retired.map((p) => p.id)));
  const names = new Set(league.players.map((p) => p.name)), stayers = others(league), joined: LeaguePlayer[] = [];
  while (stayers.length + joined.length < POOL_SIZE) {
    // From the same countries, and with the same range of talent, as the players already here.
    const from = pickOne(stayers, rng).country, home = COUNTRIES.find((c) => c.country === from)!, women = rng() < 0.14;
    const peak = between(MIN_ELO, 2830, league.peaks.get(pickOne(stayers, rng).id)! + normal(rng) * 25);
    let name = "";
    for (let tries = 0; !name || names.has(name); tries++) name = `${pickOne(women ? home.women : home.men, rng)}${tries > 8 ? ` ${"ABCDEFGHJKLMNPRSTVW"[Math.floor(rng() * 19)]}.` : ""} ${displayLast(pickOne(home.last, rng))}`;
    names.add(name);
    const age = 13 + Math.floor(rng() * 5), look = newcomerLook(league, league.nextId, home.country);
    const at = (d: number) => Math.round(Math.max(MIN_ELO, peak - belowPeak(age) + d));
    joined.push(joinLeague(league, { ...look, name, title: "", birthYear: year - age, ratings: { classical: at(0), rapid: at(normal(rng) * 40), blitz: at(normal(rng) * 40 + (1 - look.tempo) * 90) } }, peak));
  }
  const news: News[] = [], date = { year, week: 52 };
  const star = retired.filter((p) => p.title === "GM").sort((a, b) => b.ratings.classical - a.ratings.classical)[0], hope = [...joined].sort((a, b) => b.ratings.classical - a.ratings.classical)[0];
  for (const p of retired.filter((p) => p.legacy || p === star)) news.push({ ...date, kind: "league", players: [p.id], text: `${label(p)} retires at ${ageIn(p, year)}` });
  if (hope) news.push({ ...date, kind: "league", players: [hope.id], text: `${joined.length} teenagers join the league. One to watch: ${hope.name} (${hope.country}), ${ageIn(hope, year)}, rated ${hope.ratings.classical}` });
  return { news, retired, joined };
}

/** FIDE's K: 40 for juniors under 2300, 10 from 2400, otherwise 20. Rapid and blitz always use 20. */
export const leagueK = (elo: number, age: number, speed: Speed) => (speed !== "classical" ? 20 : elo >= 2400 ? 10 : age <= 18 && elo < 2300 ? 40 : 20);
/**
 * Rates an event's games for everyone but the player, whose K is their own. Call it once, at the end.
 * `start` holds the ratings the event began with; without it, the current ones are used.
 */
export function applyRated(league: League, games: readonly GameLog[], year: number, start?: ReadonlyMap<number, Ratings>): void {
  const change = new Map<number, Partial<Record<Speed, number>>>();
  const ratings = (id: number) => start?.get(id) ?? league.byId.get(id)?.ratings;
  for (const g of games) {
    const w = ratings(g.white)?.[g.speed], b = ratings(g.black)?.[g.speed];
    // Armageddon is never rated: the sides have different clocks and a draw is a win.
    if (w === undefined || b === undefined || g.armageddon) continue;
    for (const [id, mine, theirs, score] of [[g.white, w, b, g.score], [g.black, b, w, 1 - g.score]] as const) {
      const p = league.byId.get(id);
      if (!p || id === USER) continue;
      // A gap over 400 points counts as 400, except for the very strongest.
      const gap = mine >= 2650 ? theirs - mine : between(-400, 400, theirs - mine), c = change.get(id) ?? {};
      c[g.speed] = (c[g.speed] ?? 0) + leagueK(mine, ageIn(p, year), g.speed) * (score - expectedScore(0, gap));
      change.set(id, c);
    }
  }
  for (const [id, c] of change) {
    const p = league.byId.get(id)!, next = { ...p.ratings };
    for (const s of SPEEDS) next[s] = Math.max(MIN_ELO, next[s] + Math.round(c[s] ?? 0));
    p.ratings = next;
  }
}
/** Adds the player's games to their head-to-head records. */
export function recordHeadToHead(league: League, games: readonly GameLog[]): void {
  for (const g of games) {
    if (g.white !== USER && g.black !== USER) continue;
    const h = (league.headToHead[g.white === USER ? g.black : g.white] ??= { wins: 0, draws: 0, losses: 0 }), mine = g.white === USER ? g.score : 1 - g.score;
    if (mine === 1) h.wins++; else if (mine === 0) h.losses++; else h.draws++;
  }
}
/** The first rival, then anyone met four times or more with a close score. Most games first. */
export function rivals(league: League): { id: number; first: boolean; record: HeadToHead }[] {
  const none = { wins: 0, draws: 0, losses: 0 }, total = (h: HeadToHead) => h.wins + h.draws + h.losses;
  const close = Object.entries(league.headToHead).map(([id, record]) => ({ id: Number(id), first: false, record }))
    .filter(({ id, record: h }) => id !== league.rival && total(h) >= 4 && Math.abs(h.wins - h.losses) <= Math.max(1, total(h) * 0.25)).sort((a, b) => total(b.record) - total(a.record));
  return league.rival === null ? close : [{ id: league.rival, first: true, record: league.headToHead[league.rival] ?? none }, ...close];
}
/** Chooses the rival who joins your club: your country, within 50 points and two years. If nobody fits, the nearest player is moved to fit. */
export function chooseRival(league: League, rng: Rng): LeaguePlayer {
  const user = league.byId.get(USER);
  if (!user) throw new Error("Add the player first");
  const elo = user.ratings.classical, home = others(league).filter((p) => p.country === user.country && !p.legacy && p.title !== "GM" && p.title !== "IM");
  const gap = (p: LeaguePlayer) => Math.abs(p.ratings.classical - elo), years = (p: LeaguePlayer) => Math.abs(p.birthYear - user.birthYear);
  const fits = home.filter((p) => gap(p) <= 50 && years(p) <= 2);
  let rival: LeaguePlayer;
  if (fits.length) rival = pickOne(fits, rng);
  else {
    const near = home.reduce((a, b) => (gap(b) / 50 + years(b) / 2 < gap(a) / 50 + years(a) / 2 ? b : a));
    const move = between(elo - 50, elo + 50, near.ratings.classical) - near.ratings.classical, r = near.ratings, up = (v: number) => Math.max(MIN_ELO, v + move);
    rival = { ...near, birthYear: between(user.birthYear - 2, user.birthYear + 2, near.birthYear), ratings: { classical: up(r.classical), rapid: up(r.rapid), blitz: up(r.blitz) } };
    league.players = league.players.map((p) => (p.id === rival.id ? rival : p));
    league.byId.set(rival.id, rival);
  }
  league.peaks.set(rival.id, Math.max(rival.ratings.classical, 2700));
  league.rival = rival.id;
  return rival;
}

/** Wins against much stronger players in an event worth writing about, the biggest first. */
export function upsets(league: League, games: readonly GameLog[], event: string, date: GameDate, most = 1): News[] {
  const found = games.flatMap((g) => {
    if (g.score === 0.5 || g.kind !== "main") return [];
    const w = league.byId.get(g.score === 1 ? g.white : g.black), l = league.byId.get(g.score === 1 ? g.black : g.white);
    const gap = w && l ? l.ratings[g.speed] - w.ratings[g.speed] : 0;
    return w && l && gap >= 150 && l.ratings[g.speed] >= 2550 ? [{ w, l, gap, speed: g.speed }] : [];
  });
  return found.sort((a, b) => b.gap - a.gap).slice(0, most).map(({ w, l, speed }) => ({ ...date, kind: "upset", players: [w.id, l.id], text: `Upset at ${event}: ${label(w)} (${w.ratings[speed]}) beats ${label(l)} (${l.ratings[speed]})` }));
}
/** Marks the player has just passed: hundreds of points and places on the world list. */
export function milestones(user: LeaguePlayer, before: { readonly elo: number; readonly rank: number; readonly best: number }, rank: number, date: GameDate): News[] {
  const out: News[] = [], say = (text: string) => out.push({ ...date, kind: "you", players: [user.id], text }), elo = user.ratings.classical, mark = Math.floor(elo / 100) * 100;
  if (mark > Math.max(before.elo, before.best)) say(`${user.name} passes ${mark} for the first time`);
  const place = [1, 10, 50, 100, 500, 1000].find((n) => rank <= n && before.rank > n);
  if (place) say(place === 1 ? `${user.name} is the highest-rated player in the world` : `${user.name} enters the world top ${place}`);
  return out;
}

/** A league as compact JSON: only what differs from the starting pool. */
export interface PackedLeague {
  readonly v: 1; readonly seed: number; readonly startYear: number; readonly nextId: number;
  /** Starting players who have left. */
  readonly gone: readonly number[];
  /** Classical, rapid and blitz, one after another for each player: changes for starting players, full ratings for newcomers. */
  readonly ratings: readonly number[];
  readonly titles: readonly (readonly [number, AnyTitle])[];
  /** Newcomers: number, name, country, birth year, peak. */
  readonly joined: readonly (readonly [number, string, string, number, number])[];
  readonly born: readonly (readonly [number, number])[];
  readonly peaks: readonly (readonly [number, number])[];
  /** The player and retired characters. */
  readonly whole: readonly LeaguePlayer[];
  readonly headToHead: Record<number, HeadToHead>; readonly rival: number | null;
}
export function packLeague(league: League): PackedLeague {
  const base = createLeague(league.seed, league.startYear), ratings: number[] = [], titles: [number, AnyTitle][] = [], joined: [number, string, string, number, number][] = [], born: [number, number][] = [], peaks: [number, number][] = [], whole: LeaguePlayer[] = [];
  for (const p of league.players) {
    const peak = league.peaks.get(p.id), r = p.ratings;
    if (p.id === USER || p.legacy) { whole.push(p); if (peak !== undefined) peaks.push([p.id, peak]); continue; }
    const old = base.byId.get(p.id), o = old?.ratings ?? { classical: 0, rapid: 0, blitz: 0 };
    ratings.push(r.classical - o.classical, r.rapid - o.rapid, r.blitz - o.blitz);
    if (p.title !== (old?.title ?? "")) titles.push([p.id, p.title]);
    if (!old) joined.push([p.id, p.name, p.country, p.birthYear, peak!]);
    else { if (p.birthYear !== old.birthYear) born.push([p.id, p.birthYear]); if (peak !== base.peaks.get(p.id)) peaks.push([p.id, peak!]); }
  }
  const { seed, startYear, nextId, headToHead, rival } = league;
  return { v: 1, seed, startYear, nextId, gone: base.players.filter((p) => !league.byId.has(p.id)).map((p) => p.id), ratings, titles, joined, born, peaks, whole, headToHead, rival };
}
export function unpackLeague(saved: PackedLeague): League {
  const league = createLeague(saved.seed, saved.startYear);
  removePlayers(league, new Set(saved.gone));
  for (const [id, name, country, birthYear, peak] of saved.joined) {
    league.players.push({ id, name, ...newcomerLook(league, id, country), title: "", birthYear, ratings: { classical: 0, rapid: 0, blitz: 0 } });
    league.peaks.set(id, peak);
  }
  league.byId = new Map(league.players.map((p) => [p.id, p]));
  league.players.forEach((p, i) => { const [c, r, b] = saved.ratings.slice(i * 3, i * 3 + 3); p.ratings = { classical: p.ratings.classical + c!, rapid: p.ratings.rapid + r!, blitz: p.ratings.blitz + b! }; });
  for (const [id, title] of saved.titles) league.byId.get(id)!.title = title;
  for (const [id, year] of saved.born) league.byId.get(id)!.birthYear = year;
  for (const [id, peak] of saved.peaks) league.peaks.set(id, peak);
  for (const p of saved.whole) { const copy = structuredClone(p); league.players.push(copy); league.byId.set(p.id, copy); }
  league.players.sort((a, b) => a.id - b.id);
  league.nextId = saved.nextId; league.headToHead = structuredClone(saved.headToHead); league.rival = saved.rival;
  return league;
}
