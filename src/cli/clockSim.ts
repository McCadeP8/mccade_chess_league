/**
 * Do bots reach the time control? Plays games on the clock alone: moves are
 * random, and how hard each one is comes from a rough mix, so no engine is
 * needed: npm exec tsx src/cli/clockSim.ts [games] [time control ids...]
 */
import { Chess } from "chess.js";
import { thinkTime } from "../bots/bot";
import { createRng } from "../chess/rng";
import { gainMs, nextPeriod, periodAt, timeControl } from "../game/timeControls";
import { createPool } from "../players/pool";

const [games = "200", ...ids] = process.argv.slice(2);
const pool = createPool();
let failed = false;
for (const id of ids.length ? ids : ["wc"]) {
  const { periods, speed, minutes } = timeControl(id), rng = createRng(40), pick = <T>(list: readonly T[]) => list[Math.floor(rng() * list.length)]!;
  const N = Number(games), atControl: number[] = [], hours: number[] = [];
  let flags = 0, early = 0, scrambles = 0, slowest = 0, plies = 0;
  for (let g = 0; g < N; g++) {
    const chess = new Chess(), sides = [pick(pool), pick(pool)], clocks = [minutes * 60_000, minutes * 60_000];
    // Every game passes move 40, and some go on to move 100.
    const length = 82 + Math.floor(rng() * 120);
    let used = 0, n = 0;
    for (; n < length; n++) {
      const i = n % 2, played = Math.floor(n / 2), clockMs = clocks[i]!, next = nextPeriod(periods, played);
      const difficulty = n < 16 ? 0.3 : pick([0.35, 0.95, 0.95, 1.3, 1.3]);
      const think = n < 2 ? 0 : thinkTime({ chess, player: sides[i]!, elo: 2700, speed, clockMs, incrementMs: periodAt(periods, played).period.increment * 1000, nextPeriod: next }, difficulty, rng);
      if (think >= clockMs) { flags++; if (played < 40) early++; break; }
      used += think; slowest = Math.max(slowest, think);
      if (next?.movesLeft === 1 && periodAt(periods, played).index === 0) { atControl.push(clockMs - think); if (clockMs - think < 60_000) scrambles++; }
      clocks[i] = clockMs - think + (n < 2 ? 0 : gainMs(periods, played + 1));
      // Any move that does not end the game.
      const legal = chess.moves();
      while (legal.length) {
        chess.move(legal.splice(Math.floor(rng() * legal.length), 1)[0]!);
        if (!chess.isCheckmate() && !chess.isStalemate()) break;
        chess.undo();
      }
      if (chess.turn() === (i ? "b" : "w")) break;
    }
    plies += n; hours.push(used / 3_600_000);
  }
  const mid = (l: number[]) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)] ?? 0, min = (ms: number) => (ms / 60_000).toFixed(1);
  console.log(`${id}: ${N} games, ${Math.round(plies / N / 2)} moves on average | lost on time: ${flags}, before move 40: ${early} | both clocks used: middle ${mid(hours).toFixed(1)} h, quickest ${Math.min(...hours).toFixed(1)} h | longest think ${min(slowest)} min`
    + (atControl.length ? ` | left at the first control: middle ${min(mid(atControl))} min, least ${min(Math.min(...atControl))} min, under a minute ${scrambles} of ${atControl.length}` : ""));
  if (early) failed = true;
}
process.exit(failed ? 1 : 0);
