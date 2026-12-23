/**
 * Many big tournaments, simulated from ratings: npm exec tsx src/cli/tournamentSim.ts [events]
 * To run every event in the catalogue instead, checking each one's rules:
 *   tournamentSim.ts all [times] [part/parts]   tournamentSim.ts <event id> [times]
 * Otherwise checks that a 200-grandmaster Swiss, a mixed international open and a
 * 206-player knockout behave like real ones.
 */
import { createRng } from "../chess/rng";
import { simulateGame } from "../game/simulate";
import { playSwiss } from "../game/swiss";
import { createPool, type Player } from "../players/pool";
import { EVENTS, sectionSpec, type CatalogueEvent } from "../tournament/catalogue";
import { games as gamesOf, simulateEvent, table, teamMatches, winner } from "../tournament/event";
import type { Entrant } from "../tournament/types";

const [mode, times, part] = process.argv.slice(2);
const events = Number(mode ?? 200), pool = createPool(), rng = createRng(77);
const elo = (p: Player) => p.ratings.classical, mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;
const draw = (from: Player[], n: number) => { const c = [...from]; for (let i = 0; i < n; i++) { const j = i + Math.floor(rng() * (c.length - i)); [c[i], c[j]] = [c[j]!, c[i]!]; } return c.slice(0, n); };

/** Plays one event many times, from random fields, and stops at the first broken rule. */
function check(e: CatalogueEvent, n: number) {
  const entrant = (p: Player): Entrant => ({ ...p, elo: p.ratings[e.spec.speed] });
  const sections = e.sections ?? [{ name: "", fieldSize: e.fieldSize, typical: e.typical }], start = Date.now(), winners = new Set<string>(); let played = 0, playoffs = 0;
  const top5 = () => { const by = new Map<string, Player[]>(); for (const p of [...pool].sort((a, b) => elo(b) - elo(a))) { const t = by.get(p.country) ?? []; if (t.length < 5) by.set(p.country, [...t, p]); } return [...by.values()].flat(); };
  const from = sections.map((s) => (e.spec.format === "teamSwiss" ? top5() : pool.filter((p) => { const r = p.ratings[e.spec.speed]; return r >= s.typical[0] && r <= s.typical[1]; }).sort((a, b) => b.ratings[e.spec.speed] - a.ratings[e.spec.speed])));
  for (let k = 0; k < n; k++) sections.forEach((s, i) => {
    const spec = sectionSpec(e, i), field = draw(from[i]!, Math.min(s.fieldSize, from[i]!.length)).map(entrant), must = (ok: boolean, what: string) => { if (!ok) throw new Error(`${spec.name}, seed ${k}: ${what}`); };
    const state = simulateEvent(spec, field, k), log = gamesOf(state), main = log.filter((g) => g.kind === "main"), rows = table(state);
    played += log.length; if (log.some((g) => g.kind === "playoff" && g.round > main[main.length - 1]!.round)) playoffs++;
    must(winner(state) !== null, "no winner");
    if (spec.format === "teamSwiss") {
      const m = teamMatches(state);
      must(rows.length === 26 && m.length === 143 && main.length === 572, "wrong size");
      must(rows.reduce((a, r) => a + r.score, 0) === 286 && rows.reduce((a, r) => a + r.tiebreaks[0]!, 0) === 572, "points do not add up");
      must(new Set(m.map((x) => Math.min(x.white, x.black) * 100 + Math.max(x.white, x.black))).size === m.length, "a rematch");
      must(rows.every((r, j) => !j || rows[j - 1]!.score > r.score || (rows[j - 1]!.score === r.score && rows[j - 1]!.tiebreaks[0]! >= r.tiebreaks[0]!)), "wrong order");
    } else {
      must(rows.length === field.length && new Set(rows.map((r) => r.id)).size === field.length, "players missing from the table");
      const met = new Set(main.map((g) => Math.min(g.white, g.black) * 100_000 + Math.max(g.white, g.black))), size = field.length;
      if (spec.format === "swiss") must(main.length === (spec.rounds! * size) / 2 && met.size === main.length, "a rematch or a missing game");
      if (spec.format === "roundRobin" || spec.format === "doubleRoundRobin") must(met.size === (size * (size - 1)) / 2 && main.length === met.size * (spec.format === "roundRobin" ? 1 : 2), "not everyone met");
      if (spec.format === "knockout" || spec.format === "timedKnockout") must(rows.slice(0, 5).map((r) => r.rank).join() === "1,2,3,4,5", "wrong placings");
    }
    winners.add(`${i}:${winner(state)}`);
  });
  const ms = Date.now() - start;
  console.log(`${e.name.padEnd(28)} ${n} times, no errors: ${(played / n).toFixed(0)} games each, ${(ms / n).toFixed(1)} ms, ${e.spec.format.toLowerCase().includes("knockout") ? "" : `playoff or finals ${((100 * playoffs) / (n * sections.length)).toFixed(0)}%, `}${winners.size} different winners`);
}
if (mode && Number.isNaN(events)) {
  const [i, parts] = (part ?? "1/1").split("/").map(Number) as [number, number], chosen = mode === "all" ? EVENTS.filter((_, k) => k % parts === i - 1) : EVENTS.filter((e) => e.id === mode);
  if (!chosen.length) throw new Error(`No event called ${mode}`);
  for (const e of chosen) check(e, Number(times ?? 1000));
  process.exit(0);
}
const gms = pool.filter((p) => p.title === "GM");
console.log(`Grandmasters ${gms.length}, average ${mean(gms.map(elo)).toFixed(0)}; enough for ${Math.floor(gms.length / 200)} separate 200-player events`);

function swiss(name: string, field: () => Player[], rounds: number) {
  const winning: number[] = [], seeds: number[] = [], tied: number[] = [], fieldElo: number[] = []; let draws = 0, games = 0, topWins = 0, gmNorms = 0, seekers = 0;
  const start = Date.now();
  for (let e = 0; e < events; e++) {
    const f = field().sort((a, b) => elo(b) - elo(a)), rank = new Map(f.map((p, i) => [p.id, i + 1])), rating = new Map(f.map((p) => [p.id, elo(p)])), title = new Map(f.map((p) => [p.id, p.title]));
    fieldElo.push(mean(f.map(elo)));
    const table = playSwiss(f.map((p) => ({ id: p.id, elo: elo(p) })), rounds, (w, b) => { const s = simulateGame(w.elo, b.elo, rng); games++; if (s === 0.5) draws++; return s; }, rng);
    winning.push(table[0]!.score); seeds.push(rank.get(table[0]!.id)!); tied.push(table.filter((t) => t.score === table[0]!.score).length); if (rank.get(table[0]!.id) === 1) topWins++;
    for (const t of table) if (title.get(t.id) !== "GM") {
      // A GM norm: a 2600 performance against a field averaging at least 2380, a third of it grandmasters.
      const opp = t.met.map((id) => rating.get(id)!), avg = mean(opp), s = t.score / rounds;
      seekers++;
      if (avg >= 2380 && t.met.filter((id) => title.get(id) === "GM").length * 3 >= rounds && s < 1 && avg + 400 * Math.log10(s / (1 - s)) >= 2600) gmNorms++;
    }
  }
  seeds.sort((a, b) => a - b);
  const hist = new Map<number, number>(); winning.forEach((w) => hist.set(w, (hist.get(w) ?? 0) + 1));
  console.log(`\n${name}: ${events} events, ${rounds} rounds, field average ${mean(fieldElo).toFixed(0)}, ${((Date.now() - start) / events).toFixed(0)} ms each`);
  console.log(`  winning score ${mean(winning).toFixed(2)}/${rounds} (${[...hist].sort((a, b) => a[0] - b[0]).map(([s, n]) => `${s}: ${((100 * n) / events).toFixed(0)}%`).join(", ")}), ${mean(tied).toFixed(1)} tied for first`);
  console.log(`  draws ${((100 * draws) / games).toFixed(0)}%, top seed wins ${((100 * topWins) / events).toFixed(0)}%, winner's seed: middle ${seeds[events >> 1]}, nine in ten within ${seeds[Math.floor(events * 0.9)]}`);
  if (seekers) console.log(`  GM norms per event: ${(gmNorms / events).toFixed(1)}`);
}
const strong = [...pool].sort((a, b) => elo(b) - elo(a));
swiss("200 random grandmasters", () => draw(gms, 200), 9);
swiss("Grand Swiss (116 of the top 150)", () => draw(strong.slice(0, 150), 116), 11);
swiss("International open (200 players from 2000 up)", () => draw(pool.filter((p) => elo(p) >= 2000 && elo(p) < 2700), 200), 9);
swiss("Club open (100 players, 1000 to 2000)", () => draw(pool.filter((p) => elo(p) >= 1000 && elo(p) < 2000), 100), 5);

const champion: number[] = [];
for (let e = 0; e < events; e++) {
  // Top 206: seeds 1-50 skip the first round. Two classical games, then faster pairs until someone wins.
  const match = (a: number, b: number) => { let s = 0; for (let k = 0; ; k++) { const speed = k === 0 ? "classical" : k < 3 ? "rapid" : "blitz", A = elo(strong[a]!), B = elo(strong[b]!); s += simulateGame(A, B, rng, speed) + (1 - simulateGame(B, A, rng, speed)) - 1; if (s) return s > 0 ? a : b; } };
  let left = Array.from({ length: 156 }, (_, i) => i + 50);
  left = [...Array(50).keys(), ...Array.from({ length: 78 }, (_, i) => match(left[i]!, left[155 - i]!))].sort((a, b) => a - b);
  while (left.length > 1) left = Array.from({ length: left.length / 2 }, (_, i) => match(left[i]!, left[left.length - 1 - i]!)).sort((a, b) => a - b);
  champion.push(left[0]! + 1);
}
champion.sort((a, b) => a - b);
console.log(`\nWorld Cup (top 206, knockout): champion's seed: middle ${champion[events >> 1]}, top 10 seed wins ${((100 * champion.filter((c) => c <= 10).length) / events).toFixed(0)}%, outside the top 30 ${((100 * champion.filter((c) => c > 30).length) / events).toFixed(0)}%`);
