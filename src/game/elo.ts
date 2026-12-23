/** Classical Elo, with the K-factors FIDE uses. */
export type Score = 0 | 0.5 | 1;

export const expectedScore = (mine: number, theirs: number) => 1 / (1 + 10 ** ((theirs - mine) / 400));

/** New players move quickly (40), established ones 20, and anyone at 2400 or more 10. */
export const kFactor = (rating: number, games: number) => (rating >= 2400 ? 10 : games < 30 ? 40 : 20);

export function ratingChange(mine: number, theirs: number, score: Score, games: number): number {
  return Math.round(kFactor(mine, games) * (score - expectedScore(mine, theirs)));
}
