/** The shape of a career. All plain data: it is saved as JSON. */
import type { Player, Ratings, Speed } from "../players/pool";
import type { AnyTitle } from "../tournament/types";

export const SKILLS = ["Openings", "Calculation", "Tactics", "Positional", "Endgame", "Time management", "Composure", "Stamina"] as const;
export type Skill = (typeof SKILLS)[number];
export type Skills = Record<Skill, number>;

/** Weeks run 1 to 52. Careers begin in week 1 of 2027. */
export interface GameDate { readonly year: number; readonly week: number }
export const monthOf = (week: number) => Math.min(12, Math.floor((week - 1) / 4.345) + 1);

/** Anyone in the league, the user included (id 0), so choosing a field treats everyone alike. */
export interface LeaguePlayer extends Omit<Player, "title" | "ratings"> { title: AnyTitle; ratings: Ratings; birthYear: number; /** A retired career's character, still playing. */ legacy?: boolean }

/** A top finish worth remembering: who came 1st, 2nd, 3rd... in which event, when. */
export interface Honour { readonly event: string; readonly year: number; readonly week: number; readonly placings: readonly number[]; readonly section?: string; readonly country?: string }
export interface CircuitResult { readonly id: number; readonly year: number; readonly event: string; readonly points: number }
export interface News { readonly year: number; readonly week: number; readonly kind: "upset" | "title" | "winner" | "you" | "league" | "champion"; readonly text: string; readonly players?: readonly number[] }

export interface Puzzle {
  readonly id: string; readonly fen: string;
  /** SAN of the best move, others just as good, and the line that follows. */
  readonly best: string; readonly also: readonly string[]; readonly line: readonly string[];
  readonly skill: Skill; readonly played: string; readonly loss: number; readonly from: string;
  /** Days since the career began when it next comes up; times solved in a row: 3 days, then 10, then 30. */
  due: number; solved: number;
}
export interface Norm { readonly title: "IM" | "GM"; readonly event: string; readonly year: number; readonly games: number; readonly performance: number; readonly qualifying: boolean }
export type { Speed };
