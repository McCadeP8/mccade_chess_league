/** The board, both clocks and everything around them for one game. What the game is for (a quick game, a career event) is up to whoever shows it. */
import { useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { Chess, type Color, type Move, type PieceSymbol, type Square } from "chess.js";
import type { Prep } from "../bots/repertoire";
import { openingName } from "../chess/openings";
import { Session, type Result, type SessionSetup } from "../game/session";
import { clockText, type TimeControl } from "../game/timeControls";
import type { PositionAnalysis } from "../insight/analyse";
import { arrowsAt, type Bag } from "../insight/bag";
import { Thinker, type Seen, type ThinkSetup } from "../insight/thinker";
import type { AnyTitle } from "../tournament/types";
import { Board, trackPieces } from "./Board";
import { engine } from "./engine";
import { isTouch, Sheet, SMALL, useAwake, useMedia } from "./phone";
import { Piece } from "./pieces";
import { Plate } from "./Plate";
import { sounds } from "./sound";
import type { Options, SavedGame } from "./store";
import { lookStyle, type Look } from "./themes";
import { ThinkPanel } from "./ThinkPanel";

export type TableSave = Pick<SavedGame, "moves" | "clocks" | "evals" | "touched" | "times" | "thinkingMs" | "drawOffers" | "analysis">;
export interface Sitter { readonly name: string; readonly country: string; readonly main: string; readonly accent: string; readonly elo: number; readonly title: AnyTitle }
export interface TableProps {
  readonly player: SessionSetup["player"]; readonly them: Sitter; readonly me: Sitter; readonly tc: TimeControl; readonly color: Color;
  readonly saved?: Partial<TableSave>; readonly extra?: Partial<SessionSetup>; readonly rng?: () => number; readonly prep?: Prep;
  /** Thinking brings knowledge. Without it, the game is played on your own. */
  readonly think?: ThinkSetup; readonly bag?: Bag;
  readonly subtitle: string; readonly look: Look; readonly options: Options; readonly notes?: readonly string[];
  readonly onSave: (s: TableSave) => void; readonly onEnd: (r: Result, s: Session, t: Thinker | null) => void;
  /** After each of your moves, with the position it was played in. */
  readonly onMoved?: (m: Move, analysis: PositionAnalysis | null) => void;
  /** Shown over the board once the game has ended. */
  readonly card: (hide: () => void) => ReactNode; readonly aside?: (s: Session) => ReactNode;
  readonly exitLabel?: string; readonly onExit: () => void; readonly onLook?: () => void;
}
const NAMES: Record<PieceSymbol, string> = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const FULL: [PieceSymbol, number][] = [["q", 1], ["r", 2], ["b", 2], ["n", 2], ["p", 8]];

export function Table({ player, them, me, tc, color, saved, extra, rng, prep, think, bag, subtitle, look, options, notes = [], onSave, onEnd, onMoved, card, aside, exitLabel, onExit, onLook }: TableProps) {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const [flipped, setFlipped] = useState(color === "b");
  const [viewing, setViewing] = useState<number | null>(null);
  const [promoting, setPromoting] = useState<{ from: Square; to: Square } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [showResult, setShowResult] = useState(true);
  const [copied, setCopied] = useState(false);
  const small = useMedia(SMALL), [menu, setMenu] = useState(false);
  /** Your move as it stands on the board, waiting for you to press the clock. */
  const [pending, setPending] = useState<Move | null>(null);
  const placed = useRef<Move | null>(null);
  placed.current = pending;
  /** The piece you have touched, and so have to move. */
  const touched = useRef<string | null>(saved?.touched ?? null);
  const warned = useRef(false);
  const { session, thinker } = useMemo(() => {
    const session = new Session({ ...(think && { settleMs: 450 }), ...extra, player, elo: them.elo, userElo: me.elo, tc, color, prep, moves: saved?.moves, clocks: saved?.clocks, evals: saved?.evals, times: saved?.times, thinkingMs: saved?.thinkingMs, drawOffers: saved?.drawOffers }, engine(), rng ?? Math.random);
    const thinker = think ? new Thinker(engine(), session, think, !matchMedia("(prefers-reduced-motion: reduce)").matches) : null;
    thinker?.remember(saved?.analysis);
    return { session, thinker };
    // One session for the life of this screen.
    // eslint-disable-next-line
  }, []);
  const seen = useRef<Seen | null>(null);
  const [pointed, setPointed] = useState<string | null>(null);
  const calls = useRef({ onSave, onEnd, onMoved });
  calls.current = { onSave, onEnd, onMoved };
  session.fastThink = options.fastThink;
  const settings = useRef(options);
  settings.current = options;
  const press = () => { if (pending && session.userToMove) session.move(pending.from, pending.to, pending.promotion); };

  useEffect(() => {
    const save = () => {
      if (session.result) return;
      const analysis = thinker?.current;
      calls.current.onSave({ moves: session.history.map((m) => m.san), clocks: { w: session.clock("w"), b: session.clock("b") }, evals: session.evals, touched: touched.current, times: session.times, thinkingMs: session.thinkingMs(), drawOffers: session.drawOffers, ...(analysis ? { analysis } : {}) });
    };
    const look = () => {
      seen.current = thinker?.see() ?? null;
      const locked = session.locked, at = touched.current;
      if (placed.current && locked.has(placed.current.lan)) setPending(null);
      // Touch-move cannot hold you to a piece that only has blunders left.
      if (at && session.userToMove && session.chess.moves({ square: at as Square, verbose: true }).every((m) => locked.has(m.lan))) touched.current = null;
      redraw();
    };
    session.onChange = () => { thinker?.update(); save(); look(); };
    session.onBotChosen = (san) => thinker?.ahead(san);
    if (thinker) thinker.onReady = () => { if (thinker.current) save(); look(); };
    session.onMove = (m, byUser) => {
      setViewing(null); setPointed(null);
      if (byUser) calls.current.onMoved?.(m, thinker?.analyses.get(session.history.length - 1) ?? null);
      if (byUser) { touched.current = null; setPending(null); }
      if (byUser && settings.current.pressClock) { sounds.clock(); if (/[+#]/.test(m.san)) sounds.check(); }
      else if (/[+#]/.test(m.san)) sounds.check(); else if (m.captured) sounds.capture(); else if (/O-O/.test(m.san)) sounds.castle(); else sounds.move();
    };
    session.onEnd = (result) => {
      thinker?.stop();
      calls.current.onEnd(result, session, thinker);
      setPromoting(null); setConfirming(false); setPending(null);
      setTimeout(() => (result.score === 1 ? sounds.win : result.score === 0 ? sounds.lose : sounds.draw)(), 250);
    };
    if (!session.history.length) sounds.start();
    thinker?.update();
    session.start();
    const timer = setInterval(() => {
      session.tick();
      if (!session.result && !warned.current && tc.minutes >= 3 && session.clock(color) < 20_000) { warned.current = true; sounds.low(); }
      look();
    }, 100);
    window.addEventListener("pagehide", save);
    // A phone that is put away or takes a call stops the clocks, as if you had saved and left.
    const away = () => {
      if (session.result || !isTouch()) return;
      if (document.visibilityState === "hidden") { save(); session.stop(); } else { session.start(); thinker?.update(); }
    };
    document.addEventListener("visibilitychange", away);
    return () => { document.removeEventListener("visibilitychange", away); clearInterval(timer); save(); session.stop(); thinker?.stop(); window.removeEventListener("pagehide", save); };
    // eslint-disable-next-line
  }, []);

  const history = session.history, count = history.length;
  const view = viewing ?? count;
  const live = view === count;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const go = (n: number) => { e.preventDefault(); setViewing(n >= count ? null : Math.max(0, n)); };
      if (e.key === " " && pending) { e.preventDefault(); press(); }
      else if (e.key === "ArrowLeft") go(view - 1);
      else if (e.key === "ArrowRight") go(view + 1);
      else if (e.key === "ArrowUp") go(0);
      else if (e.key === "ArrowDown") go(count);
      else if (e.key === "f") setFlipped((f) => !f);
      else if (e.key === "Escape") { session.premove = null; setPromoting(null); setConfirming(false); redraw(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const pieces = useMemo(() => trackPieces(new Chess(), pending && view === count ? [...history, pending] : history.slice(0, view)), [history, view, count, pending]);
  const opening = useMemo(() => openingName(history.map((m) => m.san)), [history]);
  const last = history[view - 1] ?? null;
  const toMove: Color = view % 2 ? "b" : "w";
  const check = last && /[+#]/.test(last.san) ? pieces.find((p) => p.type === "k" && p.color === toMove)?.square : null;

  /** Where a piece can go, leaving out the blunders you would not play. */
  const free = (from: Square) => session.chess.moves({ square: from, verbose: true }).filter((m) => !session.locked.has(m.lan)).map((m) => m.to);
  const targets = (from: Square): string[] => {
    // The piece you just placed can still go elsewhere, or back while you think.
    if (pending && from === pending.to) return [pending.from, ...free(pending.from)].filter((s) => s !== from);
    if (session.userToMove) return free(from);
    // Premoves: anywhere the piece could go if it were your turn now.
    const fen = session.chess.fen().split(" ");
    fen[1] = color; fen[3] = "-";
    try { return new Chess(fen.join(" ")).moves({ square: from, verbose: true }).map((m) => m.to); } catch { return []; }
  };
  const onMove = (from: Square, to: Square) => {
    if (!session.userToMove) { session.premove = { from, to }; redraw(); return; }
    if (pending && from === pending.to) { if (to === pending.from) { setPending(null); return; } from = pending.from; }
    if (session.chess.moves({ square: from, verbose: true }).some((m) => m.to === to && m.promotion)) setPromoting({ from, to });
    else place(from, to);
  };
  const place = (from: Square, to: Square, promotion?: PieceSymbol) => {
    if (!options.pressClock) { session.move(from, to, promotion); return; }
    const m = session.chess.moves({ square: from, verbose: true }).find((x) => x.to === to && x.promotion === promotion);
    if (!m || session.locked.has(m.lan)) return;
    if (options.touchMove && !touched.current) touched.current = from;
    setPending(m);
    if (m.captured) sounds.capture(); else if (/O-O/.test(m.san)) sounds.castle(); else sounds.move();
  };
  const pick = (sq: Square) => {
    if (!session.userToMove) return;
    if (options.touchMove && !touched.current) { touched.current = pending?.to === sq ? pending.from : sq; redraw(); }
    else if (pending && sq !== pending.to) setPending(null);
  };

  const playUci = (uci: string) => {
    if (viewing !== null) setViewing(null);
    if (session.userToMove) place(uci.slice(0, 2) as Square, uci.slice(2, 4) as Square, uci[4] as PieceSymbol | undefined);
  };
  const jump = (ms: number) => { if (thinker?.jump(ms)) redraw(); };

  const taken = (by: Color) => {
    const other = by === "w" ? "b" : "w";
    const left = (c: Color, t: PieceSymbol) => pieces.filter((p) => p.color === c && p.type === t).length;
    const total = (c: Color) => pieces.filter((p) => p.color === c).reduce((s, p) => s + VALUE[p.type], 0);
    const lead = total(by) - total(other);
    return (
      <span className="taken">
        {FULL.flatMap(([t, n]) => Array.from({ length: Math.max(0, n - left(other, t)) }, (_, i) => <span key={t + i} className="taken-piece"><Piece type={t} color={other} set={look.set} /></span>))}
        {lead > 0 && <b>+{lead}</b>}
      </span>
    );
  };
  const plate = (c: Color) => {
    const mine = c === color;
    const active = !session.result && session.chess.turn() === c;
    const who = mine ? me : them;
    return (
      <div className={`seat-row${active ? " active" : ""}`}>
        <Plate {...who} title={who.title} line={mine ? tc.speed : active && !session.result ? "thinking…" : player.style} />
        {taken(c)}
      </div>
    );
  };

  const face = (c: Color) => {
    const ms = session.clock(c) + (c === color ? thinker?.catchingUp ?? 0 : 0), on = !session.result && session.chess.turn() === c;
    return <div className={`clock${on ? " on" : ""}${ms < 20_000 ? " low" : ""}`} data-testid={c === color ? "my-clock" : "bot-clock"}>{clockText(ms)}</div>;
  };
  /** Moves to the next time control, where there is one. */
  const period = (c: Color) => { const n = session.movesToNextPeriod(c); return n !== null && !session.result && <small className="period">{n} move{n === 1 ? "" : "s"} to more time</small>; };
  /** The button on one side's end of the clock. Down means that side has moved. */
  const plunger = (c: Color) => {
    const down = !session.result && session.chess.turn() !== c;
    return c === color && options.pressClock
      ? <button className={`plunger mine${down ? " down" : ""}${pending ? " ready" : ""}`} disabled={!pending || !session.userToMove} onClick={press} aria-label="Press the clock to make your move">{pending ? "Press" : ""}</button>
      : <div className={`plunger${down ? " down" : ""}`} aria-hidden="true" />;
  };

  const copyPgn = () => {
    const pgn = new Chess();
    history.forEach((m) => pgn.move(m.san));
    const r = session.result, white = color === "w";
    pgn.setHeader("Event", "McCade's Chess League"); pgn.setHeader("White", white ? me.name : them.name); pgn.setHeader("Black", white ? them.name : me.name);
    pgn.setHeader("Result", !r ? "*" : r.score === 0.5 ? "1/2-1/2" : (r.score === 1) === white ? "1-0" : "0-1");
    void navigator.clipboard.writeText(pgn.pgn()).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }, () => undefined);
  };
  const listEnd = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = listEnd.current; if (!el) return; if (viewing === null) { el.scrollTop = el.scrollHeight; el.scrollLeft = el.scrollWidth; } else el.querySelector(".phone-moves .on")?.scrollIntoView({ block: "nearest", inline: "center" }); }, [count, viewing, small]);
  useAwake(!session.result);

  const top: Color = flipped ? "w" : "b", bottom: Color = flipped ? "b" : "w";
  const done = session.result;
  const now = seen.current, sees = (kind: string) => live && !pending ? now?.signals.find((x) => x.kind === kind) : undefined, mate = sees("mate");
  const arrows = useMemo(() => (think && bag && live && !done && session.userToMove && !pending ? arrowsAt(bag, session.chess, me.elo) : []), [think, bag, live, done, count, pending, me.elo, session]);
  const pointing = pointed && live && !pending && session.userToMove ? { from: pointed.slice(0, 2), to: pointed.slice(2, 4) } : null;
  const table = (
        <section className="table-side">
          {plate(top)}
          <div className="board-wrap">
            <Board look={look} pieces={pieces} flipped={flipped} dots={options.dots} arrows={arrows} glow={sees("tactic")?.squares} pulse={sees("danger")?.squares} lastMove={pointing ?? (live && pending ? pending : last)} check={live && pending ? null : check} premove={live ? session.premove : null}
              movable={live && !done && !promoting && (session.userToMove || !options.pressClock) ? color : null} only={!session.userToMove ? null : pending && options.touchMove ? pending.to : touched.current} held={!pending && !!touched.current && session.userToMove} onPick={pick} targets={targets} onMove={onMove} onCancel={() => { session.premove = null; redraw(); }} />
            {mate && <div key={count} className={`mate-call${mate.side === "them" ? " bad" : ""}`} role="status">Mate in {mate.mateIn}{mate.side === "them" ? " against you" : ""}</div>}
            {promoting && (
              <div className="promote" role="dialog" aria-label="Promote to">
                {(["q", "r", "b", "n"] as const).map((t) => <button key={t} aria-label={{ q: "Queen", r: "Rook", b: "Bishop", n: "Knight" }[t]} onClick={() => { place(promoting.from, promoting.to, t); setPromoting(null); }}><Piece type={t} color={color} set={look.set} /></button>)}
              </div>
            )}
            {done && showResult && card(() => setShowResult(false))}
          </div>
          {plate(bottom)}
        </section>
  );
  const clocks = (
        <div className={`chess-clock${options.pressClock ? "" : " auto"}${sees("onlyMove") ? " throb" : ""}`}>
          {plunger(top)}<div className="face">{face(top)}{period(top)}</div>
          <span className="clock-brand" aria-hidden="true">McCade's</span>
          <div className="face">{face(bottom)}{period(bottom)}</div>{plunger(bottom)}
        </div>
  );
  const thinking = thinker && <ThinkPanel thinker={thinker} seen={now} thinkingMs={Math.max(0, session.thinkingMs() - thinker.catchingUp)} yours={session.userToMove} over={!!done} canJump={(ms) => session.canAdvance(ms) && !thinker.catchingUp} only={options.touchMove && session.userToMove ? (pending?.from ?? touched.current) : null} onJump={jump} onPlay={playUci} onPoint={setPointed} />;
  const offered = session.drawOffer && <div className="note offer"><span>{them.name} offers a draw. Play on to decline.</span><button className="btn btn-gold" onClick={() => session.acceptDraw()}>Accept the draw</button></div>;
  const stepping = (
          <div className="steps">
            <button aria-label="First move" disabled={view === 0} onClick={() => setViewing(0)}>⏮</button>
            <button aria-label="Back a move" disabled={view === 0} onClick={() => setViewing(view - 1)}>◀</button>
            <button aria-label="Forward a move" disabled={live} onClick={() => setViewing(view + 1 >= count ? null : view + 1)}>▶</button>
            <button aria-label="Latest move" disabled={live} onClick={() => setViewing(null)}>⏭</button>
          </div>
  );
  if (small) return (
    <div className={`app phone${thinker ? "" : " solo"}`} style={lookStyle(look)}>
      <main className="game">
        {table}
        {clocks}
        <section className="phone-panel">
          {session.engineError && <div className="note bad">The chess engine stopped. Leave the game and press Continue to pick it up again.</div>}
          {offered}
          {session.drawAnswer && <div className="note">{them.name} declines the draw.</div>}
          {count < 4 && !done && notes.map((n) => <div key={n} className="note">{n}</div>)}
          {!done && thinking}
          {!thinker && !done && <div className="phone-quiet"><b>{opening || (count ? "Irregular opening" : "Starting position")}</b><span>{session.userToMove ? "Your move" : `${them.name} is thinking`}</span></div>}
          {done && <div className="phone-over"><button className="btn btn-gold" onClick={() => setShowResult(true)}>Result</button><button className="btn btn-dark" onClick={onExit}>{exitLabel ?? "Menu"}</button></div>}
        </section>
        <nav className="phone-bar" aria-label="Game">
          <button className="phone-menu" aria-label="Game menu" onClick={() => { setConfirming(false); setMenu(true); }}>☰</button>
          <div className="phone-moves" ref={listEnd}>{history.map((m, k) => <button key={k} className={view === k + 1 ? "on" : ""} aria-label={`Move ${Math.floor(k / 2) + 1}, ${m.san}`} onClick={() => setViewing(k + 1 === count ? null : k + 1)}>{k % 2 ? "" : <small>{k / 2 + 1}.</small>}{m.san}</button>)}{!count && <span>{color === "w" ? "You're White. Your move!" : `${them.name} opens with White.`}</span>}</div>
          <button aria-label="Back a move" disabled={view === 0} onClick={() => setViewing(view - 1)}>◀</button>
          <button aria-label="Forward a move" disabled={live} onClick={() => setViewing(view + 1 >= count ? null : view + 1)}>▶</button>
        </nav>
      </main>
      {menu && <Sheet title="Your game" onClose={() => setMenu(false)}>
        <p className="sheet-line"><b>{subtitle}</b><span>{opening || "Starting position"}</span></p>
        {aside?.(session)}
        {notes.map((n) => <div key={n} className="note">{n}</div>)}
        <div className="actions">
            {done ? <>
              <button className="btn btn-gold" onClick={() => { setShowResult(true); setMenu(false); }}>{showResult ? "Result shown" : "Result"}</button>
              <button className="btn btn-dark" onClick={copyPgn}>{copied ? "Copied!" : "Copy PGN"}</button>
            </> : confirming ? <>
              <button className="btn btn-fold" onClick={() => { setMenu(false); session.resign(); }}>Yes, resign</button>
              <button className="btn btn-dark" onClick={() => setConfirming(false)}>Keep playing</button>
            </> : <>
              <button className="btn btn-dark" disabled={!session.canOfferDraw()} onClick={() => { session.offerDraw(); setMenu(false); }}>Offer draw</button>
              <button className="btn btn-fold" onClick={() => setConfirming(true)}>Resign</button>
            </>}
          </div>
        <div className="sheet-buttons">
          <button className="btn btn-dark" onClick={() => { setFlipped((f) => !f); setMenu(false); }}>Flip board</button>
          {onLook && <button className="btn btn-dark" onClick={() => { setMenu(false); onLook(); }}>Board &amp; Pieces</button>}
          <button className="btn btn-dark" onClick={onExit}>{done ? exitLabel ?? "Menu" : "Save & leave"}</button>
        </div>
        {!done && <p className="train-small">Your clock keeps running while this is open.</p>}
      </Sheet>}
    </div>
  );
  return (
    <div className="app" style={lookStyle(look)}>
      <header className="top-bar">
        <div className="top-title">
          <h1>McCade's Chess League</h1>
          <span className="event-name">{subtitle}</span>
        </div>
        <div className="top-buttons">
          <button className="pill" onClick={() => setFlipped((f) => !f)}>Flip board</button>
          {onLook && <button className="pill" onClick={onLook}>Board &amp; Pieces</button>}
          <button className="pill" onClick={onExit}>{done ? exitLabel ?? "Menu" : "Save & leave"}</button>
        </div>
      </header>
      <main className="game">
        {table}
        {clocks}
        <aside className={`game-panel${thinker ? " thinking" : ""}`}>
          <div className="opening"><small>Opening</small><span>{opening || (count ? "Irregular opening" : "Starting position")}</span></div>
          {count < 12 && notes.map((n) => <div key={n} className="note">{n}</div>)}
          {aside?.(session)}
          {session.engineError && <div className="note bad">The chess engine stopped. Leave the game and press Continue to pick it up again.</div>}
          <div className="moves" ref={listEnd}>
            {Array.from({ length: Math.ceil(count / 2) }, (_, i) => (
              <div className="move-row" key={i}>
                <span>{i + 1}.</span>
                {[i * 2, i * 2 + 1].map((k) => history[k] ? <button key={k} className={view === k + 1 ? "on" : ""} onClick={() => setViewing(k + 1 === count ? null : k + 1)}>{history[k]!.san}</button> : <i key={k} />)}
              </div>
            ))}
            {!count && <div className="moves-empty">{color === "w" ? "You're White. Your move!" : `${them.name} opens with White.`}</div>}
          </div>
          {stepping}
          {thinking}
          {offered}
          <div className="actions">
            {done ? <>
              <button className="btn btn-gold" onClick={() => setShowResult(true)}>{showResult ? "Result shown" : "Result"}</button>
              <button className="btn btn-dark" onClick={copyPgn}>{copied ? "Copied!" : "Copy PGN"}</button>
            </> : confirming ? <>
              <button className="btn btn-fold" onClick={() => session.resign()}>Yes, resign</button>
              <button className="btn btn-dark" onClick={() => setConfirming(false)}>Keep playing</button>
            </> : <>
              <button className="btn btn-dark" disabled={!session.canOfferDraw()} onClick={() => session.offerDraw()}>Offer draw</button>
              <button className="btn btn-fold" onClick={() => setConfirming(true)}>Resign</button>
            </>}
          </div>
          {pending ? <div className="note">Press your clock (or the space bar) to play {pending.san}.</div>
            : touched.current && session.userToMove && !done && <div className="note">Touch-move: you have to move the {NAMES[session.chess.get(touched.current as Square)?.type ?? "p"]} on {touched.current}.</div>}
          {session.drawAnswer && <div className="note">{them.name} declines the draw.</div>}
        </aside>
      </main>
    </div>
  );
}
