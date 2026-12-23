/**
 * Measures the table in solo.ts, and tries out timings, on a bank of positions (bank.ts).
 * npm exec tsx src/insight/tools/soloTable.ts bots <bank.jsonl> <seconds> <part of 4>: what real bots lose with obvious blunders locked
 * npm exec tsx src/insight/tools/soloTable.ts player <bank.jsonl> ['{"grow":1.2}' to try other numbers for TUNE] [fair share, minutes a move]: what the pretend player loses with and without help
 * npm exec tsx src/insight/tools/soloTable.ts lift <bank.jsonl> ['{}'] [share]: the rating that loses as much without help
 */
import { Chess, type Move } from "chess.js";
import { readFileSync } from "node:fs";
import { chooseMove } from "../../bots/bot";
import { SKILLS, type Skills } from "../../career/types";
import { createRng } from "../../chess/rng";
import { nodeEngine } from "../../cli/nodeEngine";
import { schedule, TUNE } from "../insight";
import { decide } from "../player";
import { LOSS_CAP } from "../solo";
import type { Banked } from "./bank";

const [mode = "player", file = "", seconds = "100", part = "0"] = process.argv.slice(2);
const bank = readFileSync(file, "utf8").split("\n").filter((l) => l.endsWith("}")).map((l) => JSON.parse(l) as Banked).filter(({ a }) => a.moves.length > 1 && Math.abs(a.moves.find((m) => m.uci === a.best)!.cp) < 500);
const mean = (x: number[]) => +(x.reduce((s, v) => s + v, 0) / x.length).toFixed(1), rng = createRng(77 + Number(part));

if (mode === "bots") {
  // The book is not loaded, so bots think for themselves in every position.
  const engine = nodeEngine(), end = Date.now() + Number(seconds) * 1000, elos = [800, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2400, 2600, 2800];
  await engine.start();
  const sums = elos.map(() => ({ n: 0, loss: 0, open: 0 }));
  for (let i = Number(part); Date.now() < end; i += 4) {
    const { a, history } = bank[i % bank.length]!, chess = new Chess(), moves: Move[] = history.map((m) => chess.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] }));
    for (const [k, elo] of elos.entries()) {
      let m = a.moves[0]!, first: number | null = null;
      for (let tries = 0; tries < 6; tries++) {
        const c = await chooseMove({ chess, player: { id: 1, style: "Positional", tempo: 1 }, elo, speed: "classical", clockMs: 600_000, incrementMs: 10_000, moves }, engine, rng);
        m = a.moves.find((x) => x.san === c.san)!; first ??= Math.min(LOSS_CAP, m.loss);
        if (!m.obvious) break;
      }
      const s = sums[k]!; s.n++; s.loss += Math.min(LOSS_CAP, m.loss); s.open += first!;
    }
  }
  engine.close();
  console.log(JSON.stringify(elos.map((elo, k) => ({ elo, ...sums[k]! }))));
} else {
  Object.assign(TUNE, JSON.parse(process.argv[4] ?? "{}"));
  const run = (elo: number, skill: number | null) => {
    const r = createRng(5), all: number[] = [], think: number[] = [], skills = Object.fromEntries(SKILLS.map((s) => [s, skill ?? 0])) as Skills;
    for (let k = 0; k < 6; k++) for (const { a } of bank) {
      const d = decide(a, skill === null ? null : schedule(a, { skills, seed: k, budgetMinutes: 120 }), elo, Number(process.argv[5] ?? 3) * 60_000, 80 * 60_000, r);
      all.push(Math.min(LOSS_CAP, a.moves.find((m) => m.uci === d.uci)!.loss)); think.push(d.thinkMs / 60_000);
    }
    return `${mean(all)} (${mean(think)}m, ${((100 * all.filter((x) => x >= 150).length) / all.length).toFixed(1)}%)`;
  };
  // Lift by loss: the rating that loses as much without help, checked on random halves of the positions.
  if (mode === "lift") {
    const share = Number(process.argv[5] ?? 2.8) * 60_000, ladder = Array.from({ length: 17 }, (_, i) => 1200 + i * 100);
    const losses = (elo: number, skill: number | null) => { const r = createRng(5), skills = Object.fromEntries(SKILLS.map((s) => [s, skill ?? 0])) as Skills; return bank.map(({ a }) => mean(Array.from({ length: 12 }, (_, k) => { const d = decide(a, skill === null ? null : schedule(a, { skills, seed: k, budgetMinutes: 120 }), elo, share, 80 * 60_000, r); return Math.min(LOSS_CAP, a.moves.find((m) => m.uci === d.uci)!.loss); }))); };
    const rungs = ladder.map((e) => losses(e, null));
    for (const elo of [1200, 1500, 1800, 2100, 2400]) for (const skill of [20, 60, 99]) {
      const mine = losses(elo, skill), pick = createRng(9), found = Array.from({ length: 41 }, (_, t) => {
        const use = bank.map((_, i) => i).filter(() => t === 0 || pick() < 0.5), avg = (x: number[]) => use.reduce((s, i) => s + x[i]!, 0) / use.length, want = avg(mine);
        for (let i = 1; i < rungs.length; i++) { const hi = avg(rungs[i - 1]!), lo = avg(rungs[i]!); if (want >= lo) return ladder[i - 1]! + (100 * (hi - want)) / Math.max(0.01, hi - lo); }
        return 2800;
      });
      const all = found[0]!, sd = Math.sqrt(found.slice(1).reduce((s, x) => s + (x - all) ** 2, 0) / 40);
      console.log(elo, `skills ${skill}`, `plays like ${Math.round(all)}${all >= 2800 ? "+" : ""}, lift ${Math.round(all - elo)} +-${Math.round(sd)}`);
    }
    process.exit(0);
  }
  console.log(bank.length, "positions: average loss (minutes a move, share losing 150+)");
  for (const elo of [1200, 1500, 1800, 2100, 2800]) console.log(elo, "none", run(elo, null), " 20:", run(elo, 20), " 60:", run(elo, 60), " 99:", run(elo, 99));
}
process.exit(0);
