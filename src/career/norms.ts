/** Title norms by the FIDE title regulations of 2024 (handbook.fide.com/chapter/B012024), and the titles they lead to. */
import type { Score } from "../game/elo";
import type { AnyTitle } from "../tournament/types";
import type { Norm } from "./types";

export type NormTitle = "IM" | "GM";
export interface NormEvent {
  readonly name: string; readonly year: number;
  readonly classical: boolean;
  readonly doubleRoundRobin?: boolean;
  /** National championships and some large international Swisses: opponents may come from anywhere. */
  readonly foreignExempt?: boolean;
  /** The World Cup: 8 games are enough, and count as 9. */
  readonly worldCup?: boolean;
  /** A large Swiss (see bigSwiss), a national championship final or a World Championship qualifier. */
  readonly qualifying?: boolean;
}
export interface NormOpponent {
  /** Needed when you meet someone twice, so that they count as one opponent. Without it every game is a new one. */
  readonly id?: number;
  readonly rating: number; readonly title: AnyTitle; readonly country: string;
}
export interface NormGame extends NormOpponent { readonly score: Score; /** Default true: is the opponent rated? */ readonly rated?: boolean; /** Also for a game won by forfeit. */ readonly bye?: boolean }
export type NormRule = "classical" | "games" | "score" | "performance" | "average" | "titled" | "fm" | "countries" | "own" | "single";
export interface NormResult {
  readonly pass: boolean; readonly title: NormTitle;
  readonly performance: number; readonly average: number; readonly score: number;
  /** Games played that count, and how many of the 27 they are worth. */
  readonly played: number; readonly games: number;
  readonly failed: readonly { readonly rule: NormRule; readonly text: string }[];
}

export const NORM_GAMES = 27;
export const NORM_RULES = { IM: { performance: 2450, average: 2230, floor: 2050 }, GM: { performance: 2600, average: 2380, floor: 2200 } } as const;

/** Section 1.4.9: rating difference for a score of 50%, 51%, ... 100%. Below 50% it is the same with a minus sign. */
const DP = [
  0, 7, 14, 21, 29, 36, 43, 50, 57, 65, 72, 80, 87, 95, 102, 110, 117, 125, 133, 141, 149, 158, 166, 175, 184, 193,
  202, 211, 220, 230, 240, 251, 262, 273, 284, 296, 309, 322, 336, 351, 366, 383, 401, 422, 444, 470, 501, 538, 589, 677, 800,
] as const;
/** Score percentage, a whole number from 0 to 100, to rating difference. */
export const ratingDifference = (percent: number) => (percent >= 50 ? DP[percent - 50]! : -DP[50 - percent]!);

/** Is a Swiss large and strong enough to be a qualifying event? */
export const bigSwiss = (ratings: readonly number[]) => ratings.length >= 40 && ratings.reduce((s, r) => s + r, 0) / ratings.length >= 2000;

const half = (n: number) => `${n >= 1 || n === 0 ? Math.floor(n) : ""}${n % 1 ? "½" : ""}`;
const count = <T,>(xs: readonly T[], f: (x: T) => boolean) => xs.filter(f).length;

export function checkNorm({ event, games, userCountry, title }: { readonly event: NormEvent; readonly games: readonly NormGame[]; readonly userCountry: string; readonly title: NormTitle }): NormResult {
  const need = NORM_RULES[title];
  const counted = games.filter((g) => !g.bye && g.rated !== false);
  const played = counted.length, score = counted.reduce((s, g) => s + g.score, 0);
  const seen = new Set<number>();
  const opponents = counted.filter((g) => g.id === undefined || (!seen.has(g.id) && !!seen.add(g.id)));
  const n = opponents.length;

  // Only the lowest-rated opponent is raised to the floor, in every game against them.
  const lowest = opponents.reduce<NormGame | undefined>((low, g) => (!low || g.rating < low.rating ? g : low), undefined);
  const rating = (g: NormGame) => (lowest && (g === lowest || (g.id !== undefined && g.id === lowest.id)) ? Math.max(need.floor, g.rating) : g.rating);
  const average = played ? Math.round(counted.reduce((s, g) => s + rating(g), 0) / played) : 0;
  const performance = played ? average + ratingDifference(Math.round((score * 100) / played)) : 0;

  const failed: { rule: NormRule; text: string }[] = [];
  const check = (ok: boolean, rule: NormRule, text: string) => { if (!ok) failed.push({ rule, text }); };
  const minimum = event.worldCup ? 8 : 9;
  check(event.classical, "classical", "Only classical games count for a norm");
  check(played >= minimum, "games", `At least ${minimum} games against rated opponents are needed; you played ${played}`);
  if (played) {
    check(score * 100 >= 35 * played, "score", `A score of at least 35% is needed; you scored ${half(score)} out of ${played}`);
    check(performance >= need.performance, "performance", `A performance of ${need.performance} is needed; yours was ${performance}`);
    check(average >= need.average, "average", `Your opponents must average ${need.average}; yours averaged ${average}`);
    const titled = count(opponents, (g) => g.title === "GM" || (title === "IM" && g.title === "IM"));
    const wanted = Math.max(3, Math.ceil(n / (event.doubleRoundRobin ? 2 : 3)));
    check(titled >= wanted, "titled", `At least ${wanted} opponents must be ${title === "GM" ? "GMs" : "IMs or GMs"}; you met ${titled}`);
    const fm = count(opponents, (g) => g.title === "GM" || g.title === "IM" || g.title === "FM");
    check(fm * 2 >= n, "fm", `At least half of your opponents must be FM or higher; ${fm} of ${n} were`);
    if (!event.foreignExempt) {
      const from = new Map<string, number>();
      for (const g of opponents) from.set(g.country, (from.get(g.country) ?? 0) + 1);
      const own = from.get(userCountry) ?? 0, abroad = from.size - (own ? 1 : 0);
      check(abroad >= 2, "countries", `Opponents from at least two other countries are needed; you met ${abroad}`);
      check(own * 5 <= n * 3, "own", `At most three fifths of your opponents may be from your own country; ${own} of ${n} were`);
      const [most, top] = [...from].reduce((a, b) => (b[1] > a[1] ? b : a));
      check(top * 3 <= n * 2, "single", `At most two thirds of your opponents may be from one country; ${top} of ${n} were from ${most}`);
    }
  }
  // Long events count as 13 games, and the World Cup's 8 as 9.
  return { pass: !failed.length, title, performance, average, score, played, games: event.worldCup && played === 8 ? 9 : Math.min(13, played), failed };
}

/** The best norm an event gave you, ready to save. A GM norm is an IM norm too, so one is enough. */
export function normEarned(event: NormEvent, games: readonly NormGame[], userCountry: string): Norm | null {
  for (const title of ["GM", "IM"] as const) {
    const r = checkNorm({ event, games, userCountry, title });
    if (r.pass) return { title, event: event.name, year: event.year, games: r.games, performance: r.performance, qualifying: !!event.qualifying };
  }
  return null;
}

export interface TrackerInput {
  readonly event: NormEvent; readonly games: readonly NormGame[]; readonly userCountry: string; readonly title: NormTitle;
  /** Opponents still to come, known or estimated. */
  readonly remaining: readonly NormOpponent[];
}
export interface TrackerResult { /** Points still needed, 0 when it is safe, or null when out of reach. */ readonly need: number | null; readonly text: string }

/** What you still need, found by trying every score from your remaining games. */
export function normTracker({ event, games, userCountry, title, remaining }: TrackerInput): TrackerResult {
  const n = remaining.length;
  const finish = (points: number) => checkNorm({ event, userCountry, title, games: [...games, ...remaining.map((o, i): NormGame => ({ ...o, score: points - i >= 1 ? 1 : points - i === 0.5 ? 0.5 : 0 }))] });
  for (let points = 0; points <= n; points += 0.5) {
    if (!finish(points).pass) continue;
    const last = n === 1 ? "your last game" : `your last ${n} games`;
    return { need: points, text: `${title} norm: ${n === 0 ? "made" : points === 0 ? `safe, whatever happens in ${last}` : `${half(points)} from ${last}`}` };
  }
  return { need: null, text: `${title} norm: ${n === 0 ? "missed" : "out of reach"}. ${finish(n).failed[0]!.text}` };
}

const RANK: Record<AnyTitle, number> = { "": 0, CM: 1, NM: 2, FM: 3, IM: 4, GM: 5 };
/** Do these norms cover 27 games, one of them from a qualifying event? An event counts once. */
export function normsComplete(norms: readonly Norm[], title: NormTitle): boolean {
  const events = new Map<string, Norm>();
  for (const norm of norms) if (norm.title === title || norm.title === "GM") events.set(`${norm.event}|${norm.year}`, norm);
  const all = [...events.values()];
  return all.some((x) => x.qualifying) && all.reduce((s, x) => s + x.games, 0) >= NORM_GAMES;
}
/** New titles, lowest first. Peak is the highest classical rating reached in tournaments: placement does not count. */
export function titlesEarned(peak: number, norms: readonly Norm[], current: AnyTitle): ("NM" | NormTitle)[] {
  const due: ("NM" | NormTitle)[] = [];
  if (peak >= 2200) due.push("NM");
  if (peak >= 2400 && normsComplete(norms, "IM")) due.push("IM");
  if (peak >= 2500 && normsComplete(norms, "GM")) due.push("GM");
  return due.filter((t) => RANK[t] > RANK[current]);
}
