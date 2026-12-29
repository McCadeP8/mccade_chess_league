/**
 * Games to watch on the other boards. Their results are decided when the round
 * is paired (see run.ts), so the moves are made to lead there: both sides play
 * from their real openings and then choose sensible moves, and the side that is
 * going to lose drifts, a little at a time, into a lost position. The same
 * board always shows the same game.
 */
import { Chess, type Move } from "chess.js";
import type { Engine } from "../bots/engine";
import { bookChoice } from "../bots/repertoire";
import { hash } from "../career/league";
import { createRng, type Rng } from "../chess/rng";
import type { Player, Speed } from "../players/pool";
import type { RoundScript } from "./event";

export type Watched = Pick<Player, "id" | "style" | "tempo"> & { readonly elo: number };
const DEPTH = 8, LINES = 10, LONGEST = 60;

export class WatchedGame {
  readonly chess = new Chess();
  readonly moves: Move[] = [];
  /** Half-moves the game takes to its natural end, if it does not run on. */ readonly length: number;
  over = false;
  /** How it ended, such as "checkmate". */ how = "";
  private readonly rng: Rng;
  private work: Promise<void> = Promise.resolve();
  constructor(readonly script: RoundScript, private readonly white: Watched, private readonly black: Watched, private readonly speed: Speed, private readonly engine: Engine) {
    this.rng = createRng(hash(script.seed));
    this.length = Math.round(34 + script.at * 60);
  }
  /** Half-moves played when the user's game is this far along (0 to 1). */
  due(fraction: number): number { return fraction >= this.script.at ? Infinity : Math.floor((fraction / this.script.at) * this.length); }
  /** Plays on until this many half-moves have been made, or the end. onMove may stop it by returning false. */
  play(until: number, onMove: () => boolean): Promise<void> {
    this.work = this.work.then(async () => { while (!this.over && this.moves.length < until) { await this.next(); if (!onMove()) return; } });
    return this.work;
  }
  private end(how: string) { this.over = true; this.how = how; }

  private async next(): Promise<void> {
    const { chess, rng, script: { score } } = this, turn = chess.turn(), who = turn === "w" ? this.white : this.black, ply = this.moves.length;
    const book = bookChoice(chess, who, who.elo, this.speed, rng);
    if (book) { this.moves.push(chess.move(book)); return; }
    const legal = chess.moves({ verbose: true }), want = Math.min(LINES, legal.length);
    // To a fixed depth from a clean start, never by the clock, so that the game comes out the same every time.
    const a = await this.engine.analyse(chess.fen(), { depth: DEPTH, multiPv: want, fresh: true });
    let d = a.depth; while (d > 1 && (a.byDepth[d]?.size ?? 0) < want) d--;
    const seen = [...(a.byDepth[d] ?? [])].flatMap(([uci, cp]) => { const m = legal.find((x) => x.lan === uci); return m ? [{ m, cp }] : []; }).sort((x, y) => y.cp - x.cp), best = seen[0]!.cp;
    const wins = score === 0.5 ? null : (score === 1) === (turn === "w"), t = Math.min(1.4, ply / this.length);
    // Where the game should stand by now, from this side: level for a draw, further and further apart otherwise.
    const goal = wins === null ? 0 : (wins ? 1 : -1) * 800 * t ** 2.2, give = wins === false ? 40 + 260 * t : wins === null ? 60 : 35;
    const fits = seen.filter(({ m, cp }) => {
      if (best - cp > give) return false;
      const after = new Chess(m.after);
      return after.isCheckmate() ? wins === true : !(after.isStalemate() || after.isInsufficientMaterial()) || wins === null;
    });
    const mates = wins ? fits.find(({ m }) => m.san.endsWith("#")) : undefined;
    const pick = mates ?? (fits.length ? fits : seen).map((x) => ({ ...x, off: Math.abs(x.cp - goal) + rng() * 30 })).sort((x, y) => x.off - y.off)[0]!;
    this.moves.push(chess.move(pick.m.san));

    if (chess.isCheckmate()) { this.end("checkmate"); return; }
    const stand = turn === "w" ? pick.cp : -pick.cp, late = this.moves.length - this.length;
    if (chess.isGameOver() && wins === null) this.end(chess.isStalemate() ? "stalemate" : chess.isInsufficientMaterial() ? "not enough pieces left" : "a draw by the rules");
    else if (late >= 0 && (score === 0.5 ? Math.abs(stand) < 120 : (score === 1 ? stand : -stand) > 450)) this.end(score === 0.5 ? "agreement" : "resignation");
    // A result nobody can see on the board still has to come: someone ran out of time.
    else if (late >= LONGEST || chess.isGameOver()) this.end(score === 0.5 ? "agreement" : "time");
  }
}
