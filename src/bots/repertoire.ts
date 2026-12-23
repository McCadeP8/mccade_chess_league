/**
 * What each player plays in the opening. Nobody's repertoire is written down:
 * every player has a fixed personal taste for each move in each position,
 * mixed with how often players of their level really play it. So each player
 * keeps to their own openings from game to game, while the league as a whole
 * plays every opening about as often as real players do.
 */
import { Chess } from "chess.js";
import { bandOf } from "../chess/bookData";
import { bookMoves, hash, nameAt, plyOf, positionKey, type BookMove } from "../chess/openings";
import type { Rng } from "../chess/rng";
import type { Player, Speed, Style } from "../players/pool";

const lerp = (x: number, points: readonly (readonly [number, number])[]) => {
  if (x <= points[0]![0]) return points[0]![1];
  for (let i = 1; i < points.length; i++) { const [x1, y1] = points[i]!, [x0, y0] = points[i - 1]!; if (x <= x1) return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0); }
  return points[points.length - 1]![1];
};
/** How many half-moves of theory a rating knows: 5 moves for a beginner, 10 for a good club player, all 20 for a grandmaster. */
export const theory = (elo: number, speed: Speed = "rapid") => Math.min(40, lerp(elo, [[800, 10], [1200, 12], [1600, 16], [2000, 22], [2400, 34], [2500, 40]]) + (speed === "classical" && elo > 1600 ? 2 : 0));
/** How common a position must be (in the book's games) for a rating to have studied it. Grandmasters know them all. */
export const familiar = (elo: number) => Math.exp(lerp(elo, [[800, 3.7], [1200, 3], [1600, 2], [2000, 1], [2300, 0.3], [2500, 0]]));

/** Which openings a style is drawn to. */
const TASTE: Record<Style, readonly [RegExp, number][]> = {
  Attacker: [[/Gambit(?! Declined| Accepted)|Attack|King's Indian Defense|Najdorf|Dragon|Dutch|Benoni/, 2.2]],
  Tactician: [[/Open|Scotch|Sicilian|Vienna|Two Knights|Grünfeld/, 1.8]],
  Positional: [[/Catalan|English|Réti|Nimzo-Indian|Queen's Indian|Ruy Lopez|Queen's Gambit/, 2]],
  Solid: [[/Caro-Kann|French|London|Petrov|Russian Game|Slav|Berlin|Queen's Gambit Declined/, 2.4]],
  Grinder: [[/Exchange|Berlin|Slav|Caro-Kann|Catalan|Réti|Queen's Gambit Declined/, 2]],
  Trickster: [[/Gambit(?! Declined| Accepted)|Scandinavian|Alekhine|Trompowsky|Bird|Nimzo-Larsen|Budapest|Englund|Owen|Pirc|Modern Defense|Philidor/, 3]],
};

/** Gumbel noise: the largest log(count) + noise is each move with exactly its real frequency. */
const gumbel = (u: number) => -Math.log(-Math.log(Math.min(1 - 1e-9, Math.max(1e-9, u))));
const personal = (id: number, key: string, san: string) => (parseInt(hash(`${id}|${key}|${san}`), 36) % 1_000_003) / 1_000_003;

export interface Prep {
  /** The user's average score (0..1) in positions they have reached before, by position key. */
  readonly scores: ReadonlyMap<string, { readonly games: number; readonly score: number }>;
}
type Who = Pick<Player, "id" | "style"> & Partial<Pick<Player, "title">>;
/** A grandmaster keeps a grandmaster's opening knowledge, whatever their rating is now. */
const knows = (who: Who, elo: number) => (who.title === "GM" ? Math.max(elo, 2600) : elo);

function weigh(chess: Chess, who: Who, elo: number, options: readonly BookMove[], variety: number, rng: Rng, prep?: Prep): string | null {
  const key = positionKey(chess.fen()), band = bandOf(elo);
  let best: string | null = null, bestValue = -Infinity;
  for (const o of options) {
    // Mostly their own level's habits, with a little of everyone's.
    let weight = 0;
    if (o.counts) o.counts.forEach((n, i) => { weight += n * (i === band ? 1 : Math.abs(i - band) === 1 ? 0.12 : 0.01); });
    else if (elo >= 2150) weight = 1;
    // Masters don't repeat club players' mistakes.
    if (o.counts && band === 3 && !o.counts[3]) weight *= 0.05;
    // Everyone leans toward main lines; masters steer for lines they know to the end.
    if (!o.deep) weight *= elo >= 2450 ? 0.02 : 0.3;
    if (weight <= 0) continue;
    chess.move(o.san);
    const name = nameAt(chess.fen()), next = positionKey(chess.fen());
    chess.undo();
    if (name) for (const [pattern, pull] of TASTE[who.style]) if (pattern.test(name)) weight *= pull;
    // Preparation: steer for positions where you have scored badly before.
    const seen = prep?.scores.get(next);
    if (seen && elo >= 1800) weight *= Math.max(0.2, 1 + ((elo - 1500) / 300) * 1.2 * (0.55 - seen.score) * Math.min(1, seen.games / 2));
    const value = Math.log(weight) + gumbel(personal(who.id, key, o.san)) * (1 - variety) + gumbel(rng()) * variety;
    if (value > bestValue) { bestValue = value; best = o.san; }
  }
  return best;
}

/** The move a player knows here, or null once they are on their own. */
export function bookChoice(chess: Chess, who: Who, elo: number, speed: Speed, rng: Rng, prep?: Prep): string | null {
  elo = knows(who, elo);
  const ply = plyOf(chess);
  if (ply >= theory(elo, speed)) return null;
  const options = bookMoves(chess.fen());
  const seen = options.reduce((s, o) => s + (o.counts?.reduce((a, b) => a + b, 0) ?? 0), 0);
  if (!options.length || (seen < familiar(elo) && elo < 2500)) return null;
  // Beginners always play the same thing; grandmasters mix it up.
  return weigh(chess, who, elo, options, lerp(elo, [[800, 0.05], [1600, 0.15], [2200, 0.3], [2600, 0.45]]), rng, prep);
}

export interface Repertoire { readonly white: string[]; readonly e4: string[]; readonly d4: string[] }
const half = () => 0.5;
/** A scouting report: the openings this player heads for against the replies they meet most. */
export function repertoireOf(who: Who, elo: number): Repertoire {
  elo = knows(who, elo);
  const band = bandOf(elo), plies = elo < 1300 ? 5 : elo < 1900 ? 7 : 9;
  const common = (chess: Chess, n: number) => bookMoves(chess.fen()).map((m) => ({ san: m.san, n: m.counts?.[band] ?? 0 })).sort((a, b) => b.n - a.n).slice(0, n).map((m) => m.san);
  const report = (start: string[], white: boolean, width: number, most: number) => {
    const found: string[] = [];
    const follow = (moves: string[], branch: number) => {
      const chess = new Chess();
      moves.forEach((m) => chess.move(m));
      const mine = (chess.turn() === "w") === white;
      if (moves.length >= plies) { found.push(label(moves)); return; }
      let next: string[];
      if (mine) {
        const options = bookMoves(chess.fen()), first = weigh(chess, who, elo, options, 0, half);
        // Strong players have a second string at their first decision.
        const second = elo >= 2200 && moves.length === start.length ? weigh(chess, who, elo, options.filter((o) => o.san !== first), 0, half) : null;
        next = [first, second].filter((m): m is string => !!m);
      } else next = common(chess, branch);
      if (!next.length) { found.push(label(moves)); return; }
      next.forEach((m) => follow([...moves, m], mine ? branch : 1));
    };
    follow(start, width);
    return [...new Set(found.filter(Boolean))].slice(0, most);
  };
  const most = elo < 1300 ? 2 : elo < 2200 ? 3 : 4;
  return { white: report([], true, most, most), e4: report(["e4"], false, 2, elo < 2200 ? 2 : 3), d4: report(["d4"], false, 2, elo < 2200 ? 2 : 3) };
}
/** "Sicilian Defense: Najdorf Variation, English Attack" is a long way to say Najdorf: keep the first two parts. */
function label(moves: readonly string[]): string {
  const chess = new Chess();
  let name = "";
  for (const m of moves) { chess.move(m); name = nameAt(chess.fen()) ?? name; }
  return name.split(",")[0]!;
}
