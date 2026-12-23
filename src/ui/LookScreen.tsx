import { useMemo } from "react";
import { Chess } from "chess.js";
import { Board, trackPieces } from "./Board";
import { Piece, PIECE_SETS } from "./pieces";
import { BOARDS, lookStyle, PIECE_COLORS, PRESETS, type Look } from "./themes";

export function LookScreen({ look, onChange, onBack }: { look: Look; onChange: (l: Look) => void; onBack: () => void }) {
  const demo = useMemo(() => {
    const c = new Chess();
    for (const m of "e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6".split(" ")) c.move(m);
    return { pieces: trackPieces(new Chess(), c.history({ verbose: true })), last: c.history({ verbose: true }).at(-1)! };
  }, []);
  const same = (a: Look) => a.board === look.board && a.set === look.set && a.colors === look.colors;
  return (
    <div className="menu-panel looks menu-fade">
      <div className="setup-head"><button className="menu-back" onClick={onBack}>← Back</button><h2 className="menu-heading">Board &amp; Pieces</h2><span className="menu-back ghost">← Back</span></div>
      <div className="looks-cols">
        <div className="looks-preview"><Board look={look} pieces={demo.pieces} lastMove={demo.last} /></div>
        <div className="looks-options">
          <div className="field"><span>Ready-made</span><div className="wrap">{PRESETS.map((p) => <button key={p.name} className={`chip-btn${same(p.look) ? " on" : ""}`} onClick={() => onChange(p.look)}>{p.name}</button>)}</div></div>
          <div className="field"><span>Board</span><div className="swatches">{BOARDS.map((b) => (
            <button key={b.id} className={`swatch${look.board === b.id ? " on" : ""}`} onClick={() => onChange({ ...look, board: b.id })}>
              <i style={{ background: `conic-gradient(${b.dark} 25%, ${b.light} 0 50%, ${b.dark} 0 75%, ${b.light} 0) 0 0 / 26px 26px`, borderColor: b.frame }} />{b.name}
            </button>))}</div></div>
          <div className="field"><span>Piece shape</span><div className="swatches">{PIECE_SETS.map((s) => (
            <button key={s.id} title={s.text} className={`swatch${look.set === s.id ? " on" : ""}`} style={lookStyle(look)} onClick={() => onChange({ ...look, set: s.id })}>
              <em><Piece type="n" color="w" set={s.id} /><Piece type="q" color="b" set={s.id} /></em>{s.name}
            </button>))}</div></div>
          <div className="field"><span>Piece colours</span><div className="swatches">{PIECE_COLORS.map((c) => (
            <button key={c.id} className={`swatch${look.colors === c.id ? " on" : ""}`} style={lookStyle({ ...look, colors: c.id })} onClick={() => onChange({ ...look, colors: c.id })}>
              <em><Piece type="p" color="w" set={look.set} /><Piece type="p" color="b" set={look.set} /></em>{c.name}
            </button>))}</div></div>
        </div>
      </div>
    </div>
  );
}
