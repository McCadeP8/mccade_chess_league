/**
 * Solo strength: how strong you play before the game has shown you anything.
 * Average centipawn loss on qualifying moves, looked up in a table made by
 * measuring bots of known rating on the same kind of positions, with obvious
 * blunders locked as they are for you (src/insight/tools/soloTable.ts).
 */
import type { PositionAnalysis } from "./analyse";
import { helpedBy, type Schedule } from "./insight";

/** Losses are capped, so one catastrophe does not drown everything else. */
export const LOSS_CAP = 400;
/** [average loss, rating], worst first. 269 positions each, so a rating is good to about 100 points. */
export const TABLE: readonly (readonly [number, number])[] = [
  [112, 800], [91, 1000], [83, 1200], [69.5, 1400], [57, 1600], [45, 1800], [36, 2000], [29.5, 2200], [19.5, 2400], [12.5, 2600], [5.5, 2800],
];

/** A move's loss if it counts towards solo strength, or null: not from the bag, before anything helpful had appeared, and with a real choice to make. */
export function soloLoss(a: PositionAnalysis, s: Schedule, uci: string, thinkMs: number, fromBag: boolean): number | null {
  if (fromBag || a.moves.length < 2 || helpedBy(s, thinkMs)) return null;
  const best = a.moves.find((m) => m.uci === a.best)!, m = a.moves.find((x) => x.uci === uci);
  // A game already won or lost says little about strength.
  return !m || Math.abs(best.cp) >= 500 ? null : Math.min(LOSS_CAP, m.loss);
}
export interface Solo { readonly moves: number; readonly total: number }
export const NO_SOLO: Solo = { moves: 0, total: 0 };
export const addSolo = (s: Solo, loss: number | null): Solo => (loss === null ? s : { moves: s.moves + 1, total: s.total + loss });
/** The rating whose bots lose this much on average. */
export function ratingFor(loss: number): number {
  if (loss >= TABLE[0]![0]) return TABLE[0]![1];
  for (let i = 1; i < TABLE.length; i++) { const [x1, y1] = TABLE[i]!, [x0, y0] = TABLE[i - 1]!; if (loss >= x1) return y0 + ((x0 - loss) / (x0 - x1)) * (y1 - y0); }
  return TABLE[TABLE.length - 1]![1];
}
/** Null until there are enough moves to say anything (tune). */
export const soloStrength = (s: Solo, enough = 30): number | null => (s.moves < enough ? null : Math.round(ratingFor(s.total / s.moves) / 10) * 10);
