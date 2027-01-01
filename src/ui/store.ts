/** Everything kept between visits, in the browser's own storage. */
import { Chess } from "chess.js";
import { bookMoves, positionKey } from "../chess/openings";
import type { Prep } from "../bots/repertoire";
import type { Ratings, Speed } from "../players/pool";
import type { Score } from "../game/elo";
import type { MoveTime } from "../game/session";
import type { PositionAnalysis } from "../insight/analyse";
import type { ClockNumbers, QualityNumbers } from "../career/stats";
import { EMPTY_BAG, type Bag } from "../insight/bag";
import type { Look as GameLook } from "./quickLook";
import { isTouch } from "./phone";
import { DEFAULT_LOOK, type Look } from "./themes";

export interface Profile { readonly name: string; readonly country: string; readonly main: string; readonly accent: string; readonly ratings: Ratings }
export interface GameRecord {
  readonly date: string; readonly opponentId: number; readonly opponent: string; readonly opponentElo: number;
  readonly speed: Speed; readonly tc: string; readonly color: "w" | "b"; readonly score: Score; readonly how: string;
  readonly opening: string; readonly moves: readonly string[]; readonly rated: boolean; readonly change: number; readonly rating: number;
  /** For the statistics. Quality comes from the look back after the game. */ readonly clock?: ClockNumbers; readonly quality?: QualityNumbers;
}
export interface GameSetup { readonly opponentId: number; readonly tc: string; readonly color: "w" | "b"; readonly rated: boolean;
  /** Thinking brings knowledge, with every skill at this level. */ readonly insight?: InsightLevel; readonly seed?: number }
export type InsightLevel = 20 | 60 | 99;
export interface SavedGame extends GameSetup { readonly moves: readonly string[]; readonly clocks: { readonly w: number; readonly b: number }; readonly evals: readonly number[]; readonly touched?: string | null;
  readonly times?: readonly MoveTime[]; readonly thinkingMs?: number; readonly drawOffers?: { readonly user: number; readonly bot: number };
  /** What the engine made of the position on the board, so that coming back shows the same things. */ readonly analysis?: PositionAnalysis }
export interface Options { readonly sound: boolean; readonly fastThink: boolean; readonly dots: boolean; readonly touchMove: boolean; readonly pressClock: boolean }

const PREFIX = "chess-league:";
// The league was redrawn with 10,000 players, so anything that names a player by number has a new key (":2").
function read<T>(key: string, fallback: T): T {
  try { const v = localStorage.getItem(PREFIX + key); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
}
function write(key: string, value: unknown) {
  try { if (value === null) localStorage.removeItem(PREFIX + key); else localStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch { /* storage full or blocked: the game still plays */ }
}
export const loadProfile = () => read<Profile | null>("profile", null);
export const saveProfile = (p: Profile) => write("profile", p);
export const loadGames = () => read<GameRecord[]>("games", []);
export const addGame = (g: GameRecord) => write("games", [g, ...loadGames()].slice(0, 2000));
/** Adds what the look back over a game found. */
export const addQuality = (date: string, quality: QualityNumbers) => write("games", loadGames().map((g) => (g.date === date ? { ...g, quality } : g)));
/** The look back over the latest games. Older ones are worked out again when asked for. */
export const loadReviews = () => read<GameLook[]>("reviews", []);
export const saveReviews = (l: readonly GameLook[]) => write("reviews", l);
export const loadSaved = () => read<SavedGame | null>("current:2", null);
export const saveCurrent = (g: SavedGame | null) => write("current:2", g);
/** How the last quick game was set up, so the next one starts from there. */
export interface LastSetup { readonly side: "w" | "b" | "random"; readonly rated: boolean; readonly insight: InsightLevel | null }
export const loadSetup = () => read<LastSetup>("setup", { side: "random", rated: true, insight: null });
export const saveSetup = (s: LastSetup) => write("setup", s);
/** The opening bag of single games. Careers keep their own. */
export const loadBag = () => read<Bag>("bag", EMPTY_BAG);
export const saveBag = (b: Bag) => write("bag", b);
/** Looks saved before the Grandmaster pieces existed move over to them once, unless another shape had been picked. */
export const loadLook = (): Look => {
  const now = read<Partial<Look> | null>("look:2", null), old = now ?? read<Partial<Look>>("look", {});
  return { ...DEFAULT_LOOK, ...old, ...(!now && old.set === "staunton" ? { set: DEFAULT_LOOK.set } : {}) };
};
export const saveLook = (l: Look) => write("look:2", l);
export const loadOptions = (): Options => ({ sound: true, fastThink: true, dots: true, touchMove: !isTouch(), pressClock: !isTouch(), ...read<Partial<Options>>("options", {}) });
export const saveOptions = (o: Options) => write("options", o);
/** Opponents' ratings move too: the changes from your games, by player and speed. */
export const loadShifts = () => read<Record<string, number>>("shifts:2", {});
export function addShift(id: number, speed: Speed, change: number) { const s = loadShifts(), k = `${id}:${speed}`; write("shifts:2", { ...s, [k]: (s[k] ?? 0) + change }); }

/** What a strong opponent finds when they look you up: how you score in each opening position. */
export function scoutUser(games: readonly GameRecord[], userColor: "w" | "b"): Prep {
  const scores = new Map<string, { games: number; score: number }>();
  for (const g of games.filter((x) => x.color === userColor).slice(0, 40)) {
    const chess = new Chess();
    for (const san of g.moves.slice(0, 16)) {
      const known = bookMoves(chess.fen()).some((m) => m.san === san);
      chess.move(san);
      if (!known) break;
      const key = positionKey(chess.fen()), at = scores.get(key) ?? { games: 0, score: 0 };
      scores.set(key, { games: at.games + 1, score: (at.score * at.games + g.score) / (at.games + 1) });
    }
  }
  return { scores };
}
