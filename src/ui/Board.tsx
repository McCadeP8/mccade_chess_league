import type { Chess, Color, PieceSymbol, Square } from "chess.js";
import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { Piece } from "./pieces";
import { boardOf, lookStyle, type Look } from "./themes";

export interface Shown { readonly square: Square; readonly type: PieceSymbol; readonly color: Color; readonly key: string }
const FILES = "abcdefgh";

/** Names every piece so it keeps its identity from move to move, which is what lets pieces slide. */
export function trackPieces(start: Chess, moves: readonly { from: Square; to: Square; flags: string; promotion?: PieceSymbol; color: Color }[]): Shown[] {
  let list: Shown[] = start.board().flat().flatMap((p) => (p ? [{ square: p.square, type: p.type, color: p.color, key: p.color + p.type + p.square }] : []));
  for (const m of moves) {
    const taken = m.flags.includes("e") ? ((m.to[0]! + m.from[1]!) as Square) : m.to;
    const rook = m.flags.includes("k") ? ["h", "f"] : m.flags.includes("q") ? ["a", "d"] : null;
    list = list.filter((p) => !(p.square === taken && p.color !== m.color)).map((p) =>
      p.square === m.from ? { ...p, square: m.to, type: m.promotion ?? p.type }
        : rook && p.square === rook[0]! + m.from[1]! ? { ...p, square: (rook[1]! + m.from[1]!) as Square } : p);
  }
  return list;
}

interface Props {
  readonly look: Look;
  readonly pieces: readonly Shown[];
  readonly flipped?: boolean;
  readonly lastMove?: { from: string; to: string } | null;
  readonly check?: string | null;
  readonly premove?: { from: string; to: string } | null;
  readonly dots?: boolean;
  /** Which side can be picked up, if any. */
  readonly movable?: Color | null;
  readonly targets?: (from: Square) => readonly string[];
  readonly onMove?: (from: Square, to: Square) => void;
  readonly onCancel?: () => void;
  /** Touch-move: the only piece that may be picked up. */
  readonly only?: string | null;
  /** That piece has been touched and not yet placed, so it stays selected. */
  readonly held?: boolean;
  /** A piece with somewhere to go was picked up. */
  readonly onPick?: (square: Square) => void;
  /** Opening moves you know, the main one bold. */
  readonly arrows?: readonly { readonly from: string; readonly to: string; readonly main: boolean; readonly tone?: "best" | "bad" | "new" }[];
  /** A small mark on the corner of a square, such as a move's grade. */
  readonly badge?: { readonly square: string; readonly text: string; readonly className: string } | null;
  /** Squares whose piece starts a tactic, and whose piece is about to be lost. */
  readonly glow?: readonly string[]; readonly pulse?: readonly string[];
}

export function Board({ look, pieces, flipped = false, lastMove, check, premove, dots = true, movable = null, targets, onMove, onCancel, only = null, held: forced = false, onPick, arrows = [], badge, glow = [], pulse = [] }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<Square | null>(null);
  const [drag, setDrag] = useState<{ from: Square; x: number; y: number; moved: boolean; again: boolean; touch: boolean } | null>(null);
  const at = (sq: string) => pieces.find((p) => p.square === sq);
  const active = only && forced ? (only as Square) : selected && (!only || selected === only) && at(selected)?.color === movable ? selected : null;
  const options = active && targets ? targets(active) : [];

  const locate = (e: PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 8, y = ((e.clientY - r.top) / r.height) * 8;
    const col = Math.floor(x), row = Math.floor(y);
    const inside = col >= 0 && col < 8 && row >= 0 && row < 8;
    return { x, y, square: inside ? (`${FILES[flipped ? 7 - col : col]}${flipped ? row + 1 : 8 - row}` as Square) : null };
  };
  const down = (e: PointerEvent) => {
    if (e.button === 2) { setSelected(null); setDrag(null); onCancel?.(); return; }
    const { x, y, square } = locate(e);
    if (!square || !movable) return;
    if (active && options.includes(square)) { onMove?.(active, square); setSelected(null); return; }
    if (at(square)?.color === movable && (!only || square === only)) {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({ from: square, x, y, moved: false, again: active === square, touch: e.pointerType === "touch" });
      setSelected(square);
      if (targets?.(square).length) onPick?.(square);
    } else { setSelected(null); onCancel?.(); }
  };
  const move = (e: PointerEvent) => { if (drag) { const { x, y } = locate(e); setDrag({ ...drag, x, y, moved: drag.moved || Math.hypot(x - drag.x, y - drag.y) > 0.12 }); } };
  const up = (e: PointerEvent) => {
    if (!drag) return;
    const { square } = locate(e);
    if (drag.moved) { if (square && options.includes(square)) onMove?.(drag.from, square); if (square !== drag.from) setSelected(null); }
    else if (drag.again) setSelected(null);
    setDrag(null);
  };
  const place = (sq: string) => { const f = FILES.indexOf(sq[0]!), r = Number(sq[1]) - 1; return { x: flipped ? 7 - f : f, y: flipped ? r : 7 - r }; };

  const under = drag?.moved ? `${FILES[flipped ? 7 - Math.floor(drag.x) : Math.floor(drag.x)]}${flipped ? Math.floor(drag.y) + 1 : 8 - Math.floor(drag.y)}` : null;
  const theme = boardOf(look.board);
  return (
    <div className={`chessboard tex-${theme.texture ?? "plain"}`} style={lookStyle(look)}>
      <div ref={ref} className="squares" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)} onContextMenu={(e) => e.preventDefault()}>
        {Array.from({ length: 64 }, (_, i) => {
          const col = i % 8, row = Math.floor(i / 8);
          const sq = `${FILES[flipped ? 7 - col : col]}${flipped ? row + 1 : 8 - row}`;
          const cls = ["sq", (col + row) % 2 ? "dark" : "light"];
          if (lastMove && (lastMove.from === sq || lastMove.to === sq)) cls.push("last");
          if (premove && (premove.from === sq || premove.to === sq)) cls.push("pre");
          if (active === sq) cls.push("sel");
          if (check === sq) cls.push("check");
          if (under === sq && options.includes(sq)) cls.push("under");
          if (dots && options.includes(sq)) cls.push(at(sq) ? "take" : "dot-to");
          return <div key={sq} className={cls.join(" ")} data-square={sq} style={{ "--grain": `${(i * 53) % 97}px` } as CSSProperties} />;
        })}
        {pieces.map((p) => {
          const held = drag?.moved && drag.from === p.square;
          const { x, y } = held ? { x: drag.x - 0.5, y: drag.y - 0.5 } : place(p.square);
          return (
            <div key={p.key} className={`man${held ? (drag.touch ? " held touch" : " held") : ""}${movable === p.color ? " mine" : ""}${glow.includes(p.square) ? " glow" : ""}${pulse.includes(p.square) ? " pulse" : ""}`} style={{ transform: `translate(${x * 100}%, ${y * 100}%)` }}>
              <Piece type={p.type} color={p.color} set={look.set} />
            </div>
          );
        })}
        {arrows.length > 0 && (
          <svg className="arrows" viewBox="0 0 8 8" aria-hidden="true">
            {arrows.map(({ from, to, main, tone }) => {
              const a = place(from), b = place(to), dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len, w = main ? 0.1 : 0.05, head = main ? 0.36 : 0.24;
              const x0 = a.x + 0.5 + ux * 0.3, y0 = a.y + 0.5 + uy * 0.3, x1 = b.x + 0.5 - ux * 0.12, y1 = b.y + 0.5 - uy * 0.12, bx = x1 - ux * head, by = y1 - uy * head;
              const at = (x: number, y: number, k: number) => `${x - uy * k},${y + ux * k}`;
              return <polygon key={from + to} className={`${main ? "main" : ""}${tone ? ` ${tone}` : ""}`} points={[at(x0, y0, w), at(bx, by, w), at(bx, by, head / 2), `${x1},${y1}`, at(bx, by, -head / 2), at(bx, by, -w), at(x0, y0, -w)].join(" ")} />;
            })}
          </svg>
        )}
        {badge && <span className={`badge ${badge.className}`} aria-hidden="true" style={{ left: `${(place(badge.square).x + 1) * 12.5}%`, top: `${place(badge.square).y * 12.5}%` }}>{badge.text}</span>}
      </div>
      <div className="ranks" aria-hidden="true">{Array.from({ length: 8 }, (_, i) => <span key={i}>{flipped ? i + 1 : 8 - i}</span>)}</div>
      <div className="files" aria-hidden="true">{Array.from({ length: 8 }, (_, i) => <span key={i}>{FILES[flipped ? 7 - i : i]}</span>)}</div>
    </div>
  );
}
