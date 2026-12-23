/**
 * Picks the guess-the-move games out of Lichess broadcast files: wins in 25 to
 * 60 moves between two players rated 2650 or more, at classical speed. Magnus
 * Carlsen won no such game in these months, so his rapid wins are let in too.
 * npm exec tsx src/cli/buildFamous.ts <out.json> <file.pgn.zst>...
 */
import { readFileSync, writeFileSync } from "node:fs";
import { StringDecoder } from "node:string_decoder";
import * as zlib from "node:zlib";
import { Chess } from "chess.js";
import type { FamousFile, FamousGame } from "../career/famous";

const GAMES = 60, CARLSEN = 8, PER_WINNER = 4, MIN_ELO = 2650;
const [output, ...inputs] = process.argv.slice(2) as [string, ...string[]];
const unpack = (zlib as unknown as { zstdDecompressSync(b: Buffer): Buffer }).zstdDecompressSync;
const found = new Map<string, FamousGame>();
const nameOf = (n: string) => n.split(",").map((s) => s.trim()).reverse().join(" ");

function take(text: string) {
  const tag = (n: string) => new RegExp(`\\[${n} "([^"]*)"\\]`).exec(text)?.[1] ?? "";
  const whiteElo = Number(tag("WhiteElo")), blackElo = Number(tag("BlackElo")), result = tag("Result");
  // Engines have ratings too, but no FIDE number.
  if (!(whiteElo >= MIN_ELO && blackElo >= MIN_ELO) || !tag("WhiteFideId") || !tag("BlackFideId")) return;
  if ((result !== "1-0" && result !== "0-1") || tag("Variant") !== "Standard" || /\[(FEN|SetUp) "/.test(text)) return;
  // The time control is often missing, but the first clock readings tell.
  const minutes = Math.max(0, ...[...text.matchAll(/%clk (\d+):(\d+)/g)].slice(0, 4).map((m) => Number(m[1]) * 60 + Number(m[2])));
  const carlsen = tag(result === "1-0" ? "White" : "Black").startsWith("Carlsen, M");
  if (minutes < (carlsen ? 14 : 75)) return;
  const sans = text.slice(text.lastIndexOf("]\n") + 2).replace(/\{[^}]*\}/g, " ").replace(/\([^)]*\)/g, " ").replace(/\$\d+|\d+\.+|[!?]+/g, " ").replace(/1-0|0-1/g, " ").trim().split(/\s+/);
  if (sans.length < 49 || sans.length > 120) return;
  const chess = new Chess();
  try { for (const s of sans) chess.move(s); } catch { return; }
  const link = tag("GameURL") || tag("Site");
  found.set(sans.join(" "), {
    id: link.split("/").pop()!, white: nameOf(tag("White")), black: nameOf(tag("Black")), whiteElo, blackElo, event: tag("BroadcastName") || tag("Event"), date: (tag("UTCDate") || tag("Date")).replaceAll(".", "-"),
    result, speed: minutes >= 75 ? "classical" : "rapid", side: result === "1-0" ? "w" : "b", moves: chess.history().join(" "), link,
  });
}
for (const input of inputs) {
  const data = readFileSync(input), decoder = new StringDecoder("utf8");
  let tail = "";
  // See extractGames: a small frame giving the size of the real one that follows, over and over.
  for (let at = 0; at < data.length;) {
    let size = data.length - at;
    if (data.readUInt32LE(at) === 0x184d2a50) { size = data.readUInt32LE(at + 8); at += 12; }
    const parts = (tail + decoder.write(unpack(data.subarray(at, at + size)))).split(/\n(?=\[Event ")/);
    at += size;
    tail = parts.pop()!;
    parts.forEach(take);
  }
  take(tail);
}
// The strongest pairings first, without letting one winner fill the list.
const wins = new Map<string, number>();
const sorted = [...found.values()].sort((a, b) => b.whiteElo + b.blackElo - a.whiteElo - a.blackElo || a.id.localeCompare(b.id));
const choose = (list: FamousGame[], room: number, each: number) => list.filter((g) => {
  const winner = g.side === "w" ? g.white : g.black, n = wins.get(winner) ?? 0;
  if (room <= 0 || n >= each) return false;
  wins.set(winner, n + 1); room--;
  return true;
});
const magnus = choose(sorted.filter((g) => g.speed === "rapid"), CARLSEN, CARLSEN);
const games = [...magnus, ...choose(sorted.filter((g) => g.speed === "classical"), GAMES - magnus.length, PER_WINNER)];
const file: FamousFile = {
  attribution: "Games from Lichess broadcasts (lichess.org)", source: "https://database.lichess.org/#broadcasts", license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
  changes: "A selection of games; comments, clocks and evaluations removed. This file is shared under the same license.", games,
};
writeFileSync(output, `${JSON.stringify(file).replace(/\{"id"/g, '\n{"id"')}\n`);
console.log({ candidates: sorted.length, magnus: magnus.length, kept: games.length }, Object.fromEntries(wins));
