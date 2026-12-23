/** Guess the move: real games by elite players, stored in public/famous.json (built by cli/buildFamous). */
import { Chess } from "chess.js";

export interface FamousGame {
  readonly id: string; readonly white: string; readonly black: string; readonly whiteElo: number; readonly blackElo: number;
  readonly event: string; readonly date: string; readonly result: "1-0" | "0-1"; readonly speed: "classical" | "rapid";
  /** The winner, whose moves you guess. */
  readonly side: "w" | "b";
  /** SAN moves separated by spaces. */
  readonly moves: string; readonly link: string;
}
/** The attribution and license must be shown wherever the games are. */
export interface FamousFile { readonly attribution: string; readonly source: string; readonly license: string; readonly licenseUrl: string; readonly changes: string; readonly games: readonly FamousGame[] }

export interface GuessTurn { readonly ply: number; readonly fen: string; readonly san: string }
/** The winner's turns from a given move on, skipping the opening and moves with no choice. */
export function guessTurns(game: FamousGame, fromMove = 11): GuessTurn[] {
  const chess = new Chess(), out: GuessTurn[] = [];
  game.moves.split(" ").forEach((san, ply) => {
    if (chess.turn() === game.side && chess.moveNumber() >= fromMove && chess.moves().length > 1) out.push({ ply, fen: chess.fen(), san });
    chess.move(san);
  });
  return out;
}

export interface GuessScore { readonly points: 0 | 1 | 2 | 3; readonly verdict: "exact" | "just as good" | "close" | "miss" }
/** Losses are centipawns worse than the engine's best move. A guess at least as good as the master's scores in full. (tune) */
export function scoreGuess(guess: string, played: string, guessLoss?: number, playedLoss = 0): GuessScore {
  if (guess === played) return { points: 3, verdict: "exact" };
  if (guessLoss === undefined) return { points: 0, verdict: "miss" };
  const worse = guessLoss - Math.max(0, playedLoss);
  if (guessLoss <= 10 || (worse <= 0 && guessLoss < 100)) return { points: 3, verdict: "just as good" };
  return worse <= 30 ? { points: 2, verdict: "close" } : worse <= 70 ? { points: 1, verdict: "close" } : { points: 0, verdict: "miss" };
}
