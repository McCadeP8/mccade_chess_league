/**
 * Step 2 of the opening book: count what players of each level play in every
 * position, name the positions, and have Stockfish carry the popular lines on
 * to move 20 and answer every named sideline. Writes public/book.json.
 * npm exec tsx src/cli/buildBook.ts <folder with g*.txt and a-e.tsv> [engines]
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { Chess } from "chess.js";
import { bandOf, keyOf, type BookFile } from "../chess/bookData";
import { nodeEngine } from "./nodeEngine";

const [dir, engines = "12"] = process.argv.slice(2) as [string, string?];
const MIN_GAMES = 3, DEPTH = 40, EXTEND = 2600, MS = 80;

interface Game { readonly m: string[]; readonly w: number; readonly b: number }
const lines = new Set(readdirSync(dir).filter((f) => /^g.*\.txt$/.test(f)).flatMap((f) => readFileSync(`${dir}/${f}`, "utf8").split("\n")));
const games: Game[] = [];
for (const l of [...lines].sort((x, y) => (x.split("\t")[1]! < y.split("\t")[1]! ? -1 : 1))) {
  const [head, moves] = l.split("\t") as [string, string];
  const [w, b] = head.split(" ").map(Number) as [number, number];
  if (Math.max(w, b) < 2900 && Math.min(w, b) > 900) games.push({ m: moves.split(" "), w: bandOf(w), b: bandOf(b) });
}
console.log("games", games.length);

const book = new Map<string, Map<string, number[] | null>>();
const names = new Map<string, string>();
const add = (key: string, san: string) => { const at = book.get(key) ?? new Map<string, number[] | null>(); book.set(key, at); return at; };
interface Leaf { readonly moves: string[]; readonly games: number }
const leaves: Leaf[] = [];
const path: string[] = [];
/** Games are sorted, so those sharing their first moves sit side by side: games[from..to). */
function walk(chess: Chess, from: number, to: number) {
  const ply = path.length, side = ply % 2 ? "b" : "w", key = keyOf(chess.fen());
  let grew = false;
  for (let i = from; ply < DEPTH && i < to;) {
    const san = games[i]!.m[ply];
    let j = i; const counts = [0, 0, 0, 0];
    while (j < to && games[j]!.m[ply] === san) counts[games[j++]![side]]!++;
    if (san && j - i >= MIN_GAMES) {
      let legal = true;
      try { chess.move(san); } catch { legal = false; }
      if (legal) {
        const at = add(key, san), old = at.get(san);
        at.set(san, counts.map((n, k) => n + (old?.[k] ?? 0)));
        path.push(san);
        walk(chess, i, j);
        path.pop();
        chess.undo();
        grew = true;
      }
    }
    i = j;
  }
  if (!grew && ply < DEPTH) leaves.push({ moves: [...path], games: to - from });
}
walk(new Chess(), 0, games.length);
console.log("positions from games", book.size, "leaves", leaves.length);

const orphans = new Map<string, string>();
let named = 0;
for (const f of "abcde") for (const row of readFileSync(`${dir}/${f}.tsv`, "utf8").trim().split("\n").slice(1)) {
  const [, name, pgn] = row.split("\t") as [string, string, string];
  const chess = new Chess();
  for (const san of pgn.replace(/\d+\.+/g, " ").trim().split(/\s+/)) {
    chess.move(san);
    const key = keyOf(chess.fen());
    if (!book.has(key) && !chess.isGameOver()) orphans.set(key, chess.fen());
  }
  names.set(keyOf(chess.fen()), name.trim());
  named++;
}
console.log("named openings", named, "named positions to answer", orphans.size);

// Extend the most travelled lines to move 20; answer every named sideline.
const jobs: (() => Promise<void>)[] = [];
const pool = await Promise.all(Array.from({ length: Number(engines) }, async () => { const e = nodeEngine(); await e.start(); return e; }));
const idle = [...pool];
async function best(fen: string): Promise<string> {
  const e = idle.pop()!;
  const a = await e.analyse(fen, { depth: 18, multiPv: 1, ms: MS });
  idle.push(e);
  return [...a.byDepth[a.depth]!.keys()][0]!;
}
let extended = 0;
/** Moves on a line that runs all the way to move 20: "position|san". */
const deep = new Set<string>();
for (const leaf of leaves.sort((x, y) => y.games - x.games).slice(0, EXTEND)) jobs.push(async () => {
  const chess = new Chess();
  leaf.moves.forEach((m) => chess.move(m));
  for (let ply = leaf.moves.length; ply < DEPTH && !chess.isGameOver(); ply++) {
    const key = keyOf(chess.fen());
    const known = book.get(key);
    let move: string;
    if (known) move = [...known].sort((a, b) => (b[1]?.reduce((s, n) => s + n, 0) ?? 0) - (a[1]?.reduce((s, n) => s + n, 0) ?? 0))[0]![0];
    else { const u = await best(chess.fen()); move = chess.moves({ verbose: true }).find((m) => m.lan === u)!.san; add(key, move).set(move, null); extended++; }
    chess.move(move);
  }
  const again = new Chess();
  for (const m of chess.history()) { deep.add(`${keyOf(again.fen())}|${m}`); again.move(m); }
});
for (const [key, fen] of orphans) jobs.push(async () => {
  if (book.has(key)) return;
  const u = await best(fen), move = new Chess(fen).moves({ verbose: true }).find((m) => m.lan === u)!.san;
  add(key, move).set(move, null); extended++;
});
const started = Date.now(); let done = 0;
await Promise.all(pool.map(async () => { for (let j = jobs.shift(); j; j = jobs.shift()) { await j(); if (++done % 1000 === 0) console.log(done, "jobs,", Math.round((Date.now() - started) / 1000), "s"); } }));
pool.forEach((e) => e.close());

const file: BookFile = {
  games: games.length,
  moves: Object.fromEntries([...book].map(([k, at]) => [k, [...at].map(([san, n]) => `${san}:${n ? n.join(",") : "*"}${deep.has(`${k}|${san}`) ? "!" : ""}`).join(" ")])),
  names: Object.fromEntries(names),
};
const json = JSON.stringify(file);
writeFileSync("public/book.json", json);
console.log({ positions: book.size, extended, names: names.size, mb: +(json.length / 1e6).toFixed(2) });
process.exit(0);
