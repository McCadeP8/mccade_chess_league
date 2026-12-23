/** Placement: five games that find your level before the career starts. */
import { expectedScore, type Score } from "../game/elo";

export interface PlacementGame { readonly opponent: number; readonly score: Score }
export const PLACEMENT_GAMES = 5, FIRST_OPPONENT = 1200, MIN_START = 800, MAX_START = 2200;
const STEPS = [400, 200, 100, 50] as const;

/** The rating to aim for in the next game: up after a win, down after a loss, the same after a draw. */
export const nextOpponent = (scores: readonly Score[]) => scores.slice(0, STEPS.length).reduce<number>((r, s, i) => r + STEPS[i]! * (2 * s - 1), FIRST_OPPONENT);

/** The rating that best explains the results, with one pretend draw against the average opponent so a clean sweep still gives a number. */
export function startingRating(games: readonly PlacementGame[]): number {
  if (!games.length) return FIRST_OPPONENT;
  const average = games.reduce((s, g) => s + g.opponent, 0) / games.length;
  const all = [...games, { opponent: average, score: 0.5 }], scored = all.reduce((s, g) => s + g.score, 0);
  // The likeliest rating is the one whose expected score equals the real one; expected score only rises with rating.
  let low = MIN_START, high = MAX_START;
  for (let i = 0; i < 40; i++) {
    const mid = (low + high) / 2;
    if (all.reduce((s, g) => s + expectedScore(mid, g.opponent), 0) < scored) low = mid; else high = mid;
  }
  return Math.round((low + high) / 2);
}
