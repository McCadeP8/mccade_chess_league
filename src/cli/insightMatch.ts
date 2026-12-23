/**
 * What the move list is worth: npm exec tsx src/cli/insightMatch.ts <elo> <skill> <opponentElo> [seconds] [seed] ['{"grow":1.2}' to try other numbers for TUNE]
 * A pretend player of some rating (src/insight/player.ts), with every skill at
 * `skill`, plays bots at 120 minutes with no increment. Skill "none" plays without
 * any help, which should score as the ratings say. One JSON line per game, then a
 * total; a game under way when time runs out is finished, so long games are not lost.
 * To save time every move is searched to depth 8 instead of 12; the best six get the full 16,
 * which is what decides how good the "best" move really is.
 * Add up several runs with: cat *.jsonl | npm exec tsx src/cli/insightMatch.ts total
 */
import { Chess, type Move } from "chess.js";
import { readFileSync } from "node:fs";
import { chooseMove, wantsToResign } from "../bots/bot";
import { bookChoice } from "../bots/repertoire";
import { SKILLS, type Skills } from "../career/types";
import { createRng } from "../chess/rng";
import { createPool } from "../players/pool";
import { analysePosition } from "../insight/analyse";
import { effectiveMs, schedule, TUNE } from "../insight/insight";
import { decide, fairShare } from "../insight/player";
import { loadBookFile } from "./loadBook";
import { nodeEngine } from "./nodeEngine";

interface Game { elo: number; skill: string; opponent: number; score: number; plies: number; loss: number; judged: number; blunders: number; minutesLeft: number }
function total(games: readonly Game[]) {
  const groups = new Map<string, Game[]>();
  for (const g of games) { const k = `${g.elo} skills ${g.skill} v ${g.opponent}`; groups.set(k, [...(groups.get(k) ?? []), g]); }
  for (const [name, gs] of [...groups].sort()) {
    const n = gs.length, mean = gs.reduce((s, g) => s + g.score, 0) / n, sd = Math.sqrt(Math.max(0.05, gs.reduce((s, g) => s + (g.score - mean) ** 2, 0) / n) / n);
    const safe = Math.min(0.99, Math.max(0.01, mean)), judged = gs.reduce((s, g) => s + g.judged, 0);
    console.log(JSON.stringify({ name, n, score: +mean.toFixed(3), error: +sd.toFixed(3), draws: gs.filter((g) => g.score === 0.5).length, playsLike: Math.round(gs[0]!.opponent + 400 * Math.log10(safe / (1 - safe))), averageLoss: +(gs.reduce((s, g) => s + g.loss, 0) / judged).toFixed(1), blundersAGame: +(gs.reduce((s, g) => s + g.blunders, 0) / n).toFixed(2), moves: Math.round(gs.reduce((s, g) => s + g.plies, 0) / n / 2), minutesLeft: Math.round(gs.reduce((s, g) => s + g.minutesLeft, 0) / n) }));
  }
}
if (process.argv[2] === "total") { total(readFileSync(0, "utf8").split("\n").filter((l) => l.startsWith('{"elo"')).map((l) => JSON.parse(l) as Game)); process.exit(0); }

const [eloText = "1800", skill = "99", opponentText = "2800", seconds = "100", seed = "1"] = process.argv.slice(2);
const elo = Number(eloText), opponent = Number(opponentText), START = 120 * 60_000;
const skills = skill === "none" ? null : (Object.fromEntries(SKILLS.map((s) => [s, Number(skill)])) as Skills);
Object.assign(TUNE, JSON.parse(process.argv[7] ?? "{}"));
loadBookFile();
const pool = createPool(), rng = createRng(Number(seed) * 15485863), engine = nodeEngine(), end = Date.now() + Number(seconds) * 1000;
await engine.start();
const near = (target: number) => { const c = pool.filter((p) => Math.abs(p.ratings.classical - target) <= 25); return c[Math.floor(rng() * c.length)] ?? [...pool].sort((a, b) => Math.abs(a.ratings.classical - target) - Math.abs(b.ratings.classical - target))[0]!; };
const games: Game[] = [];
for (let g = 0; Date.now() < end; g++) {
  const me = near(elo), bot = near(opponent), white = (g + Number(seed)) % 2 === 0, chess = new Chess(), moves: Move[] = [], evals: [number[], number[]] = [[], []];
  let clock = START, result: number | null = null, level = 0, loss = 0, judged = 0, blunders = 0;
  while (result === null && !chess.isGameOver()) {
    const mine = (chess.turn() === "w") === white, n = moves.length;
    let san: string, cp: number, book: boolean;
    if (mine) {
      const arrow = bookChoice(chess, me, elo, "classical", rng);
      if (arrow) { san = arrow; cp = 0; book = true; clock -= 3000; }
      else {
        const a = (await analysePosition(engine, chess.fen(), moves.map((m) => m.lan), { depth: 8 }))!;
        const s = skills && schedule(a, { skills, seed: g + Number(seed) * 1000, budgetMinutes: 120 });
        const d = decide(a, s, elo, fairShare(clock, 0, n / 2), clock, rng, (spentMs) => effectiveMs({ clockMs: clock, spentMs, startMs: START, timeManagement: skills?.["Time management"] ?? 0 }));
        const m = a.moves.find((x) => x.uci === d.uci)!;
        san = m.san; cp = m.cp; book = false; clock -= d.thinkMs;
        if (Math.abs(a.moves.find((x) => x.uci === a.best)!.cp) < 500) { judged++; loss += Math.min(m.loss, 1000); if (m.loss >= 200) blunders++; }
      }
    } else {
      const c = await chooseMove({ chess, player: bot, elo: opponent, speed: "classical", clockMs: 600_000, incrementMs: 10_000, moves }, engine, rng);
      san = c.san; cp = c.evalCp; book = c.fromBook;
    }
    moves.push(chess.move(san));
    const side = evals[mine ? 0 : 1]!;
    if (book) level = 0; else { side.push(cp); level = Math.abs(cp) < 20 ? level + 1 : 0; }
    if (!book && wantsToResign(mine ? elo : opponent, side, 1e6)) result = mine ? 0 : 1;
    // Strong sides convert a clearly won game: no need to play it all out.
    else if (evals[0].length > 1 && evals[1].length > 1 && [0, 1].some((w) => (w ? opponent >= 2300 : Number(skill) >= 90 || elo >= 2300) && evals[w]!.slice(-2).every((e) => e > 500) && evals[1 - w]!.slice(-2).every((e) => e < -450))) result = evals[0].at(-1)! > 0 ? 1 : 0;
    // Agreed once the game has been level for a while, as in botMatch.
    else if ((moves.length >= 70 && level >= 10) || moves.length >= 300) result = 0.5;
  }
  result ??= chess.isCheckmate() ? ((chess.turn() === "b") === white ? 1 : 0) : 0.5;
  const game: Game = { elo, skill, opponent, score: result, plies: moves.length, loss, judged, blunders, minutesLeft: Math.round(clock / 60_000) };
  games.push(game); console.log(JSON.stringify(game));
}
engine.close(); total(games); process.exit(0);
