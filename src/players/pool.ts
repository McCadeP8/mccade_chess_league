/**
 * The league: 10,000 players rated 800 to 2800, made from one fixed seed, so
 * everyone keeps their name, rating, title and style from visit to visit. The
 * top is the real world's, one for one: as many active grandmasters and
 * international masters as FIDE lists, at the ratings they really have.
 */
import { createRng, type Rng } from "../chess/rng";
import { COUNTRIES, displayLast, type CountryNames } from "./names";

export const POOL_SEED = 20261222;
export const POOL_SIZE = 10_000;
export const MIN_ELO = 800;
export const MAX_ELO = 2800;

export const SPEEDS = ["blitz", "rapid", "classical"] as const;
export type Speed = (typeof SPEEDS)[number];
export type Ratings = Record<Speed, number>;

export const STYLES = ["Attacker", "Tactician", "Positional", "Solid", "Grinder", "Trickster"] as const;
export type Style = (typeof STYLES)[number];
export const STYLE_TEXT: Record<Style, string> = {
  Attacker: "Goes after your king and will give up material to get there",
  Tactician: "Looks for checks, captures and combinations",
  Positional: "Prefers quiet moves and slowly improves the pieces",
  Solid: "Avoids risk, trades pieces, and is hard to beat",
  Grinder: "Heads for endgames and plays on in level positions",
  Trickster: "Picks offbeat openings and moves quickly",
};
export type Title = "GM" | "IM" | "FM" | "CM" | "";
export const TITLE_NAMES: Record<Exclude<Title, "">, string> = { GM: "Grandmaster", IM: "International Master", FM: "FIDE Master", CM: "Candidate Master" };

export interface Player {
  readonly id: number;
  readonly name: string;
  readonly country: string;
  readonly colors: { readonly main: string; readonly accent: string };
  readonly style: Style;
  readonly ratings: Ratings;
  /** Held for life, so a grandmaster can be rated below 2500, as many real ones are. */
  readonly title: Title;
  /** Thinking speed: below 1 is quick, above 1 is slow. */
  readonly tempo: number;
}

/** How chess players are spread across the countries we have names for. */
const WEIGHTS: Record<string, number> = {
  "United States": 16, India: 14, Russia: 13, Germany: 8, France: 6, Spain: 6, China: 5, Poland: 5, "United Kingdom": 5, Netherlands: 4, Italy: 4, Brazil: 3.5, Argentina: 3, Israel: 3,
  Philippines: 2.5, Vietnam: 2.5, Canada: 2.5, Sweden: 2, Australia: 1.5, Austria: 1.5, Belgium: 1.5, Mexico: 1.5, Finland: 1, Ireland: 1, Japan: 0.6, "South Korea": 0.6,
};
/** Active grandmasters by federation (FIDE, late 2026) where known; the rest are estimates. */
const MASTER_WEIGHTS: Record<string, number> = {
  Russia: 74, Germany: 74, India: 74, "United States": 73, France: 51, Poland: 46, Spain: 46, Israel: 43, China: 38, Netherlands: 33, "United Kingdom": 32, Argentina: 18, Italy: 13, Sweden: 12, Brazil: 11,
  Vietnam: 10, Austria: 9, Canada: 8, Australia: 8, Philippines: 7, Belgium: 6, Mexico: 6, Finland: 2, Ireland: 1, Japan: 0.5, "South Korea": 0.5,
};
function drawCountry(weights: Record<string, number>, rng: Rng): CountryNames {
  let left = rng() * COUNTRIES.reduce((s, c) => s + (weights[c.country] ?? 1), 0);
  for (const c of COUNTRIES) if ((left -= weights[c.country] ?? 1) < 0) return c;
  return COUNTRIES[0]!;
}

const normal = (rng: Rng) => Math.sqrt(-2 * Math.log(Math.max(1e-9, rng()))) * Math.cos(2 * Math.PI * rng());
const clamp = (v: number) => Math.round(Math.min(MAX_ELO, Math.max(MIN_ELO, v)));
const pick = <T,>(xs: readonly T[], rng: Rng) => xs[Math.floor(rng() * xs.length)]!;

/**
 * The real rating list from the top down to 2300: [place, rating]. Ratings of
 * places 10, 50 and 100 are FIDE's December 2026 top 100; how many active
 * players there are above 2700, 2600, 2500, 2400 and 2300 is November 2026.
 */
export const REAL_LIST: readonly (readonly [place: number, elo: number])[] = [[1, 2800], [10, 2751], [31, 2700], [50, 2664], [100, 2626], [148, 2600], [587, 2500], [1705, 2400], [4130, 2300]];
/** Below 2300 the real world has hundreds of thousands of players; the league keeps a cross-section: [from, to, players]. */
const BELOW: readonly (readonly [number, number, number])[] = [[2200, 2299, 1100], [2100, 2199, 480], [2000, 2099, 420], [1600, 1999, 1500], [1200, 1599, 1500], [800, 1199, 870]];
/**
 * Titles by rating. The totals are the real numbers of active players: 1,325
 * grandmasters and 2,460 international masters. How they spread over the bands
 * is an estimate.
 */
const TITLED: readonly { readonly from: number; readonly gm: number; readonly im: number; readonly fm: number; readonly cm: number }[] = [
  { from: 2500, gm: 560, im: 25, fm: 1, cm: 0 }, { from: 2400, gm: 520, im: 560, fm: 1, cm: 0 }, { from: 2300, gm: 210, im: 1250, fm: 1, cm: 0 },
  { from: 2200, gm: 35, im: 500, fm: 0.45, cm: 0.25 }, { from: 2100, gm: 0, im: 125, fm: 0.1, cm: 0.2 }, { from: 2000, gm: 0, im: 0, fm: 0, cm: 0.08 },
];

/** Every player's classical rating and title, strongest first. */
function ladder(rng: Rng): { elo: number; title: Title }[] {
  const elos: number[] = [];
  for (let i = 1; i < REAL_LIST.length; i++) {
    const [r0, e0] = REAL_LIST[i - 1]!, [r1, e1] = REAL_LIST[i]!;
    for (let r = i === 1 ? r0 : r0 + 1; r <= r1; r++) elos.push(Math.floor(e0 + ((e1 - e0) * Math.log(r / r0)) / Math.log(r1 / r0) + 1e-6));
  }
  for (const [from, to, n] of BELOW) for (let i = 0; i < n; i++) elos.push(from + Math.floor(rng() * (to - from + 1)));
  // The league always has someone right at the bottom of the scale.
  elos[elos.length - 1] = MIN_ELO;
  const rows = elos.map((elo) => ({ elo, title: "" as Title }));
  let ceiling = Infinity;
  for (const { from, gm, im, fm, cm } of TITLED) {
    // Within a band, higher ratings are likelier to have the higher title.
    const band = rows.filter((r) => r.elo >= from && r.elo < ceiling).map((row) => ({ row, s: row.elo + normal(rng) * (from === 2500 ? 12 : 45) })).sort((a, b) => b.s - a.s);
    band.forEach(({ row }, i) => { const u = i < gm + im ? 0 : rng(); row.title = i < gm ? "GM" : i < gm + im ? "IM" : u < fm ? "FM" : u < fm + cm ? "CM" : ""; });
    ceiling = from;
  }
  return rows;
}

export function createPool(seed = POOL_SEED): Player[] {
  const rng = createRng(seed);
  const rows = ladder(rng);
  // Shuffled, so a player's number says nothing about their strength.
  for (let i = rows.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [rows[i], rows[j]] = [rows[j]!, rows[i]!]; }
  const taken = new Set<string>();
  return rows.map(({ elo, title }, i) => {
    const master = title === "GM" || title === "IM";
    const style = pick(STYLES, rng);
    const home = drawCountry(master ? MASTER_WEIGHTS : WEIGHTS, rng);
    const women = rng() < (title === "GM" ? 0.025 : title === "IM" ? 0.05 : 0.14);
    let name = "";
    for (let tries = 0; !name || taken.has(name); tries++) {
      const initial = tries > 15 ? ` ${"ABCDEFGHJKLMNPRSTVW"[Math.floor(rng() * 19)]}.` : "";
      name = `${pick(women ? home.women : home.men, rng)}${initial} ${displayLast(pick(home.last, rng))}`;
    }
    taken.add(name);
    const hue = rng() * 360;
    // Everyone is a bit better at one speed than another; quick players at blitz.
    const tempo = Math.min(1.6, Math.max(0.55, 1 + normal(rng) * 0.22 - (style === "Trickster" ? 0.2 : 0) + (style === "Grinder" ? 0.12 : 0)));
    const spread = elo > 2300 ? 30 : 55;
    return {
      id: i + 1,
      name,
      country: home.country,
      colors: { main: `hsl(${hue.toFixed(0)} ${(35 + rng() * 40).toFixed(0)}% ${(18 + rng() * 12).toFixed(0)}%)`, accent: `hsl(${((hue + 60 + rng() * 240) % 360).toFixed(0)} ${(70 + rng() * 25).toFixed(0)}% ${(58 + rng() * 10).toFixed(0)}%)` },
      style,
      title,
      ratings: { classical: elo, rapid: clamp(elo + normal(rng) * spread), blitz: clamp(elo + normal(rng) * spread + (1 - tempo) * 90) },
      tempo,
    };
  });
}

/** A line describing a player: their title if they have one, or their level. */
export function levelOf(elo: number, title: Title = ""): string {
  if (elo >= 2700 && title === "GM") return "Super Grandmaster";
  if (title) return TITLE_NAMES[title];
  return elo >= 2200 ? "Master" : elo >= 2000 ? "Expert" : elo >= 1700 ? "Strong club player" : elo >= 1400 ? "Club player" : elo >= 1100 ? "Improver" : "Beginner";
}
