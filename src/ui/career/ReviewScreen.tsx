/** One of your games after it is over: step through it, see what the review found, and try other moves against the engine. */
import { controlLabel, timeControl } from "../../game/timeControls";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Move } from "chess.js";
import type { StoredGame } from "../../career/career";
import { openingName, positionKey } from "../../chess/openings";
import { startReview } from "./CareerGame";
import { useCareer } from "./context";
import { EvalBar, Line, PlayBoard, useAsk, useKeys, type Arrow } from "./train-board";
import { bestMove, missedText, moveText, playLine, plural, pointsBySkill, sideName, span, START, verdict, VERDICT } from "./train-lib";

const PARTS = ["Turning points", "Traps", "Walked past", "Found it yourself", "Your clock", "Bag and training"] as const;
type Part = (typeof PARTS)[number];
/** Moves away from the game: a line to look at, or your own tries against the engine. */
interface Branch { readonly from: number; readonly moves: readonly Move[]; readonly at: number; readonly kind: "line" | "play"; readonly title: string }

export function ReviewScreen({ gameId }: { gameId: number }) {
  const { career, back } = useCareer(), game = career.data.games.find((g) => g.id === gameId);
  if (!game) return <div className="menu-panel narrow"><p>That game is no longer kept.</p><button className="btn btn-gold" onClick={back}>Done</button></div>;
  return <Viewer key={gameId} game={game} />;
}
/** How you were thinking is kept until the review is complete. Placement games and very old ones never get one. */
export const unfinished = (g: StoredGame) => !!g.insight;

function Viewer({ game }: { game: StoredGame }) {
  const ui = useCareer(), { back, look, options } = ui, { ask, stop } = useAsk(), { review } = game;
  const all = useMemo(() => playLine(game.moves), [game.moves]), me = game.color;
  const [view, setView] = useState(all.length), [branch, setBranch] = useState<Branch | null>(null), [flipped, setFlipped] = useState(me === "b"), [part, setPart] = useState<Part>("Turning points");
  /** Evaluations by position, from your side. */
  const [evals, setEvals] = useState<Record<string, number>>({}), [thinking, setThinking] = useState(false);
  const waiting = unfinished(game);
  const moves = useMemo(() => (branch ? [...all.slice(0, branch.from), ...branch.moves.slice(0, branch.at)] : all.slice(0, view)), [all, view, branch]);
  const last = moves.at(-1), fen = last?.after ?? START, over = useMemo(() => verdict(START, moves, me), [moves, me]);
  const opening = useMemo(() => openingName(game.moves), [game.moves]);
  // Carries on with a review that was cut short, say by closing the browser. Does nothing if one is being made.
  useEffect(() => { if (waiting) startReview(ui, game.id); }, [waiting, game.id]);
  const keep = (at: string, cp: number) => setEvals((e) => ({ ...e, [at]: cp }));

  // While the review is being made the engine is busy with it, so only your own tries interrupt it.
  const known = evals[fen] !== undefined;
  useEffect(() => {
    if (known || over || thinking || (waiting && !branch)) return;
    const t = setTimeout(() => ask(async (engine, signal) => { const a = await bestMove(engine, fen, signal, 400); if (a) keep(fen, fen.split(" ")[1] === me ? a.cp : -a.cp); }), 300);
    return () => clearTimeout(t);
  }, [fen, known, over, thinking, waiting, branch, ask, me]);

  const reset = () => { if (thinking) { stop(); setThinking(false); } };
  const go = (n: number) => { reset(); setBranch(null); setView(Math.max(0, Math.min(all.length, n))); };
  const show = (from: number, sans: readonly string[], title: string, at = 1) => {
    reset(); setView(from);
    const line = playLine(sans, all[from - 1]?.after ?? START);
    setBranch(line.length ? { from, moves: line, at: Math.min(at, line.length), kind: "line", title } : null);
  };
  const step = (n: number) => { if (branch) { reset(); setBranch({ ...branch, at: Math.max(0, Math.min(branch.moves.length, branch.at + n)) }); } else go(view + n); };
  /** Your move, from wherever you are; the engine plays the other side. */
  const play = (m: Move) => {
    const from = branch?.from ?? view, mine = [...(branch?.moves.slice(0, branch.at) ?? []), m];
    const put = (x: readonly Move[]) => setBranch({ from, moves: x, at: x.length, kind: "play", title: "Your own tries" });
    put(mine);
    if (verdict(START, [...all.slice(0, from), ...mine], me)) { reset(); return; }
    setThinking(true);
    ask(async (engine, signal) => {
      try {
        const a = await bestMove(engine, m.after, signal, 900), reply = a && playLine([a.san], m.after)[0];
        if (signal.aborted) return;
        if (a && reply) { const cp = m.color === me ? -a.cp : a.cp; keep(m.after, cp); keep(reply.after, cp); put([...mine, reply]); }
      } finally { if (!signal.aborted) setThinking(false); }
    });
  };
  useKeys({ ArrowLeft: () => step(-1), ArrowRight: () => step(1), ArrowUp: () => go(0), ArrowDown: () => go(all.length), f: () => setFlipped(!flipped), Escape: () => branch && go(branch.from) });

  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = list.current, on = el?.querySelector<HTMLElement>(".on"); if (el) el.scrollTop = on ? on.offsetTop - el.clientHeight / 2 : 0; }, [view]);
  const point = !branch ? review?.turningPoints.find((t) => t.ply === view) : undefined;
  const arrows: Arrow[] | undefined = point && playLine([point.better], fen).map((m) => ({ from: m.from, to: m.to, main: true }));
  const marks = useMemo(() => {
    const out = new Map<number, [string, string]>();
    for (const f of review?.found ?? []) out.set(f.ply, ["!", "Found it yourself"]);
    for (const t of review?.turningPoints ?? []) out.set(t.ply, ["?", "Turning point"]);
    return out;
  }, [review]);
  const counts: Record<Part, number | null> = { "Turning points": review?.turningPoints.length ?? 0, Traps: review?.traps.length ?? 0, "Walked past": review?.walkedPast.length ?? 0, "Found it yourself": review?.found.length ?? 0, "Your clock": null, "Bag and training": (review?.bag.corrections.length ?? 0) + (review?.puzzles.length ?? 0) };
  const learned = pointsBySkill(game.awards);
  const move = (ply: number) => <button className="train-link" onClick={() => go(ply)}>{moveText(ply, game.moves[ply] ?? "")}</button>;
  const nothing = (text: string) => <p className="train-small">{text}</p>;

  const body = (): ReactNode => {
    if (!review) return null;
    switch (part) {
      case "Turning points": return review.turningPoints.length ? review.turningPoints.map((t) => (
        <div className="train-item" key={t.ply}>
          {move(t.ply)} <span>Your expected result fell from <b>{Math.round(t.before)}%</b> to <b className="down">{Math.round(t.after)}%</b>. {t.why}.</span>
          <div className="wrap"><button className="pill" onClick={() => show(t.ply, t.line.length ? t.line : [t.better], `Better: ${t.better}`)}>Play {t.better}</button><button className="pill" onClick={() => show(t.ply, t.punished.length ? t.punished : [t.played], `After ${t.played}`)}>What went wrong</button></div>
        </div>)) : nothing("No single move turned this game.");
      case "Traps": return review.traps.length ? review.traps.slice(0, 12).map((t, i) => (
        <div className="train-item" key={i}><span><b>{moveText(t.ply, t.san)}</b> {t.fellForIt ? <b className="down">You fell for it.</b> : "It was still on your list, and you did not play it."}</span><div className="wrap"><button className="pill" onClick={() => show(t.ply, t.line.length ? t.line : [t.san], `The trap: ${t.san}`)}>Play it out</button></div></div>)) : nothing("No tempting blunders were left on your list.");
      case "Walked past": return review.walkedPast.length ? review.walkedPast.map((m, i) => (
        <div className="train-item" key={i}>{move(m.ply)} <span>{missedText(m)}</span><div className="wrap"><button className="pill" onClick={() => show(m.ply, [m.best], `Better: ${m.best}`)}>Show {m.best}</button></div></div>)) : nothing("You did not walk past anything.");
      case "Found it yourself": return review.found.length ? review.found.map((f) => <div className="train-item" key={f.ply}>{move(f.ply)} <span>{f.text}.</span></div>) : nothing("Nothing stood out this time.");
      case "Your clock": {
        const { moves: spent, totalMs, wastedMs } = review.clock, most = Math.max(1, ...spent.map((c) => c.thinkMs));
        return <><p>You thought for <b>{span(totalMs)}</b>{wastedMs ? <>, and <b>{span(wastedMs)}</b> of it came after the last useful thing had appeared</> : null}.</p>
          <div className="train-clock">{spent.map((c) => <button key={c.ply} className={c.verdict} onClick={() => go(c.ply + 1)}><span>{moveText(c.ply, c.san)}</span><i aria-hidden="true"><b style={{ width: `${(100 * c.thinkMs) / most}%` }} /></i><span>{span(c.thinkMs)}</span><small>{VERDICT[c.verdict]}</small></button>)}</div></>;
      }
      case "Bag and training": return <>
        {review.bag.openings.length > 0 && <p>In your bag from this game: <b>{review.bag.openings.join(", ")}</b>.</p>}
        {review.bag.corrections.map((c, i) => { const ply = positionPly(all, c.fen); return <div className="train-item" key={i}><span>Next time play <b>{c.correct}</b>, not {c.played}. Its arrow will be waiting.</span>{ply >= 0 && <div className="wrap"><button className="pill" onClick={() => show(ply, [c.correct], `Correction: ${c.correct}`)}>Show it</button></div>}</div>; })}
        <p>{review.puzzles.length ? `${plural(review.puzzles.length, "position")} from this game went into your training.` : "No new training positions from this game."}</p>
        {learned.length > 0 && <p>This game taught you: {learned.map((l) => `${l.points} ${l.skill}`).join(", ")}.</p>}
      </>;
    }
  };
  const result = game.score === 1 ? "You won" : game.score ? "Draw" : "You lost";
  return (
    <div className="menu-panel setup menu-fade train">
      <div className="setup-head"><button className="menu-back" onClick={back}>← Back</button><h2 className="menu-heading">Game review</h2><button className="btn btn-gold" onClick={back}>Done</button></div>
      <div className="train-facts"><span><b>{result}</b> by {game.how} against {game.opponentTitle} {game.opponentName} ({game.opponentElo})</span><span>{game.label} · {controlLabel(timeControl(game.tc))} · you had {sideName(me)}</span></div>
      <div className="train-cols">
        <div className="train-stack">
          <PlayBoard look={look} dots={options.dots} moves={moves} flipped={flipped} onMove={over || thinking ? undefined : play} arrows={arrows} />
          <EvalBar cp={over ? (over.result === 0.5 ? 0 : over.result ? 9990 : -9990) : evals[fen]} note={over ? undefined : waiting && !branch ? "Scores come with the review" : undefined} />
          <div className="steps">
            <button aria-label="First move" disabled={!branch && !view} onClick={() => go(0)}>⏮</button><button aria-label="Back a move" disabled={branch ? !branch.at : !view} onClick={() => step(-1)}>◀</button>
            <button aria-label="Forward a move" disabled={branch ? branch.at >= branch.moves.length : view >= all.length} onClick={() => step(1)}>▶</button><button aria-label="Last move" disabled={!branch && view >= all.length} onClick={() => go(all.length)}>⏭</button>
          </div>
          <button className="pill train-flip" onClick={() => setFlipped(!flipped)}>Flip board</button>
        </div>
        <div className="train-side">
          {branch ? <div className="note"><b>{branch.title}</b><Line ply={branch.from} sans={branch.moves.map((m) => m.san)} at={branch.at} onAt={(at) => { reset(); setBranch({ ...branch, at }); }} />{thinking ? <p role="status">The engine is thinking…</p> : branch.kind === "play" && <p className="train-small">Play on, or take a move back with ◀ and try another.</p>}<button className="btn btn-dark" onClick={() => go(branch.from)}>Back to the game</button></div>
            : <p className="train-small">Play any move on the board to try it against the engine.</p>}
          <div className="opening"><small>Opening</small><span>{opening || "Irregular opening"}</span></div>
          <div className="moves train-moves" ref={list}>
            {Array.from({ length: Math.ceil(all.length / 2) }, (_, i) => <div className="move-row" key={i}><span>{i + 1}.</span>{[i * 2, i * 2 + 1].map((k) => { const mark = marks.get(k); return all[k] ? <button key={k} className={!branch && view === k + 1 ? "on" : ""} title={mark?.[1]} onClick={() => go(k + 1)}>{all[k]!.san}{mark && <b className={mark[0] === "!" ? "up" : "down"}>{mark[0]}</b>}</button> : <i key={k} />; })}</div>)}
          </div>
          {review ? <>
            <div className="wrap" role="group" aria-label="Parts of the review">{PARTS.map((p) => <button key={p} className={`chip-btn${part === p ? " on" : ""}`} aria-pressed={part === p} onClick={() => setPart(p)}>{p}{counts[p] ? ` ${counts[p]}` : ""}</button>)}</div>
            {waiting && <p className="train-small" role="status">Still looking through your game: more may turn up.</p>}
            <section className="train-part" aria-label={part}>{body()}</section>
          </> : <div className="note" role="status">{waiting ? "Looking through your game… You can step through it in the meantime." : `There is no review of this game${game.event === "placement" ? ", since placement games only set your rating" : ""}. You can still step through it and try other moves.`}</div>}
        </div>
      </div>
    </div>
  );
}
/** Where a position came up in the game: the half-moves before it, or -1. */
export function positionPly(all: readonly Move[], fen: string): number {
  const key = positionKey(fen);
  return key === positionKey(START) ? 0 : all.findIndex((m) => positionKey(m.after) === key) + 1 || -1;
}
