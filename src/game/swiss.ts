/** Swiss pairings: same score plays same score, top half against bottom half, no rematches, colours kept fair. */
import type { Rng } from "../chess/rng";
import type { Score } from "./elo";

export interface Entrant { readonly id: number; readonly elo: number }
export interface Standing extends Entrant { score: number; colour: number; last: number; readonly met: number[]; readonly results: number[]; bye: boolean }
export interface Pairing { readonly white: Standing; readonly black: Standing }

export const enter = (field: readonly Entrant[]): Standing[] => field.map((e) => ({ id: e.id, elo: e.elo, score: 0, colour: 0, last: 0, met: [], results: [], bye: false }));
const order = (a: Standing, b: Standing) => b.score - a.score || b.elo - a.elo || a.id - b.id;

/** Nobody plays the same colour three times running, or gets three more of one than the other. */
const must = (s: Standing) => (s.colour >= 2 || s.last >= 2 ? -1 : s.colour <= -2 || s.last <= -2 ? 1 : 0);
const canPlay = (a: Standing, b: Standing, anyColour: boolean) => (anyColour || must(a) === 0 || must(a) !== must(b)) && !a.met.includes(b.id);
/** The place nearest to start, from lo up to (not including) hi, that suits; the lower of two equally near. */
function nearest(lo: number, hi: number, start: number, suits: (i: number) => boolean): number {
  for (let d = 0; start - d >= lo || start + d < hi; d++) {
    if (start - d >= lo && start - d < hi && suits(start - d)) return start - d;
    if (d && start + d >= lo && start + d < hi && suits(start + d)) return start + d;
  }
  return -1;
}
/** Every way of pairing a small field, tried in order, when the quick way keeps getting stuck. */
function searchPairs(left: readonly Standing[]): [Standing, Standing][] | null {
  const [a, ...rest] = left;
  if (!a) return [];
  for (const b of rest) if (canPlay(a, b, true)) { const more = searchPairs(rest.filter((s) => s !== b)); if (more) return [[a, b], ...more]; }
  return null;
}

export function pairRound(table: readonly Standing[], rng: Rng): { pairs: Pairing[]; bye: Standing | null } {
  const sorted = [...table].sort(order);
  let bye: Standing | null = null;
  if (sorted.length % 2) { const i = Math.max(0, sorted.findLastIndex((s) => !s.bye)); bye = sorted.splice(i, 1)[0]!; }
  const finish = (pairs: [Standing, Standing][]) => ({
    bye,
    pairs: pairs.map(([a, b]) => {
      const first = a.colour !== b.colour ? a.colour < b.colour : a.last !== b.last ? a.last < b.last : rng() < 0.5;
      return first ? { white: a, black: b } : { white: b, black: a };
    }),
  });
  for (let attempt = 0; attempt < 200; attempt++) {
    // Never a rematch; if fair colours keep making the round impossible, they give way.
    const any = attempt >= 100;
    const left = [...sorted], pairs: [Standing, Standing][] = [];
    let stuck = false;
    while (left.length) {
      const a = left.shift()!;
      let group = 0;
      while (group < left.length && left[group]!.score === a.score) group++;
      // Top half meets bottom half: start looking half a group down. Later attempts look around more.
      const start = Math.floor(group / 2) + (attempt ? Math.floor(rng() * Math.min(attempt, 6)) : 0);
      const suits = (k: number) => canPlay(a, left[k]!, any), same = nearest(0, group, start, suits), i = same >= 0 ? same : nearest(group, left.length, start, suits);
      if (i >= 0) { pairs.push([a, left.splice(i, 1)[0]!]); continue; }
      // Nobody left suits: take an opponent from the nearest pair whose other half does suit someone left.
      let mended = false;
      for (let k = pairs.length - 1; k >= 0 && !mended; k--) for (const [x, y] of [pairs[k]!, [pairs[k]![1], pairs[k]![0]] as const]) {
        const z = canPlay(a, x, any) ? left.findIndex((s) => canPlay(y, s, any)) : -1;
        if (z < 0) continue;
        pairs[k] = [a, x];
        pairs.push([y, left.splice(z, 1)[0]!]);
        mended = true;
        break;
      }
      if (!mended) { stuck = true; break; }
    }
    if (stuck) continue;
    return finish(pairs);
  }
  const found = sorted.length <= 30 ? searchPairs(sorted) : null;
  if (found) return finish(found);
  throw new Error("No legal pairing found");
}
const turn = (s: Standing, side: 1 | -1) => { s.colour += side; s.last = Math.sign(s.last) === side ? s.last + side : side; };
export function record({ white, black }: Pairing, score: Score): void {
  white.score += score; black.score += 1 - score;
  white.met.push(black.id); black.met.push(white.id);
  white.results.push(score); black.results.push(1 - score);
  turn(white, 1); turn(black, -1);
}
/** Final order: score, then the opponents' scores without the weakest (Buchholz Cut 1), then rating. */
export function standings(table: readonly Standing[]): (Standing & { buchholz: number })[] {
  const by = new Map(table.map((s) => [s.id, s.score]));
  return table.map((s) => { const o = s.met.map((id) => by.get(id)!).sort((a, b) => a - b); return { ...s, buchholz: o.slice(1).reduce((x, y) => x + y, 0) }; })
    .sort((a, b) => b.score - a.score || b.buchholz - a.buchholz || b.elo - a.elo);
}
export function playSwiss(field: readonly Entrant[], rounds: number, play: (white: Standing, black: Standing) => Score, rng: Rng) {
  const table = enter(field);
  for (let r = 0; r < rounds; r++) {
    const { pairs, bye } = pairRound(table, rng);
    for (const p of pairs) record(p, play(p.white, p.black));
    if (bye) { bye.score += 1; bye.bye = true; }
  }
  return standings(table);
}
