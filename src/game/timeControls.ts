import type { Speed } from "../players/pool";

/** Part of a game: how many moves it covers (null: the rest), the minutes added when it starts, and the seconds a move while it lasts. */
export interface Period { readonly moves: number | null; readonly minutes: number; readonly increment: number }
/** minutes and increment are those of the first period, which for a simple control is the whole game. */
export interface TimeControl { readonly id: string; readonly speed: Speed; readonly minutes: number; readonly increment: number; readonly periods: readonly Period[] }
const staged = (id: string, speed: Speed, periods: readonly Period[]): TimeControl => ({ id, speed, minutes: periods[0]!.minutes, increment: periods[0]!.increment, periods });
const tc = (speed: Speed, minutes: number, increment: number) => staged(`${minutes}+${increment}`, speed, [{ moves: null, minutes, increment }]);
/** What the quick-game screen offers. */
export const TIME_CONTROLS: readonly TimeControl[] = [
  tc("blitz", 3, 0), tc("blitz", 3, 2), tc("blitz", 5, 0), tc("blitz", 5, 3),
  tc("rapid", 10, 0), tc("rapid", 15, 10), tc("rapid", 25, 10),
  tc("classical", 30, 20), tc("classical", 60, 30), tc("classical", 90, 30),
];
/** The controls of the big events. */
const STAGED: readonly TimeControl[] = [
  // World Championship, Candidates, Tata Steel.
  staged("wc", "classical", [{ moves: 40, minutes: 120, increment: 0 }, { moves: null, minutes: 30, increment: 30 }]),
  staged("norway", "classical", [{ moves: 40, minutes: 120, increment: 0 }, { moves: null, minutes: 0, increment: 10 }]),
  staged("grandswiss", "classical", [{ moves: 40, minutes: 100, increment: 30 }, { moves: 20, minutes: 50, increment: 30 }, { moves: null, minutes: 15, increment: 30 }]),
  // World Cup, national championship, national and international opens, Olympiad.
  staged("worldcup", "classical", [{ moves: 40, minutes: 90, increment: 30 }, { moves: null, minutes: 30, increment: 30 }]),
];

/**
 * A control by its id: a big event's, or any "minutes+seconds". With ":quick" on
 * the end, classical periods and increments are cut to a quarter; faster games
 * stay as they are.
 */
export function timeControl(id: string): TimeControl {
  if (id.endsWith(":quick")) {
    const full = timeControl(id.slice(0, -6));
    return full.speed !== "classical" ? full : staged(id, full.speed, full.periods.map((p) => ({ moves: p.moves, minutes: p.minutes / 4, increment: p.increment / 4 })));
  }
  const known = [...TIME_CONTROLS, ...STAGED].find((t) => t.id === id);
  if (known) return known;
  const [, m, s] = /^(\d+)\+(\d+)$/.exec(id) ?? [];
  if (!Number(m)) return TIME_CONTROLS[5]!;
  const length = Number(m) + (40 * Number(s)) / 60;
  return tc(length < 10 ? "blitz" : length < 40 ? "rapid" : "classical", Number(m), Number(s));
}

/** For people: "15+10", or "40 moves in 120 min, then 30 min, +30 s a move from move 41". */
export function controlLabel(t: TimeControl): string {
  if (t.periods.length === 1) return `${t.minutes}+${t.increment}`;
  let before = 0, from = 0;
  const parts: string[] = [];
  t.periods.forEach((p, i) => {
    if (p.increment && !from) from = before + 1;
    // A period that adds no time is not worth a mention: the one before is simply for the whole game.
    if (p.minutes) parts.push(p.moves === null ? `then ${p.minutes} min` : t.periods[i + 1]!.minutes ? `${p.moves} ${i ? "more" : "moves"} in ${p.minutes} min` : `${p.minutes} min`);
    before += p.moves ?? 0;
  });
  const increment = t.periods[t.periods.length - 1]!.increment;
  if (increment) parts.push(`+${increment} s a move${from > 1 ? ` from move ${from}` : ""}`);
  return parts.join(", ");
}

/** Where a side is after so many moves of its own: its period, and the moves left in it (null in the last one). */
export function periodAt(periods: readonly Period[], played: number): { readonly index: number; readonly period: Period; readonly movesLeft: number | null } {
  let end = 0;
  for (const [index, period] of periods.entries()) {
    if (period.moves === null) return { index, period, movesLeft: null };
    end += period.moves;
    if (played < end) return { index, period, movesLeft: end - played };
  }
  return { index: periods.length - 1, period: periods[periods.length - 1]!, movesLeft: null };
}
/** What a side's clock gains for playing its nth move: the increment, and the next period's time if this one is complete. */
export function gainMs(periods: readonly Period[], n: number): number {
  const { index, period, movesLeft } = periodAt(periods, n - 1);
  return period.increment * 1000 + (movesLeft === 1 ? (periods[index + 1]?.minutes ?? 0) * 60_000 : 0);
}
/** What a bot has to plan for: the moves until more time comes, and how much that brings over the 20 moves after. Undefined in the last period. */
export function nextPeriod(periods: readonly Period[], played: number): { readonly movesLeft: number; readonly bonusMs: number } | undefined {
  const { index, movesLeft } = periodAt(periods, played), next = periods[index + 1];
  return movesLeft === null || !next ? undefined : { movesLeft, bonusMs: next.minutes * 60_000 + 20 * next.increment * 1000 };
}
/** Minutes for the first 40 moves, increments included: 90+30 is 110. Everything the player sees is timed by it. */
export function budgetMinutes(t: Pick<TimeControl, "periods">): number {
  let ms = t.periods[0]!.minutes * 60_000;
  // Time that arrives on completing move 40 is too late to count.
  for (let n = 1; n <= 40; n++) ms += n < 40 ? gainMs(t.periods, n) : periodAt(t.periods, 39).period.increment * 1000;
  return ms / 60_000;
}

export function clockText(ms: number): string {
  const v = Math.max(0, ms);
  if (v < 10_000) return `0:0${(Math.floor(v / 100) / 10).toFixed(1)}`;
  const s = Math.ceil(v / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(s % 60).padStart(2, "0")}`;
}
