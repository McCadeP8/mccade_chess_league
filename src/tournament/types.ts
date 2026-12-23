/** The shared shapes of every event. Everything here is plain data, so an event saves as JSON and replays from its seed. */
import type { Score } from "../game/elo";
import type { Ratings, Speed, Title } from "../players/pool";

/** The person playing the career. League players are numbered from 1. */
export const USER = 0;
export type AnyTitle = Title | "NM";

export interface Entrant {
  readonly id: number; readonly name: string; readonly country: string; readonly title: AnyTitle;
  /** The rating the event seeds and pairs by. */
  readonly elo: number;
  readonly ratings: Ratings;
}
export type Tiebreak = "direct" | "sonneborn" | "buchholz" | "buchholzCut1" | "aroCut1" | "wins" | "blacks" | "lots";
/** One rung of a playoff. "match": that many games. "suddenDeath": single games until one is won. */
export interface Stage { readonly kind: "match" | "suddenDeath" | "armageddon"; readonly games?: number; readonly tc: string }
/** White's and Black's starting time. With bidding, both offer how little time they would take to play Black. */
export interface ArmageddonRule { readonly whiteMs: number; readonly blackMs: number; readonly incrementMs: number; readonly bidding: boolean; readonly rebid?: boolean }

export type Format = "swiss" | "roundRobin" | "doubleRoundRobin" | "knockout" | "match" | "timedKnockout" | "teamSwiss";
export interface EventSpec {
  readonly id: string; readonly name: string; readonly format: Format;
  /** Swiss only. */
  readonly rounds?: number;
  /** Games in a match, or in each knockout pairing, before the playoff. */
  readonly games?: number;
  /** Time control id: see game/timeControls. */
  readonly tc: string; readonly speed: Speed;
  readonly scoring: "standard" | "norway";
  readonly tiebreaks: readonly Tiebreak[];
  readonly playoff: readonly Stage[] | null;
  /** A different ladder when at least this many players are tied. */
  readonly playoffMany?: { readonly from: number; readonly stages: readonly Stage[] };
  readonly armageddon?: ArmageddonRule;
  /** Speed Chess: back-to-back games until each segment's minutes run out. Semifinals onwards use the longer time. gameMinutes is a simulated game's usual length. */
  readonly segments?: readonly { readonly tc: string; readonly minutes: number; readonly lateMinutes: number; readonly gameMinutes: number }[];
  /** Norway Chess: a blitz round robin first, which decides who picks their starting number. */
  readonly prelude?: { readonly tc: string };
  /** World Blitz: the top players go on to a knockout. */
  readonly finals?: { readonly players: number; readonly games: number };
  readonly byes?: number;
  readonly thirdPlace?: boolean;
  readonly norms: boolean;
  /** Draws may not be offered before this move. */
  readonly drawFrom?: number;
  /** Whether games change official ratings. */
  readonly rated: boolean;
}

/** Something the user has to do before the event can go on. */
export type UserTurn =
  | { readonly kind: "game"; readonly opponent: number; readonly color: "w" | "b"; readonly tc: string; readonly speed: Speed; readonly label: string; readonly round: number;
      readonly playoff: boolean; readonly mustWin?: boolean; readonly mustDraw?: boolean; readonly drawFrom?: number;
      /** Armageddon: starting times, and a draw wins for Black. */
      readonly armageddon?: { readonly whiteMs: number; readonly blackMs: number; readonly incrementMs: number; /** What each side bid, if they did. */ readonly bids?: { readonly mine: number; readonly theirs: number } };
      /** Speed Chess: what is left of the segment, and the score so far. */
      readonly match?: { readonly remainingMs: number; readonly mine: number; readonly theirs: number } }
  | { readonly kind: "bid"; readonly opponent: number; readonly maxMs: number; readonly label: string; readonly again?: boolean }
  /** Norway Chess: choose a starting number from those left. */
  | { readonly kind: "number"; readonly free: readonly number[]; readonly label: string };
/** What the user did. A game's score is the user's own (0.5 for any draw, armageddon included). usedMs is the time used on both clocks, for Speed Chess. */
export type UserAction = { readonly kind: "game"; readonly score: Score; readonly usedMs?: number } | { readonly kind: "bid"; readonly ms: number } | { readonly kind: "number"; readonly number: number };

export interface GameLog { readonly round: number; readonly white: number; readonly black: number; readonly score: Score; readonly tc: string; readonly speed: Speed; readonly kind: "main" | "prelude" | "playoff"; readonly board?: number;
  /** The score is White's, and a draw won the game for Black. */
  readonly armageddon?: boolean }
export interface Row { readonly id: number; readonly rank: number; readonly score: number; readonly games: number; /** In the order the event lists them. */ readonly tiebreaks: readonly number[];
  /** Olympiad: the row is a team, id is its number (not a player's), score is match points and tiebreaks are board points, Buchholz. */
  readonly team?: string }
