/**
 * Step 1 of the opening book: boil a month of Lichess broadcast games down to
 * one line each, "whiteElo blackElo result<TAB>moves" (first 20 moves).
 * npm exec tsx src/cli/extractGames.ts <file.pgn.zst> <out.txt>
 */
import { readFileSync, writeFileSync } from "node:fs";
import { StringDecoder } from "node:string_decoder";
import * as zlib from "node:zlib";

const [input, output] = process.argv.slice(2) as [string, string];
const unpack = (zlib as unknown as { zstdDecompressSync(b: Buffer): Buffer }).zstdDecompressSync;
const data = readFileSync(input), decoder = new StringDecoder("utf8");
const out: string[] = [];
let tail = "", games = 0, unrated = 0;

function take(game: string) {
  games++;
  const tag = (n: string) => new RegExp(`\\[${n} "([^"]*)"\\]`).exec(game)?.[1] ?? "";
  const w = Number(tag("WhiteElo")), b = Number(tag("BlackElo"));
  if (!w || !b) { unrated++; return; }
  if (/\[(FEN|SetUp) "/.test(game) || !/^(Standard)?$/.test(tag("Variant"))) return;
  const moves = game.slice(game.lastIndexOf("]\n") + 2).replace(/\{[^}]*\}/g, " ").replace(/\([^)]*\)/g, " ").replace(/\$\d+|\d+\.+|[!?]+/g, " ").replace(/1-0|0-1|1\/2-1\/2|\*/g, " ").trim().split(/\s+/);
  if (moves.length >= 10) out.push(`${w} ${b} ${tag("Result")}\t${moves.slice(0, 40).join(" ")}`);
}
// The files are pzstd: a 12-byte skippable frame giving the size of the real frame that follows, over and over.
for (let at = 0; at < data.length;) {
  let size = data.length - at;
  if (data.readUInt32LE(at) === 0x184d2a50) { size = data.readUInt32LE(at + 8); at += 12; }
  const text = tail + decoder.write(unpack(data.subarray(at, at + size)));
  at += size;
  const parts = text.split(/\n(?=\[Event ")/);
  tail = parts.pop()!;
  parts.forEach(take);
}
take(tail);
writeFileSync(output, out.join("\n"));
console.log(input.slice(-15), { games, unrated, kept: out.length });
