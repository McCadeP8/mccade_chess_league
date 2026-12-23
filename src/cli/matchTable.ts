/** Adds up the lines bot-match prints: npm exec tsx src/cli/matchTable.ts < results.txt */
import { readFileSync } from "node:fs";
interface Row { a: number; b: number; n: number; win: number; draw: number; lost: number; expected: number; plies: number; book: number; lossA?: number; lossB?: number; blundersA?: number; blundersB?: number }
const sums = new Map<string, Row>();
for (const line of readFileSync(0, "utf8").split("\n").filter((l) => l.startsWith("{"))) {
  const r = JSON.parse(line) as Row; if (!r.n) continue;
  const k = `${r.a} v ${r.b}`, s = sums.get(k);
  if (!s) { sums.set(k, r); continue; }
  for (const f of ["lossA", "lossB"] as const) if (r[f] !== undefined) s[f] = (s[f]! * s.n + r[f]! * r.n) / (s.n + r.n);
  for (const f of ["n", "win", "draw", "lost", "expected", "plies", "book"] as const) s[f] += r[f];
  for (const f of ["blundersA", "blundersB"] as const) if (r[f] !== undefined) s[f]! += r[f]!;
}
for (const [k, r] of [...sums].sort((x, y) => x[1].b - y[1].b || x[1].a - y[1].a)) {
  const score = (r.win + r.draw / 2) / r.n, sd = Math.sqrt(Math.max(0.02, (r.win + r.draw / 4) / r.n - score ** 2) / r.n);
  const gap = (s: number) => Math.round(400 * Math.log10(Math.min(0.99, Math.max(0.01, s)) / (1 - Math.min(0.99, Math.max(0.01, s)))));
  console.log(`${k.padEnd(12)} n${String(r.n).padStart(4)}  score ${(score * 100).toFixed(0).padStart(3)}% ±${(sd * 100).toFixed(0)}  Elo says ${((100 * r.expected) / r.n).toFixed(0)}%  plays like a gap of ${gap(score)}  draws ${((100 * r.draw) / r.n).toFixed(0)}%  ${(r.plies / r.n / 2).toFixed(0)} moves, ${(r.book / r.n / 2).toFixed(1)} from the book${r.lossA !== undefined ? `  loss ${r.lossA.toFixed(0)}/${r.lossB!.toFixed(0)}cp  blunders a game ${(r.blundersA! / r.n).toFixed(1)}/${(r.blundersB! / r.n).toFixed(1)}` : ""}`);
}
