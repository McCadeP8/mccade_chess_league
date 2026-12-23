/**
 * Who plays in what. Fields are filled in the order the rules give, skipping
 * anyone already in, and the player (id 0) is chosen exactly as anyone else is.
 * Where the rules say "at random", invitations are drawn by a lottery fixed by
 * the league, event and year, so asking twice gives the same answer.
 */
import { createRng, type Rng } from "../chess/rng";
import { CATALOGUE, sectionsFor, type CatalogueEvent } from "../tournament/catalogue";
import { USER } from "../tournament/types";
import { EVENT_NAMES, hasDeclined, nextCandidates, qualifiers, resultOf, SPEC_ID, weekNumber, type EventId, type World } from "./cycle";
import { hash, rankings } from "./league";
import type { LeaguePlayer } from "./types";

export type Via = "rating" | "invitation" | "qualification";
/** Someone's place in a field, and what earned it. */
export interface Place { readonly id: number; readonly via: Via; readonly why: string }
export interface FieldOptions {
  /** true: the player has entered or accepted, so they get a place. false: they are not playing. Left out: as the rules decide. */
  readonly user?: boolean;
  /** An open's section by name, such as "Under 1800". The one for the player's rating, or the top one, if left out. */
  readonly section?: string;
  /** National and state championships, club nights and local opens. The player's own country if left out. */
  readonly country?: string;
}
const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const elo = (p: LeaguePlayer) => p.ratings.classical;
const master = (p: LeaguePlayer) => p.title === "GM" || p.title === "IM", titled = (p: LeaguePlayer) => master(p) || p.title === "FM";
function sample<T>(from: readonly T[], n: number, rng: Rng): T[] {
  const xs = [...from], k = Math.min(n, xs.length);
  for (let i = 0; i < k; i++) { const j = i + Math.floor(rng() * (xs.length - i)); [xs[i], xs[j]] = [xs[j]!, xs[i]!]; }
  return xs.slice(0, k);
}
/** Winners of an event in the past year, latest first. */
const winners = (world: World, event: EventId) => world.honours.filter((h) => h.event === event && !/^under/i.test(h.section ?? "") && weekNumber(world) - weekNumber(h) <= 52).map((h) => h.placings[0]!).reverse();
/** The latest year's result: last season's, or this season's if already played. */
const latest = (world: World, event: EventId) => resultOf(world, event, world.year) ?? resultOf(world, event, world.year - 1);

/** Opponents who make a norm possible for `seeker`: enough titles, strong enough, from enough countries. */
function normField(world: World, gm: boolean, seeker: LeaguePlayer, rng: Rng): LeaguePlayer[] {
  const all = world.league.players.filter((p) => p.id !== seeker.id && p.id !== USER);
  const band = (lo: number, hi: number, ok: (p: LeaguePlayer) => boolean) => all.filter((p) => elo(p) >= lo && elo(p) <= hi && ok(p));
  const groups: [LeaguePlayer[], number][] = gm
    ? [[band(2380, 2560, (p) => p.title === "GM"), 4], [band(2340, 2500, (p) => p.title === "IM"), 3], [band(2320, 2450, titled), 2]]
    : [[band(2260, 2460, master), 4], [band(2200, 2360, titled), 3], [band(2200, 2350, () => true), 2]];
  const [low, high] = gm ? [2395, 2470] : [2245, 2330];
  for (let tries = 0; tries < 2000; tries++) {
    const field = groups.flatMap(([from, n]) => sample(from, n, rng)), average = mean(field.map(elo)), from = new Map<string, number>();
    for (const p of field) from.set(p.country, (from.get(p.country) ?? 0) + 1);
    from.delete(seeker.country);
    if (new Set(field).size === 9 && average >= low! && average <= high! && from.size >= 3 && Math.max(...from.values()) <= 4 && field.filter((p) => p.country === seeker.country).length <= 4) return field;
  }
  throw new Error("No field allows a norm");
}

/** An event's field with the reason for each place, in the order they were filled. */
export function pickField(event: EventId, world: World, rng: Rng, opts: FieldOptions = {}): Place[] {
  const { league, year } = world, user = league.byId.get(USER), champion = world.champions.classical;
  const out = user !== undefined && opts.user === undefined && hasDeclined(world, event), places = new Map<number, Place>();
  const listed: CatalogueEvent = CATALOGUE[SPEC_ID[event]];
  let size = listed.fieldSize;
  const barred = new Set<number>(opts.user === false || out ? [USER] : []);
  const add = (via: Via, why: string, ids: readonly (number | null | undefined)[], most = Infinity) => {
    for (const id of ids) {
      if (places.size >= size || most <= 0) return;
      if (id === null || id === undefined || places.has(id) || barred.has(id) || !league.byId.has(id)) continue;
      places.set(id, { id, via, why }); most--;
    }
  };
  const enter = () => { if (opts.user) add("rating", "Entered", [USER]); else barred.add(USER); };
  const finish = () => {
    // An accepted invitation holds even if the ratings have moved since: the last one in makes way.
    if (opts.user && user && !places.has(USER)) { if (places.size >= size) places.delete([...places.keys()].at(-1)!); places.set(USER, { id: USER, via: "invitation", why: "Invited" }); }
    return [...places.values()];
  };
  const ids = (ps: readonly LeaguePlayer[]) => ps.map((p) => p.id);
  const list = () => rankings(league), draw = (ps: readonly LeaguePlayer[]) => ids([...ps].sort((a, b) => hash(league.seed, event, year, a.id) - hash(league.seed, event, year, b.id)));
  const country = opts.country ?? user?.country ?? "United States", champions = () => Object.values(world.national);
  /** An open event: a random crowd from a rating range, mostly local if it says so. */
  const crowd = (from: number, to: number, local: number) => {
    const near = league.players.filter((p) => p.id !== USER && elo(p) >= from && elo(p) <= to), home = near.filter((p) => p.country === country);
    add("rating", "Entered", ids(sample(home, Math.round(size * local), rng)));
    add("rating", "Entered", ids(sample(near, size * 2, rng)));
  };
  /** The rival turns up at many of the same events. */
  const rivalToo = (from: number, to: number) => { const r = league.rival === null ? undefined : league.byId.get(league.rival); if (r && opts.user && elo(r) >= from && elo(r) < to && rng() < 0.6) add("rating", "Entered", [r.id]); };

  switch (event) {
    case "tata-masters":
      add("qualification", "Won last year's Challengers", [resultOf(world, "tata-challengers", year - 1)?.placings[0]]);
      add("invitation", "World Champion", [champion]);
      add("invitation", "Invited from the world's top 20", draw(list().slice(0, 20)));
      add("rating", "Next by rating", ids(list().slice(20, 60)));
      return finish();
    case "tata-challengers": {
      for (const p of pickField("tata-masters", world, rng, opts.user === true ? { user: false } : { ...opts })) barred.add(p.id);
      add("qualification", "Won an international open", winners(world, "international-open"), 4);
      add("invitation", "Invited from those rated 2550 to 2680", draw(league.players.filter((p) => elo(p) >= 2550 && elo(p) <= 2680)));
      return finish();
    }
    case "norway":
      add("invitation", "World Champion", [champion]);
      add("qualification", "Won Tata Steel", [resultOf(world, "tata-masters", year)?.placings[0]]);
      add("rating", "By rating", ids(list().slice(0, 20)));
      return finish();
    case "grand-swiss":
      if (champion !== null) barred.add(champion);
      add("rating", "Top 100 by rating", ids(list().filter((p) => !barred.has(p.id)).slice(0, 100)));
      add("qualification", "Won an international open or national championship", [...winners(world, "international-open"), ...champions().sort((a, b) => (league.byId.get(b)?.ratings.classical ?? 0) - (league.byId.get(a)?.ratings.classical ?? 0))], 10);
      add("invitation", "Invited from those rated 2500 or more", draw(league.players.filter((p) => elo(p) >= 2500)));
      return finish();
    case "world-cup": {
      if (champion !== null) barred.add(champion);
      const byRating = ids(list().filter((p) => !barred.has(p.id)));
      add("qualification", "National champion", champions());
      add("rating", "Top 100 by rating", byRating.slice(0, 100));
      add("rating", "By rating", byRating.slice(100));
      return finish();
    }
    case "candidates":
      for (const q of qualifiers(world, year, { fill: true, user: opts.user !== false })) add("qualification", q.route, [q.id]);
      return finish();
    case "world-championship":
      add("qualification", "World Champion", [champion]);
      add("qualification", "Won the Candidates", [world.challenger]);
      // If either cannot play, the next from the Candidates steps in.
      add("qualification", "Next from the Candidates", resultOf(world, "candidates", year)?.placings ?? []);
      add("rating", "By rating", ids(list().slice(0, 10)));
      return finish();
    case "world-rapid": case "world-blitz": {
      const speed = event === "world-rapid" ? "rapid" : "blitz", best = (p: LeaguePlayer) => Math.max(p.ratings.classical, p.ratings.rapid, p.ratings.blitz);
      const strong = league.players.filter((p) => best(p) >= 2550);
      if (user && best(user) >= 2550) add("rating", "Rated 2550 or more", [USER]);
      add("qualification", "Medalist last year", resultOf(world, event, year - 1)?.placings.slice(0, 3) ?? []);
      add("qualification", "National champion", champions());
      // Random, but someone 80 points stronger is about three times as likely to come out ahead.
      add("rating", "Rated 2550 or more", strong.map((p) => ({ id: p.id, key: -Math.log(Math.max(1e-12, rng())) / Math.exp(best(p) / 73) })).sort((a, b) => a.key - b.key).map((x) => x.id));
      add("invitation", "Wild card", ids(sample(league.players.filter((p) => p.id !== USER && master(p) && best(p) < 2550 && p.ratings[speed] >= 2450), 40, rng)));
      return finish();
    }
    case "speed-chess": {
      const online = resultOf(world, "speed-qualifier", year)?.placings ?? [];
      add("qualification", "Finalist last year", latest(world, "speed-chess")?.placings.slice(0, 2) ?? []);
      size = 8; add("rating", "Top blitz rating", ids(rankings(league, "blitz").slice(0, 20)));
      size = 16; add("qualification", "Came through the qualifier", online);
      add("rating", "Next by blitz rating", ids(rankings(league, "blitz").slice(0, 60)));
      return finish();
    }
    case "speed-qualifier": {
      // Those with a place already stay away.
      for (const p of [...(latest(world, "speed-chess")?.placings.slice(0, 2) ?? []), ...ids(rankings(league, "blitz").slice(0, 8))]) if (p !== USER) barred.add(p);
      enter();
      const all = rankings(league, "blitz").filter((p) => p.id !== USER && p.title !== "");
      add("rating", "Entered", ids(sample(all.slice(0, 200), 60, rng)));
      add("rating", "Entered", ids(sample(all.slice(200), size, rng)));
      return finish();
    }
    case "national-championship": {
      add("qualification", "Last year's national champion", [world.national[country]]);
      add("qualification", "State champion", [world.state[country]]);
      const home = league.players.filter((p) => p.country === country).sort((a, b) => elo(b) - elo(a) || a.id - b.id);
      add("rating", `Among the top players in ${country}`, ids(home));
      if (places.size >= size) return finish();
      const level = mean([...places.keys()].map((id) => elo(league.byId.get(id)!)));
      add("invitation", "Guest", ids(league.players.filter((p) => p.id !== USER && p.country !== country).sort((a, b) => Math.abs(elo(a) - level) - Math.abs(elo(b) - level))));
      return finish();
    }
    case "olympiad": {
      const teams = olympiadTeams(world, opts.user !== false && !out);
      size = teams.length * 5;
      for (const t of teams) add("rating", `One of the top five in ${t.country}`, t.ids);
      return finish();
    }
    case "club-night": {
      enter();
      const top = Math.max(1600, opts.user && user ? elo(user) + 50 : 0);
      rivalToo(0, 9999);
      // A club has regulars: the same forty or so locals, whoever turns up tonight.
      const near = (p: LeaguePlayer) => p.id !== USER && elo(p) >= 800 && elo(p) <= top, home = league.players.filter((p) => near(p) && p.country === country);
      add("rating", "Club member", ids(sample(home.sort((a, b) => hash(league.seed, "club", a.id) - hash(league.seed, "club", b.id)).slice(0, 40), 20, rng)));
      add("rating", "Visitor", ids(sample(league.players.filter(near), size * 2, rng)));
      return finish();
    }
    case "local-open": case "state-championship": case "national-open": {
      const all = listed.sections!, s = all.find((x) => x.name === opts.section) ?? (opts.user && user ? all[sectionsFor(listed, elo(user)).at(-1)!] : undefined) ?? all[0]!;
      const [from, to] = s.typical, top = Math.min(to, (s.maxElo ?? 9999) - 1);
      size = s.fieldSize; enter();
      rivalToo(from, Math.min(s.maxElo ?? 9999, to + 100));
      crowd(from, top, event === "state-championship" ? 1 : event === "local-open" ? 0.8 : 0.5);
      return finish();
    }
    case "international-open": {
      enter();
      rivalToo(2000, 9999);
      const all = league.players.filter((p) => p.id !== USER);
      // Real opens mix a few stars, many masters and a long tail.
      for (const [from, to, n] of [[2600, 2700, 8], [2500, 2599, 32], [2400, 2499, 52], [2300, 2399, 52], [2000, 2299, 80]] as const) add("rating", "Entered", ids(sample(all.filter((p) => elo(p) >= from && elo(p) <= to), n, rng)));
      return finish();
    }
    case "im-invitational": case "gm-invitational": {
      const gm = event === "gm-invitational";
      const seeker = opts.user && user ? user : sample(league.players.filter((p) => p.id !== USER && (gm ? p.title === "IM" && elo(p) >= 2400 : !master(p) && elo(p) >= 2250)), 1, rng)[0]!;
      add("rating", "Seeking a norm", [seeker.id]);
      add("invitation", "Invited", ids(normField(world, gm, seeker, rng)));
      return finish();
    }
  }
}
/** An event's field as player numbers. For the Olympiad, five from each country in turn. */
export const chooseField = (event: EventId, world: World, rng: Rng, opts?: FieldOptions): number[] => pickField(event, world, rng, opts).map((p) => p.id);
/** Each country's four boards and a reserve, strongest first. */
export function olympiadTeams(world: World, user = true): { country: string; ids: number[] }[] {
  const teams = new Map<string, number[]>();
  for (const p of rankings(world.league)) { if (p.id === USER && !user) continue; const t = teams.get(p.country) ?? []; if (t.length < 5) teams.set(p.country, [...t, p.id]); }
  return [...teams].map(([country, ids]) => ({ country, ids })).sort((a, b) => (a.country < b.country ? -1 : 1));
}

export interface Eligibility { readonly ok: boolean; readonly reason: string; readonly via?: Via }
/** What an event asks for when you do not have a place. */
const ASKS: Partial<Record<EventId, string>> = {
  "tata-masters": "Win the Challengers, become World Champion, or be drawn from the world's top 20", "tata-challengers": "Win an international open, or be drawn from those rated 2550 to 2680",
  norway: "Be World Champion, win Tata Steel, or be among the highest rated", "grand-swiss": "Reach the top 100, win an international open or your national championship, or be drawn from those rated 2500 or more",
  "world-cup": "Win your national championship, or be among the 200 or so highest rated", candidates: "Qualify through the World Cup, Grand Swiss, Circuit or rating list", "world-championship": "Win the Candidates",
  "world-rapid": "Be rated 2550 in any speed, or win your national championship", "world-blitz": "Be rated 2550 in any speed, or win your national championship", "speed-chess": "Be among the top eight at blitz, or come through the online qualifier",
  "national-championship": "Win the state championship, or be among the highest rated in your country", olympiad: "Be one of the five highest rated in your country",
};
/** Whether the player can play an event now, and what earned it. */
export function userEligible(event: EventId, world: World): Eligibility {
  const user = world.league.byId.get(USER);
  if (!user) return { ok: false, reason: "There is no player in this world" };
  if (hasDeclined(world, event)) return { ok: false, reason: "You declined the invitation" };
  const needs = (min: number): Eligibility => (elo(user) >= min ? { ok: true, reason: `Rated ${min} or more`, via: "rating" } : { ok: false, reason: `You need a rating of ${min}` });
  if ((event === "grand-swiss" || event === "world-cup") && world.champions.classical === USER) return { ok: false, reason: "The World Champion does not play in it" };
  switch (event) {
    case "candidates": {
      const q = qualifiers(world, nextCandidates(world)).find((x) => x.id === USER);
      return q ? { ok: true, reason: `Qualified: ${q.route}`, via: "qualification" } : { ok: false, reason: world.champions.classical === USER ? "The World Champion waits for the winner" : ASKS[event]! };
    }
    case "club-night": case "local-open": case "national-open": return { ok: true, reason: "Open to anyone", via: "rating" };
    case "state-championship": return { ok: true, reason: `Open to players from ${user.country}`, via: "rating" };
    case "international-open": return needs(2000);
    case "im-invitational": return needs(2200);
    case "gm-invitational": return needs(2350);
    case "speed-qualifier": return user.title ? { ok: true, reason: "Open to anyone with a title", via: "rating" } : { ok: false, reason: "You need a title" };
    case "world-championship": if (world.champions.classical !== USER && world.challenger !== USER && !resultOf(world, "candidates", world.year)) return { ok: false, reason: ASKS[event]! };
  }
  const place = pickField(event, world, createRng(1)).find((p) => p.id === USER);
  return place ? { ok: true, reason: place.why, via: place.via } : { ok: false, reason: ASKS[event] ?? `No place in the ${EVENT_NAMES[event]}` };
}
