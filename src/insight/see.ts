/**
 * Counting captures on a bare board, without the engine: what simple
 * exchanges win, and what a line of moves wins once its captures finish.
 * chess.js is too slow for this, and only needs to be right about the rules.
 */
export type Side = "w" | "b";
export type Piece = "p" | "n" | "b" | "r" | "q" | "k";
export interface Man { readonly type: Piece; readonly color: Side; /** Where it stood when the board was set up. */ readonly home: number }
/** 64 squares, a8 first and h1 last, as in a FEN. */
export type Board = (Man | null)[];

export const VALUE: Record<Piece, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
export const other = (c: Side): Side => (c === "w" ? "b" : "w");
export const indexOf = (square: string) => (8 - Number(square[1])) * 8 + square.charCodeAt(0) - 97;
export const squareAt = (i: number) => String.fromCharCode(97 + (i % 8)) + (8 - (i >> 3));

export function boardOf(fen: string): Board {
  const board: Board = [];
  for (const ch of fen.split(" ")[0]!) {
    if (ch === "/") continue;
    if (ch >= "1" && ch <= "8") for (let i = 0; i < Number(ch); i++) board.push(null);
    else board.push({ type: ch.toLowerCase() as Piece, color: ch < "a" ? "w" : "b", home: board.length });
  }
  return board;
}

const JUMPS: Record<"n" | "k", readonly (readonly [number, number])[]> = {
  n: [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]],
  k: [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]],
};
/** Squares from which a side's pieces bear on a square, ignoring pins. */
export function attackers(board: Board, target: number, by: Side): number[] {
  const found: number[] = [], file = target % 8, rank = target >> 3;
  const look = (f: number, r: number) => (f < 0 || f > 7 || r < 0 || r > 7 ? -1 : r * 8 + f);
  const is = (at: number, ...types: Piece[]) => at >= 0 && board[at]?.color === by && types.includes(board[at]!.type);
  for (const df of [-1, 1]) { const at = look(file + df, rank + (by === "w" ? 1 : -1)); if (is(at, "p")) found.push(at); }
  for (const [df, dr] of JUMPS.n) { const at = look(file + df, rank + dr); if (is(at, "n")) found.push(at); }
  for (const [df, dr] of JUMPS.k) {
    const near = look(file + df, rank + dr);
    if (is(near, "k")) found.push(near);
    for (let n = 1; ; n++) {
      const at = look(file + df * n, rank + dr * n);
      if (at < 0) break;
      if (!board[at]) continue;
      if (is(at, "q", df && dr ? "b" : "r")) found.push(at);
      break;
    }
  }
  return found;
}
const inCheck = (board: Board, side: Side) => { const king = board.findIndex((m) => m?.type === "k" && m.color === side); return king >= 0 && attackers(board, king, other(side)).length > 0; };

/** Points `side` wins by capturing on a square, with both sides taking back only while it pays. Pinned pieces cannot join in. */
export function exchange(board: Board, target: number, side: Side): number {
  const victim = board[target];
  if (!victim || victim.color === side || victim.type === "k") return 0;
  for (const from of attackers(board, target, side).sort((a, b) => VALUE[board[a]!.type] - VALUE[board[b]!.type])) {
    const next = [...board];
    next[target] = board[from]!; next[from] = null;
    if (inCheck(next, side)) continue;
    return Math.max(0, VALUE[victim.type] - exchange(next, target, other(side)));
  }
  return 0;
}

/** Makes a move on the board in place (castling, en passant and promotion included) and returns what it captured. */
export function push(board: Board, uci: string): Man | null {
  const from = indexOf(uci), to = indexOf(uci.slice(2)), man = board[from]!;
  let taken = board[to] ?? null;
  if (man.type === "p" && from % 8 !== to % 8 && !taken) { const at = (from >> 3) * 8 + (to % 8); taken = board[at] ?? null; board[at] = null; }
  if (man.type === "k" && Math.abs(from - to) === 2) { const rook = to > from ? from + 3 : from - 4; board[(from + to) / 2] = board[rook]!; board[rook] = null; }
  board[to] = uci[4] ? { ...man, type: uci[4] as Piece } : man;
  board[from] = null;
  return taken;
}
export const material = (board: Board, side: Side) => board.reduce((s, m) => s + (m && m.type !== "k" ? (m.color === side ? 1 : -1) * VALUE[m.type] : 0), 0);

/** Points the opponent wins by taking the piece just moved, less anything the move itself captured or promoted. */
export function hangs(board: Board, uci: string): number {
  const next = [...board], side = next[indexOf(uci)]!.color, taken = push(next, uci);
  return exchange(next, indexOf(uci.slice(2)), other(side)) - (taken ? VALUE[taken.type] : 0) - (uci[4] ? VALUE[uci[4] as Piece] - 1 : 0);
}

export interface Swing {
  /** Points won for good, and the half-move at which they were won. */
  readonly gain: number; readonly ply: number;
  /** Squares, on the starting board, of the other side's pieces it takes. */
  readonly takes: readonly string[];
}
/** What the side moving first wins along a line: only what it still has once captures have finished, and keeps to the end. */
export function swing(start: Board, line: readonly string[], side: Side): Swing | null {
  const board = [...start], before = material(board, side), settled: { ply: number; gain: number }[] = [];
  const taken: { ply: number; home: number; value: number }[] = [];
  const quiet = line.map((uci) => { const mover = board[indexOf(uci)]; if (!mover) return null; const t = push(board, uci); return { mover, t, loud: !!t || !!uci[4] }; });
  if (quiet.includes(null)) return null;
  const again = [...start];
  line.forEach((uci, i) => {
    const t = push(again, uci), next = other(quiet[i]!.mover.color);
    if (t && t.color !== side) taken.push({ ply: i, home: t.home, value: VALUE[t.type] });
    const calm = i === line.length - 1 ? !again.some((m, at) => m && m.color !== next && exchange(again, at, next) > 0) : !quiet[i + 1]!.loud && !quiet[i + 2]?.loud;
    if (calm) settled.push({ ply: i + 1, gain: material(again, side) - before });
  });
  let from = settled.length;
  while (from > 0 && settled[from - 1]!.gain >= 2) from--;
  if (from === settled.length) return null;
  const { ply, gain } = settled[from]!;
  // A piece that was simply traded off was not lost.
  const lost = taken.filter((t) => t.ply < ply && t.value >= 2), free = lost.filter((t) => { const back = quiet[t.ply + 1]?.t; return !back || VALUE[back.type] < t.value - 1; });
  return { gain, ply, takes: (free.length ? free : lost).map((t) => squareAt(t.home)) };
}
