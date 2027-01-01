/** One of your games after it is over: every move graded and set against the best one, the moments that mattered, and a board to try things on. */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { Move } from "chess.js";
import type { StoredGame } from "../../career/career";
import { MOMENT, momentsOf, type GameMoment, type MomentKind } from "../../career/moments";
import { winPercent } from "../../career/review";
import { openingName, positionKey } from "../../chess/openings";
import { controlLabel, timeControl } from "../../game/timeControls";
import { GRADE, gradeGame, type Grade } from "../../insight/grade";
import { onParts, partOf, startReview, startScan } from "./CareerGame";
import type { Scan } from "../../insight/scan";
import type { Options } from "../store";
import type { Look } from "../themes";
import { useCareer } from "./context";
import { Graph, isBad, Mark, Scores, SideBar } from "./review-parts";
import { Line, PlayBoard, useAsk, useKeys, type Arrow } from "./train-board";
import { bestMove, evalText, missedText, moveText, playLine, plural, pointsBySkill, sideName, span, START, verdict, VERDICT, type Side } from "./train-lib";

const PARTS = ["Overview", "Key moments", "Your clock", "Takeaways"] as const;
type Part = (typeof PARTS)[number];
/** Moves away from the game: a line to look at, your own tries against the engine, or a better move to find. */
interface Branch { readonly from: number; readonly moves: readonly Move[]; readonly at: number; readonly kind: "line" | "play" | "find"; readonly title: string; readonly said?: string; readonly solved?: boolean }

export function ReviewScreen({ gameId }: { gameId: number }) {
  const ui = useCareer(), { career, back, look, options } = ui, game = career.data.games.find((g) => g.id === gameId);
  const growing = useSyncExternalStore(onParts, () => partOf(career.data.seed, gameId), () => undefined), waiting = !!game && unfinished(game), scanned = !!game?.scan;
  // Carries on with whatever was cut short, say by closing the browser. Does nothing if it is being made.
  useEffect(() => { if (!game) return; if (waiting) startReview(ui, gameId); else if (!scanned) startScan(ui, gameId); }, [waiting, scanned, gameId]);
  if (!game) return <div className="menu-panel narrow"><p>That game is no longer kept.</p><button className="btn btn-gold" onClick={back}>Done</button></div>;
  return <GameViewer key={gameId} game={game} growing={growing} waiting={waiting} look={look} options={options} back={back} />;
}
/** How you were thinking is kept until the review is complete. Placement games and very old ones never get one. */
export const unfinished = (g: StoredGame) => !!g.insight;

export interface ViewerProps { readonly game: StoredGame; /** The scan while it is being made. */ readonly growing?: Scan; /** The review is still on its way. */ readonly waiting: boolean; readonly look: Look; readonly options: Options; readonly back: () => void }
/** The review itself, for a game from anywhere: a career or a quick game. */
export function GameViewer({ game, growing, waiting, back, look, options }: ViewerProps) {
  const { ask, stop } = useAsk(), { review } = game, quick = game.event === "quick", parts = quick ? PARTS.filter((p) => p !== "Takeaways" && (p !== "Your clock" || !!game.times?.length)) : PARTS;
  const all = useMemo(() => playLine(game.moves), [game.moves]), me = game.color, other: Side = me === "w" ? "b" : "w", them = game.opponentName;
  const [view, setView] = useState(0), [branch, setBranch] = useState<Branch | null>(null), [flipped, setFlipped] = useState(me === "b"), [part, setPart] = useState<Part>("Overview");
  /** Evaluations of positions off the game's path, from White's side. */
  const [evals, setEvals] = useState<Record<string, number>>({}), [thinking, setThinking] = useState(false);
  const scan = game.scan ?? growing ?? [], graded = useMemo(() => gradeGame(all, scan), [all, scan]), scanned = !!game.scan;
  const moments = useMemo(() => (review ? momentsOf(review, game.moves, (ply) => graded[ply] && graded[ply].before - graded[ply].after) : []), [review, game.moves, graded]);
  const moves = useMemo(() => (branch ? [...all.slice(0, branch.from), ...branch.moves.slice(0, branch.at)] : all.slice(0, view)), [all, view, branch]);
  const last = moves.at(-1), fen = last?.after ?? START, over = useMemo(() => verdict(START, moves, me), [moves, me]);
  const opening = useMemo(() => openingName(game.moves), [game.moves]);

  const onPath = !branch || !branch.at, spot = onPath ? scan[branch ? branch.from : view] : undefined;
  const cp = over ? (over.result === 0.5 ? 0 : (over.result === 1) === (me === "w") ? 10_000 : -10_000) : spot ? (fen.split(" ")[1] === "w" ? spot.cp : -spot.cp) : evals[fen];
  const keep = (at: string, white: number) => setEvals((e) => ({ ...e, [at]: white }));
  useEffect(() => {
    if (cp !== undefined || thinking || onPath) return;
    const t = setTimeout(() => ask(async (engine, signal) => { const a = await bestMove(engine, fen, signal, 400); if (a) keep(fen, fen.split(" ")[1] === "w" ? a.cp : -a.cp); }), 250);
    return () => clearTimeout(t);
  }, [fen, cp, thinking, onPath, ask]);

  const reset = () => { if (thinking) { stop(); setThinking(false); } };
  const go = (n: number) => { reset(); setBranch(null); setView(Math.max(0, Math.min(all.length, n))); };
  const show = (from: number, sans: readonly string[], title: string) => {
    reset(); setView(from);
    const line = playLine(sans, all[from - 1]?.after ?? START);
    setBranch(line.length ? { from, moves: line, at: 1, kind: "line", title } : null);
  };
  const find = (ply: number) => { reset(); setView(ply); setBranch({ from: ply, moves: [], at: 0, kind: "find", title: `Find something better than ${game.moves[ply]}` }); };
  const step = (n: number) => { if (branch) { reset(); setBranch({ ...branch, at: Math.max(0, Math.min(branch.moves.length, branch.at + n)) }); } else go(view + n); };
  /** A guess at the better move, checked by the engine if it is not the one it had in mind. */
  const guess = (m: Move) => {
    const from = branch!.from, best = graded[from]?.best ?? moments.find((x) => x.ply === from)?.best, before = graded[from]?.before;
    const say = (said: string, solved: boolean) => setBranch({ ...branch!, moves: solved ? [m] : [], at: solved ? 1 : 0, said, solved });
    if (m.san === best) { say(`Yes, ${m.san} is the best move.`, true); return; }
    setThinking(true);
    ask(async (engine, signal) => {
      try {
        const ends = verdict(START, [...all.slice(0, from), m], me), a = ends ? null : await bestMove(engine, m.after, signal, 700);
        if (signal.aborted) return;
        const after = ends ? ends.result * 100 : a ? winPercent(-a.cp) : null, cost = after === null || before === undefined ? null : before - after;
        if (cost !== null && cost < 2) say(`${m.san} is just as good.`, true);
        else say(m.san === game.moves[from] ? `${m.san} is what you played. Look for something else.` : `${m.san} is not it${cost === null ? "" : `: it costs ${Math.round(cost)} points of your chances`}. Try again.`, false);
      } finally { if (!signal.aborted) setThinking(false); }
    });
  };
  /** Your move, from wherever you are; the engine plays the other side. */
  const play = (m: Move) => {
    if (branch?.kind === "find" && !branch.solved) { guess(m); return; }
    const from = branch?.from ?? view, mine = [...(branch?.moves.slice(0, branch.at) ?? []), m];
    const put = (x: readonly Move[]) => setBranch({ from, moves: x, at: x.length, kind: "play", title: "Your own tries" });
    put(mine);
    if (verdict(START, [...all.slice(0, from), ...mine], me)) { reset(); return; }
    setThinking(true);
    ask(async (engine, signal) => {
      try {
        const a = await bestMove(engine, m.after, signal, 900), reply = a && playLine([a.san], m.after)[0];
        if (signal.aborted) return;
        if (a && reply) { const white = m.color === "w" ? -a.cp : a.cp; keep(m.after, white); keep(reply.after, white); put([...mine, reply]); }
      } finally { if (!signal.aborted) setThinking(false); }
    });
  };
  useKeys({ ArrowLeft: () => step(-1), ArrowRight: () => step(1), ArrowUp: () => go(0), ArrowDown: () => go(all.length), f: () => setFlipped(!flipped), Escape: () => branch && go(branch.from) });

  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = list.current, on = el?.querySelector<HTMLElement>(".on"); if (el) el.scrollTop = on ? on.offsetTop - el.clientHeight / 2 : 0; }, [view]);
  const now = !branch && view ? graded[view - 1] : undefined, moment = !branch && view ? moments.findIndex((m) => m.ply === view - 1) : -1;
  const arrows: Arrow[] | undefined = now && isBad(now.grade) ? playLine([now.best], all[now.ply]!.before).map((m) => ({ from: m.from, to: m.to, main: true, tone: "best" as const })) : undefined;
  const nextOf = (grade: Grade, color: Side) => { const own = graded.filter((g) => g.grade === grade && g.color === color), n = own.find((g) => g.ply >= view) ?? own[0]; if (n) go(n.ply + 1); };

  const chance = (whose: string, before: number, after: number) => <div className="rv-chance"><span>{whose} chances <b>{Math.round(before)}%</b></span><div aria-hidden="true"><i style={{ width: `${before}%` }} /><i style={{ width: `${after}%` }} /></div><span>→ <b>{Math.round(after)}%</b></span></div>;
  /** Everything there is to say about a moment, for the list and beside the board. */
  const about = (m: GameMoment) => <>
    {m.why && <p>{m.why}.</p>}
    {m.kinds.includes("trap") && <p>{m.played} looked fine at first, but the answer costs you {worth(m.trap!.loss)}.</p>}
    {m.missed.map((x) => <p key={x.kind}>{missedText(x)}</p>)}
    {m.text && <p>{m.text}.</p>}
    {m.kinds.includes("dodged") && <p>{m.trap!.san} looks good and costs {worth(m.trap!.loss)}. You played {m.played} instead.</p>}
  </>;
  const tags = (m: GameMoment) => m.kinds.map((k) => <span key={k} className={`rv-tag${MOMENT[k].good ? " good" : ""}`} title={MOMENT[k].means}>{MOMENT[k].name}</span>);
  const tools = (m: GameMoment) => <div className="wrap">
    {m.best && <button className="pill" onClick={() => find(m.ply)}>Find the better move</button>}
    {m.best && <button className="pill" onClick={() => show(m.ply, m.line, `Better: ${m.best}`)}>Show {m.best}</button>}
    {m.punished.length > 0 && <button className="pill" onClick={() => show(m.ply, m.punished, m.good ? `The trap: ${m.trap!.san}` : `After ${m.played}`)}>{m.good ? "Play the trap out" : "Why it fails"}</button>}
  </div>;

  const coach = (): ReactNode => {
    if (branch) return <div className="rv-coach">
      <h3>{branch.title}</h3>
      {branch.kind === "find" ? <>
        <p role="status">{thinking ? "Checking your move…" : branch.said ?? `${sideName(me)} to move. Play your move on the board.`}</p>
        {!branch.solved && !thinking && <div className="wrap"><button className="pill" onClick={() => { const g = graded[branch.from], m = moments.find((x) => x.ply === branch.from); show(branch.from, g?.line.length ? g.line : m?.line ?? [], `Better: ${g?.best ?? m?.best}`); }}>Show me</button></div>}
      </> : <>
        <Line ply={branch.from} sans={branch.moves.map((m) => m.san)} at={branch.at} onAt={(at) => { reset(); setBranch({ ...branch, at }); }} />
        {thinking ? <p role="status">The engine is thinking…</p> : <p className="train-small">{cp === undefined ? "Working it out…" : `${evalText(me === "w" ? cp : -cp)}. `}{branch.kind === "play" && "Play on, or take a move back with ◀ and try another."}</p>}
      </>}
      <div className="wrap"><button className="btn btn-dark" onClick={() => go(branch.from + (branch.kind === "play" ? 0 : 1))}>Back to the game</button></div>
    </div>;
    if (!view) return <div className="rv-coach"><h3>{game.score === 1 ? "You won" : game.score ? "A draw" : "You lost"} by {game.how}</h3>
      <p>{scanned ? "Step through the game with ▶ or the arrow keys. Every move gets a grade, and the green arrow is the best move." : `Grading the moves: ${graded.length} of ${all.length} done.`}</p>
      <div className="wrap"><button className="btn btn-gold" onClick={() => go(1)}>Go through the game</button>{moments.length > 0 && <button className="btn btn-dark" onClick={() => { setPart("Key moments"); go(moments[0]!.ply + 1); }}>Only the {plural(moments.length, "key moment")}</button>}</div></div>;
    const san = moveText(view - 1, game.moves[view - 1]!), yours = all[view - 1]!.color === me;
    if (!now) return <div className="rv-coach"><h3>{san}</h3><p role="status">This move has not been graded yet.</p></div>;
    const m = moments[moment];
    return <div className={`rv-coach g-${now.grade}`}>
      <h3><Mark grade={now.grade} />{san} {GRADE[now.grade].is}</h3>
      <p>{yours ? "You" : them} played <b>{now.san}</b>. {now.san === now.best ? "The engine would play the same." : now.grade === "book" ? "" : <>The best move was <b>{now.best}</b>.</>}</p>
      {isBad(now.grade) && chance(yours ? "Your" : "Their", now.before, now.after)}
      {m ? <><div className="wrap">{tags(m)}</div>{about(m)}{tools(m)}</>
        : now.san !== now.best && now.grade !== "book" && <div className="wrap">
          {yours && isBad(now.grade) && <button className="pill" onClick={() => find(now.ply)}>Find the better move</button>}
          <button className="pill" onClick={() => show(now.ply, now.line, `Better: ${now.best}`)}>Show {now.best}</button>
          {isBad(now.grade) && <button className="pill" onClick={() => show(now.ply, now.next, `After ${now.san}`)}>Why it fails</button>}</div>}
      {m && <div className="wrap"><small className="train-small">Key moment {moment + 1} of {moments.length}</small>{moments[moment + 1] && <button className="pill" onClick={() => go(moments[moment + 1]!.ply + 1)}>Next moment ›</button>}</div>}
    </div>;
  };

  const learned = pointsBySkill(game.awards), kinds = (Object.keys(MOMENT) as MomentKind[]).filter((k) => moments.some((m) => m.kinds.includes(k)));
  const group = (title: string, of: readonly GameMoment[]) => of.length > 0 && <><h4>{title}</h4>{of.map((m) => (
    <article key={m.ply + m.kinds[0]!} className={`train-item rv-moment${m.good ? " good" : ""}${!branch && m.ply === view - 1 ? " on" : ""}`}>
      <header><button className="train-link" onClick={() => go(m.ply + 1)}>{moveText(m.ply, m.played)}</button>{tags(m)}</header>
      {about(m)}{m.before !== undefined && chance("Your", m.before, m.after!)}{tools(m)}
    </article>))}</>;
  const noReview = <p role="status">{waiting ? "Looking through your game… You can step through it in the meantime." : `There is no review of this game${game.event === "placement" ? ", since placement games only set your rating" : ""}. You can still see the grades and try other moves.`}</p>;
  const body = (): ReactNode => {
    if (part === "Overview") return <>{graded.length > 0 ? <Scores graded={graded} me={me} them={them} onGrade={nextOf} /> : <p role="status">Grading the moves…</p>}{!review && noReview}</>;
    if (!review) return noReview;
    switch (part) {
      case "Key moments": return moments.length ? <>
        <dl className="rv-legend">{kinds.map((k) => <div key={k}><dt className={`rv-tag${MOMENT[k].good ? " good" : ""}`}>{MOMENT[k].name}</dt><dd>{MOMENT[k].means}</dd></div>)}</dl>
        {group("What cost you", moments.filter((m) => !m.good))}{group("What you did well", moments.filter((m) => m.good))}
      </> : <p className="train-small">Nothing stood out: no single move turned this game, and no signals were missed.</p>;
      case "Your clock": {
        const { moves: spent, totalMs, wastedMs } = review.clock, most = Math.max(1, ...spent.map((c) => c.thinkMs));
        return <><p>You thought for <b>{span(totalMs)}</b>{wastedMs ? <>, and <b>{span(wastedMs)}</b> of it came after the last useful thing had appeared</> : null}.</p>
          <div className="train-clock">{spent.map((c) => <button key={c.ply} className={c.verdict} onClick={() => go(c.ply + 1)}><span>{moveText(c.ply, c.san)}</span><i aria-hidden="true"><b style={{ width: `${(100 * c.thinkMs) / most}%` }} /></i><span>{span(c.thinkMs)}</span><small>{VERDICT[c.verdict]}</small></button>)}</div></>;
      }
      case "Takeaways": return <>
        {review.bag.openings.length > 0 && <p>In your bag from this game: <b>{review.bag.openings.join(", ")}</b>.</p>}
        {review.bag.corrections.map((c, i) => { const ply = positionPly(all, c.fen); return <div className="train-item" key={i}><span>Next time play <b>{c.correct}</b>, not {c.played}. Its arrow will be waiting.</span>{ply >= 0 && <div className="wrap"><button className="pill" onClick={() => show(ply, [c.correct], `Correction: ${c.correct}`)}>Show it</button></div>}</div>; })}
        <p>{review.puzzles.length ? `${plural(review.puzzles.length, "position")} from this game went into your training.` : "No new training positions from this game."}</p>
        {learned.length > 0 && <p>This game taught you: {learned.map((l) => `${l.points} ${l.skill}`).join(", ")}.</p>}
      </>;
    }
  };
  const result = game.score === 1 ? "You won" : game.score ? "Draw" : "You lost";
  return (
    <div className="menu-panel setup menu-fade train review">
      <div className="setup-head"><button className="menu-back" onClick={back}>← Back</button><h2 className="menu-heading">Game review</h2><button className="btn btn-gold" onClick={back}>Done</button></div>
      <div className="train-facts"><span><b>{result}</b> by {game.how} against {game.opponentTitle} {them} ({game.opponentElo})</span><span>{game.label} · {controlLabel(timeControl(game.tc))} · you had {sideName(me)}</span><span>{opening || "Irregular opening"}</span></div>
      <div className="rv-cols">
        <div>
          <PlayBoard look={look} dots={options.dots} moves={moves} flipped={flipped} onMove={over || thinking ? undefined : play} arrows={arrows}
            badge={now && last ? { square: last.to, text: GRADE[now.grade].mark, className: `g-${now.grade}` } : null} bar={<SideBar cp={cp} flipped={flipped} />}>
            <Graph scan={scan} graded={graded} total={all.length} at={branch?.from ?? view} onAt={go} />
            <div className="rv-steps"><div className="steps">
              <button aria-label="First move" disabled={!branch && !view} onClick={() => go(0)}>⏮</button><button aria-label="Back a move" disabled={branch ? !branch.at : !view} onClick={() => step(-1)}>◀</button>
              <button aria-label="Forward a move" disabled={branch ? branch.at >= branch.moves.length : view >= all.length} onClick={() => step(1)}>▶</button><button aria-label="Last move" disabled={!branch && view >= all.length} onClick={() => go(all.length)}>⏭</button>
            </div><button className="pill" onClick={() => setFlipped(!flipped)}>Flip board</button></div>
          </PlayBoard>
        </div>
        <div>
          {coach()}
          <div className="moves rv-moves" ref={list}>
            {Array.from({ length: Math.ceil(all.length / 2) }, (_, i) => <div className="move-row" key={i}><span>{i + 1}.</span>{[i * 2, i * 2 + 1].map((k) => { const g = graded[k]; return all[k] ? <button key={k} className={(branch ? branch.from : view) === k + 1 ? "on" : ""} aria-label={`${moveText(k, all[k]!.san)}${g ? `, ${GRADE[g.grade].name}` : ""}`} onClick={() => go(k + 1)}>{g && <Mark grade={g.grade} />}{all[k]!.san}</button> : <i key={k} />; })}</div>)}
          </div>
          <div className="wrap" role="group" aria-label="Parts of the review">{parts.map((p) => <button key={p} className={`chip-btn${part === p ? " on" : ""}`} aria-pressed={part === p} onClick={() => setPart(p)}>{p}{p === "Key moments" && moments.length ? ` ${moments.length}` : ""}</button>)}</div>
          {review && waiting && <p className="train-small" role="status">Still looking through your game: more may turn up.</p>}
          <section className="train-part" aria-label={part}>{body()}</section>
        </div>
      </div>
    </div>
  );
}
/** What a loss in centipawns comes to, in words. */
const worth = (loss: number) => (loss >= 1200 ? "the game" : `about ${plural(Math.round(loss / 100), "pawn")}`);
/** Where a position came up in the game: the half-moves before it, or -1. */
export function positionPly(all: readonly Move[], fen: string): number {
  const key = positionKey(fen);
  return key === positionKey(START) ? 0 : all.findIndex((m) => positionKey(m.after) === key) + 1 || -1;
}
