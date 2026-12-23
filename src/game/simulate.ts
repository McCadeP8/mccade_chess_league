/**
 * The result of a game nobody watches, from the two ratings. Fitted to 149,000
 * real rated games (Lichess broadcasts, July to November 2026): scores follow
 * the Elo formula with White worth about 30 points, and draws get commoner
 * with strength and rarer as the rating gap grows.
 */
import type { Rng } from "../chess/rng";
import type { Speed } from "../players/pool";
import { expectedScore, type Score } from "./elo";

export const WHITE_EDGE = 30;
/** Draws between equal players, by average rating. */
const DRAWS: readonly (readonly [number, number])[] = [[800, 0.1], [1550, 0.235], [1850, 0.3], [2100, 0.355], [2300, 0.44], [2475, 0.54], [2620, 0.55], [2800, 0.6]];
/** Faster games are drawn less often (an estimate: the fitted games are mostly classical). */
const SPEED: Record<Speed, number> = { classical: 1, rapid: 0.8, blitz: 0.6 };

export function drawBase(mean: number): number {
  for (let i = 1; i < DRAWS.length; i++) {
    const [x1, y1] = DRAWS[i]!, [x0, y0] = DRAWS[i - 1]!;
    if (mean <= x1) return y0 + (Math.max(0, mean - x0) / (x1 - x0)) * (y1 - y0);
  }
  return DRAWS[DRAWS.length - 1]![1];
}
export function odds(white: number, black: number, speed: Speed = "classical"): { win: number; draw: number; loss: number } {
  const e = expectedScore(white + WHITE_EDGE, black);
  // Never more draws than the score leaves room for.
  const draw = Math.min(drawBase((white + black) / 2) * SPEED[speed] * 4 * e * (1 - e), 1.7 * Math.min(e, 1 - e));
  return { win: e - draw / 2, draw, loss: 1 - e - draw / 2 };
}
/** White's score. */
export function simulateGame(white: number, black: number, rng: Rng, speed: Speed = "classical"): Score {
  const { win, draw } = odds(white, black, speed), u = rng();
  return u < win ? 1 : u < win + draw ? 0.5 : 0;
}
/** What having twice the other side's time is worth, in rating points (an estimate). */
export const TIME_EDGE = 150;
/** White's score in an armageddon game, where White starts with more time and a draw wins for Black. */
export const simulateArmageddon = (white: number, black: number, whiteMs: number, blackMs: number, rng: Rng, speed: Speed = "blitz"): Score =>
  simulateGame(white + TIME_EDGE * Math.log2(whiteMs / Math.max(1000, blackMs)), black, rng, speed);
