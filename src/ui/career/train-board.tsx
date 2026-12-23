/** Pieces the training, review and book screens share: a board you can play on, a line to step through, and keys. */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Chess, type Move, type PieceSymbol, type Square } from "chess.js";
import type { Engine } from "../../bots/engine";
import { winPercent } from "../../career/review";
import { Board, trackPieces } from "../Board";
import { engine } from "../engine";
import { Piece } from "../pieces";
import type { Look } from "../themes";
import { describe, evalText, moveText, readMove, START } from "./train-lib";
import "./training.css";

export interface Arrow { readonly from: string; readonly to: string; readonly main: boolean }
/** The position after `moves`, with a way to play the next one by hand or by typing it. */
export function PlayBoard({ look, dots = true, start = START, moves, flipped = false, onMove, arrows, glow, pulse, children }: {
  look: Look; dots?: boolean; start?: string; moves: readonly Move[]; flipped?: boolean;
  /** Left out while no move can be played. */
  onMove?: (m: Move) => void;
  arrows?: readonly Arrow[]; glow?: readonly string[]; pulse?: readonly string[]; children?: ReactNode;
}) {
  const fen = moves.at(-1)?.after ?? start;
  const chess = useMemo(() => new Chess(fen), [fen]);
  const pieces = useMemo(() => trackPieces(new Chess(start), moves), [start, moves]);
  const words = useMemo(() => describe(fen), [fen]);
  const [promoting, setPromoting] = useState<{ from: Square; to: Square; fen: string } | null>(null);
  const [text, setText] = useState(""), [bad, setBad] = useState(false);
  const asking = promoting?.fen === fen && onMove ? promoting : null;
  const turn = chess.turn(), last = moves.at(-1) ?? null;
  const legal = (from: Square) => chess.moves({ square: from, verbose: true });
  const play = (from: Square, to: Square, promotion?: PieceSymbol) => {
    const all = legal(from).filter((m) => m.to === to);
    if (all.length > 1 && !promotion) { setPromoting({ from, to, fen }); return; }
    const m = all.find((x) => x.promotion === promotion) ?? all[0];
    setPromoting(null);
    if (m) onMove?.(m);
  };
  const type = () => { const m = readMove(fen, text); setBad(!m); if (m) { setText(""); onMove?.(m); } };
  return (
    <div className="train-board">
      <div className="board-wrap">
        <Board key={start} look={look} pieces={pieces} flipped={flipped} dots={dots} lastMove={last} check={chess.inCheck() ? pieces.find((p) => p.type === "k" && p.color === turn)?.square : null}
          movable={onMove && !asking ? turn : null} targets={(from) => legal(from).map((m) => m.to)} onMove={play} arrows={arrows} glow={glow} pulse={pulse} />
        {asking && (
          <div className="promote" role="dialog" aria-label="Promote to" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setPromoting(null); } }}>
            {(["q", "r", "b", "n"] as const).map((t, i) => <button key={t} autoFocus={!i} aria-label={{ q: "Queen", r: "Rook", b: "Bishop", n: "Knight" }[t]} onClick={() => play(asking.from, asking.to, t)}><Piece type={t} color={turn} set={look.set} /></button>)}
          </div>
        )}
      </div>
      <p className="train-hidden" aria-live="polite">{last ? `Last move ${last.san}. ` : ""}{words}</p>
      {onMove && (
        <form className="train-type" onSubmit={(e) => { e.preventDefault(); type(); }}>
          <label><span>Or type a move</span><input value={text} aria-invalid={bad} autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder="Nf3" onChange={(e) => { setText(e.target.value); setBad(false); }} /></label>
          <button className="pill" disabled={!text.trim()}>Play</button>
          {bad && <span className="down" role="alert">Not a legal move here</span>}
        </form>
      )}
      {children}
    </div>
  );
}

/** A line of moves to step through: `at` moves of it are on the board. */
export function Line({ ply, sans, at, onAt }: { ply: number; sans: readonly string[]; at: number; onAt: (n: number) => void }) {
  return (
    <div className="train-line">
      <button className="pill" aria-label="Back a move" disabled={at <= 0} onClick={() => onAt(at - 1)}>◀</button>
      {sans.map((s, i) => <button key={i} className={`train-san${at === i + 1 ? " on" : ""}`} aria-current={at === i + 1 || undefined} onClick={() => onAt(i + 1)}>{i && (ply + i) % 2 ? s : moveText(ply + i, s)}</button>)}
      <button className="pill" aria-label="Forward a move" disabled={at >= sans.length} onClick={() => onAt(at + 1)}>▶</button>
    </div>
  );
}

/** cp from your side, or undefined while it is not known. */
export function EvalBar({ cp, note }: { cp?: number; note?: string }) {
  return (
    <div className="train-eval">
      <div aria-hidden="true"><i style={{ width: `${cp === undefined ? 50 : winPercent(cp)}%` }} /></div>
      <span>{cp === undefined ? note ?? "Working it out…" : evalText(cp)}</span>
    </div>
  );
}

/** Keys for the whole page, except while typing. */
export function useKeys(keys: Record<string, () => void>) {
  const now = useRef(keys);
  now.current = keys;
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null, act = now.current[e.key];
      if (!act || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || (t && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName))) return;
      e.preventDefault(); act();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
}
/** One question to the engine at a time: a new one, or leaving the screen, drops the last. */
export function useAsk() {
  const job = useRef<AbortController | null>(null);
  const stop = useCallback(() => job.current?.abort(), []);
  useEffect(() => stop, [stop]);
  const ask = useCallback((work: (e: Engine, signal: AbortSignal) => Promise<void>) => {
    stop();
    const mine = (job.current = new AbortController());
    work(engine(), mine.signal).catch((e) => { if (!mine.signal.aborted) console.error(e); });
  }, [stop]);
  return { ask, stop };
}
