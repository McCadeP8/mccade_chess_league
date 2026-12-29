/** The other games of the round: a walk round the hall while yours is going on. They move on as you do. */
import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Chess } from "chess.js";
import type { Speed } from "../../players/pool";
import { roundScripts, roundView, type EventState, type RoundScript } from "../../tournament/event";
import { WatchedGame, type Watched } from "../../tournament/watch";
import { Board, trackPieces } from "../Board";
import { closeSideEngine, sideEngine } from "../engine";
import { useCareer } from "./context";
import { moveText } from "./train-lib";

const MOST = 40;
const resultText = (score: number | null) => (score === null ? "playing" : score === 1 ? "1–0" : score === 0 ? "0–1" : "½–½");

export function OtherBoards({ state, speed, fraction, yourMove }: { state: EventState; speed: Speed; fraction: number; yourMove: boolean }) {
  const [open, setOpen] = useState(false), button = useRef<HTMLButtonElement>(null);
  const games = roundView(state, fraction);
  useEffect(() => closeSideEngine, []);
  if (!games.length) return null;
  const done = games.filter((g) => g.score !== null).length;
  return <>
    <button ref={button} className="note boards-open" onClick={() => setOpen(true)}>Other boards: {done} of {games.length} finished<b>Watch ›</b></button>
    {open && createPortal(<Hall state={state} speed={speed} fraction={fraction} yourMove={yourMove} onClose={() => { setOpen(false); button.current?.focus(); }} />, document.body)}
  </>;
}

function Hall({ state, speed, fraction, yourMove, onClose }: { state: EventState; speed: Speed; fraction: number; yourMove: boolean; onClose: () => void }) {
  const { career, look } = useCareer(), scripts = useMemo(() => roundScripts(state).slice(0, MOST), [state]);
  const [chosen, setChosen] = useState(0), [back, setBack] = useState(0), [, redraw] = useReducer((n: number) => n + 1, 0);
  const made = useRef(new Map<number, WatchedGame>()), here = useRef(true), box = useRef<HTMLDivElement>(null), wanted = useRef(chosen);
  wanted.current = chosen;
  useEffect(() => { here.current = true; box.current?.focus(); return () => { here.current = false; }; }, []);
  const who = (id: number): Watched => { const p = career.person(id)!; return { id: p.id, style: p.style, tempo: p.tempo, elo: p.ratings[speed] } as Watched; };
  const gameOf = (i: number) => {
    let g = made.current.get(i);
    if (!g) { const s = scripts[i]!; g = new WatchedGame(s, who(s.white), who(s.black), speed, sideEngine()); made.current.set(i, g); }
    return g;
  };
  const game = gameOf(chosen), due = game.due(fraction);
  useEffect(() => { void game.play(due, () => { redraw(); return here.current && wanted.current === chosen; }).catch(console.error); }, [game, due, chosen]);

  const count = Math.min(game.moves.length, due), at = Math.max(0, count - back), shown = game.moves.slice(0, at), last = shown.at(-1) ?? null;
  const pieces = useMemo(() => trackPieces(new Chess(), shown), [game, at]);
  const finished = (s: RoundScript) => fraction >= s.at, script = scripts[chosen]!, catching = !game.over && count < due;
  const name = (id: number) => { const p = career.person(id); return p ? `${p.title ? `${p.title} ` : ""}${p.name}` : "Unknown"; }, elo = (id: number) => career.person(id)?.ratings[speed];
  const seat = (id: number, colour: string) => <div className="boards-seat"><span>{name(id)} <small>{elo(id)}</small></span><small>{colour}</small></div>;
  const status = catching ? "Walking over to the board…" : back ? `${back} half-move${back === 1 ? "" : "s"} back` : finished(script) && game.over ? `${resultText(script.score)} by ${game.how}` : `${shown.length % 2 ? "Black" : "White"} is thinking`;
  const step = (n: number) => setBack(Math.max(0, Math.min(count, back - n)));
  return (
    <div className="boards-room" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Escape") onClose(); else if (e.key === "ArrowLeft") step(-1); else if (e.key === "ArrowRight") step(1); }}>
      <div ref={box} role="dialog" aria-modal="true" aria-label="Other boards" tabIndex={-1}>
        <header><h2>Other boards</h2><button className="btn btn-gold" onClick={onClose}>Back to your game</button></header>
        <p>{yourMove ? "It is your move, and your clock is running. " : ""}The other games move on as yours does.</p>
        <div className="boards-cols">
          <ul className="boards-list">{scripts.map((s, i) => <li key={s.seed}><button className={i === chosen ? "on" : ""} aria-pressed={i === chosen} onClick={() => { setChosen(i); setBack(0); }}><small>{i + 1}</small><span><span>{name(s.white)}</span><span>{name(s.black)}</span></span><b>{resultText(finished(s) ? s.score : null)}</b></button></li>)}</ul>
          <div className="boards-seen">
            {seat(script.black, "Black")}
            <Board key={chosen} look={look} pieces={pieces} lastMove={last} check={last && /[+#]/.test(last.san) ? pieces.find((p) => p.type === "k" && p.color !== last.color)?.square : null} />
            {seat(script.white, "White")}
            <p role="status">{last ? <b>{moveText(at - 1, last.san)}</b> : "No moves yet"} · {status}</p>
            <div className="steps"><button aria-label="First move" disabled={!at} onClick={() => setBack(count)}>⏮</button><button aria-label="Back a move" disabled={!at} onClick={() => step(-1)}>◀</button><button aria-label="Forward a move" disabled={!back} onClick={() => step(1)}>▶</button><button aria-label="Latest move" disabled={!back} onClick={() => setBack(0)}>⏭</button></div>
          </div>
        </div>
      </div>
    </div>
  );
}
