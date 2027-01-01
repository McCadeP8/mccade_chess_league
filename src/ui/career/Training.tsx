/** A training day: choose what to work on, do it, and see what it brought you. The day is only used once the work is done. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Move } from "chess.js";
import { goalReached, nextEndgames, type Endgame } from "../../career/endgames";
import { guessTurns, scoreGuess, type FamousFile, type FamousGame, type GuessScore } from "../../career/famous";
import { adviseDay, levelUp, slower } from "../../career/coaching";
import { isSolution, pickDue } from "../../career/puzzles";
import { ACTIVITIES, COACH_COST, DRILL_A_DAY, DRILL_SECONDS, effortOf, trainingDay, type Activity } from "../../career/skills";
import { SKILLS, type Puzzle, type Skill } from "../../career/types";
import { repertoireOf } from "../../bots/repertoire";
import { learnLine } from "../../insight/bag";
import { Plate } from "../Plate";
import { startReview } from "./CareerGame";
import { useCareer } from "./context";
import { Line, PlayBoard, useAsk, useKeys, type Arrow } from "./train-board";
import { agreesToDraw, bestMove, eventGames, GUESSES, inPieces, keyMoments, lessonOf, LineFinder, lossText, moveText, nameIndex, pickFamous, playLine, plural, plyOfFen, pointsBySkill, rateMoves, sideName, START, studyChoices, verdict, type Moment, type Side, type StudyChoice } from "./train-lib";

type Report = Parameters<ReturnType<typeof useCareer>["career"]["train"]>[1];
export interface Day { readonly activity: Activity; readonly points: { readonly skill: string; readonly points: number }[]; readonly levels: { readonly skill: Skill; readonly from: number; readonly to: number }[]; readonly energy: number; /** What is left. */ readonly left: number; readonly cost: number; readonly note: string }
/** Uses the day. `stay` keeps the activity on screen. False if it could not be done. */
type Spend = (r: Report, note: string, stay?: boolean) => boolean;

const TEXT: Record<Activity, { title: string; what: string; raises: string }> = {
  puzzles: { title: "Your missed positions", what: "Up to 10 positions you got wrong in your own games.", raises: "3 points a puzzle in the skill it tests" },
  drill: { title: "Clock drill", what: `Positions you have missed before, with ${DRILL_SECONDS} seconds for each.`, raises: "Up to 7.5 Time management and 7.5 Composure" },
  opening: { title: "Opening study", what: "Learn the next four half-moves of a line, then play them from memory.", raises: "10 Openings, and the line goes in your bag" },
  endgame: { title: "Endgame practice", what: "Play a famous kind of endgame out against the engine.", raises: "15 Endgame" },
  famous: { title: "Famous game", what: "Guess the winner's moves in a real game between top players.", raises: "7.5 Positional and 7.5 Calculation" },
  review: { title: "Review with your opponent", what: "Go back over the moments that decided your last event.", raises: "7.5 Positional and 7.5 Calculation" },
  fitness: { title: "Exercise", what: "A run and an early night. Games take less out of you.", raises: "15 Stamina" },
  scout: { title: "Scout your next opponent", what: "See the openings they usually head for, and prepare for them.", raises: "Lines for your bag" },
  rest: { title: "Rest", what: "A day off. When you are tired, you see things more slowly.", raises: "Energy" },
};

export function Training() {
  const ui = useCareer(), { career, act, back } = ui, d = career.data;
  const [doing, setDoing] = useState<Activity | null>(null);
  const [coach, setCoach] = useState(false);
  const [day, setDay] = useState<Day | null>(null);
  const [error, setError] = useState("");
  /** So a double click never uses two days. */
  const used = useRef(false);
  const helped = coach && d.money >= COACH_COST;
  const review = useMemo(() => (d.canReview ? keyMoments(eventGames(career)) : { moments: [], waiting: 0 }), [career, d.canReview, d.games]), tip = adviseDay(career);
  // Reviews that were cut short go on, since training is made from them.
  useEffect(() => { for (const g of eventGames(career)) if (g.insight) startReview(ui, g.id); }, [career]);
  const due = pickDue(d.puzzles, career.today).length, soon = d.puzzles.length ? Math.min(...d.puzzles.map((p) => p.due)) - career.today : null;
  const turn = career.turn(), rival = turn?.kind === "game" && d.phase === "event" ? career.person(turn.opponent) : undefined, scouted = !!rival && d.scouted.includes(rival.id);

  const spend = (activity: Activity): Spend => (r, note, stay) => {
    if (used.current) return false;
    const before = d.skills.levels, energy = d.energy, money = d.money;
    try {
      used.current = true;
      const awards = act((c) => c.train(activity, { ...r, coach: helped && !["rest", "scout"].includes(activity) })), after = career.data.skills.levels;
      setDay({ activity, points: pointsBySkill(awards), levels: SKILLS.flatMap((s) => (after[s] > before[s] ? [{ skill: s, from: before[s], to: after[s] }] : [])), energy: Math.round(career.data.energy - energy), left: Math.round(career.data.energy), cost: money - career.data.money, note });
      if (!stay) setDoing(null);
      return true;
    } catch (e) { used.current = false; setError(e instanceof Error ? e.message : String(e)); return false; }
  };
  const open = (a: Activity) => { used.current = false; setDay(null); setError(""); setDoing(a); };
  const leave = () => { setDoing(null); setError(""); };
  /** Why it makes no sense today, beyond the rules of the career. */
  const reason = (a: Activity): string | null => career.blocked(a) ?? (a === "puzzles" && !due ? (soon === null ? "No puzzles yet. They come from mistakes in your games" : `None due. The next is back in ${plural(soon, "day")}`)
    : a === "review" && !review.moments.length ? (review.waiting ? "Your games are still being looked through" : "Nothing in those games to go over") : null);

  if (day && !doing) return <Frame title="Day done" onBack={back}><DayDone day={day} days={career.days} onMore={() => setDay(null)} onDone={back} /></Frame>;
  if (doing) {
    const go = spend(doing), over = !!day;
    return (
      <Frame title={TEXT[doing].title} onBack={leave} back={over ? "← Training" : "← Leave"} note={over ? undefined : `${helped && doing !== "rest" && doing !== "scout" ? "Coach here today: double points. " : ""}The day is only used when you finish.`}>
        {error && <div className="note bad" role="alert">{error}</div>}
        {doing === "puzzles" && <Puzzles spend={go} />}
        {doing === "drill" && <Drill spend={go} />}
        {doing === "opening" && <Study spend={go} />}
        {doing === "endgame" && <Endgames spend={go} />}
        {doing === "famous" && <Famous spend={go} />}
        {doing === "review" && <Together moments={review.moments} spend={go} />}
        {doing === "scout" && <Scout spend={go} seen={scouted} onDone={leave} />}
      </Frame>
    );
  }
  return (
    <Frame title="Training" onBack={back}>
      <div className="train-facts">
        <span><b>{career.days}</b> {career.days === 1 ? "day" : "days"} left</span><span>Energy <b>{Math.round(d.energy)}</b> of 100{slower(d.energy) >= 5 && <small> · you see things {slower(d.energy)}% slower</small>}</span><span>Money <b>${d.money.toLocaleString("en-US")}</b></span>
      </div>
      <label className="opt train-coach"><input type="checkbox" checked={helped} disabled={d.money < COACH_COST} onChange={(e) => setCoach(e.target.checked)} /><span><b>Hire a coach for the day: ${COACH_COST}</b><small>{d.money < COACH_COST ? "You cannot afford one yet" : "Doubles the points, except for scouting and resting"}</small></span></label>
      {error && <div className="note bad" role="alert">{error}</div>}
      {tip && <div className="note train-tip"><b>Your coach suggests: {TEXT[tip.activity].title}</b><span>{tip.why}.</span></div>}
      <div className="train-cards">
        {ACTIVITIES.map((a) => {
          const free = a === "scout" && scouted, why = free ? null : reason(a), rest = trainingDay("rest", { age: career.age }).energy, quick = a === "rest" ? "A quiet day. You feel fresher." : a === "fitness" ? "A good day outside. Your legs are tired, but the next long game will feel shorter." : null;
          return (
            <button key={a} className={`train-card${tip?.activity === a ? " best" : ""}`} disabled={!!why} onClick={() => { if (!quick) open(a); else { used.current = false; spend(a)({}, quick); } }}>
              <b>{TEXT[a].title}</b><span>{TEXT[a].what}</span>
              <small>{a === "rest" ? `Up to ${rest} energy` : a === "puzzles" && due ? `${due} due · ${TEXT[a].raises}` : TEXT[a].raises}{helped && a !== "rest" && a !== "scout" ? " · doubled" : ""}{effortOf(a) ? ` · costs ${effortOf(a)} energy` : ""}</small>
              {why ? <em>{why}</em> : free ? <em>Already scouted: look again for free</em> : null}
            </button>
          );
        })}
      </div>
    </Frame>
  );
}

function Frame({ title, onBack, back = "← Back", note, children }: { title: string; onBack: () => void; back?: string; note?: string; children: ReactNode }) {
  return (
    <div className="menu-panel setup menu-fade train">
      <div className="setup-head"><button className="menu-back" onClick={onBack}>{back}</button><h2 className="menu-heading">{title}</h2><span className="menu-back ghost" aria-hidden="true">{back}</span></div>
      {note && <p className="train-small">{note}</p>}
      {children}
    </div>
  );
}

export function DayDone({ day, days, onMore, onDone }: { day: Day; days: number; onMore: () => void; onDone: () => void }) {
  return (
    <div className="train-done" role="status">
      <p>{day.note}</p>
      {day.points.length > 0 && <ul>{day.points.map((p) => <li key={p.skill}><b className="up">+{p.points}</b> {p.skill}</li>)}</ul>}
      {!day.points.length && day.activity !== "rest" && day.activity !== "scout" && <p className="train-small">No points this time, but the positions will be back.</p>}
      {day.levels.map((l) => { const now = levelUp(l.skill, l.from, l.to); return <div className="note" key={l.skill}><b>{l.skill} went up: {l.from} → {l.to}</b>{now && <><br />{now}</>}</div>; })}
      {day.energy !== 0 && <p className="train-small"><b className={day.energy > 0 ? "up" : ""}>{day.energy > 0 ? "+" : "−"}{Math.abs(day.energy)}</b> energy, {day.left} of 100 left</p>}
      {day.cost > 0 && <p className="train-small">The coach cost ${day.cost}.</p>}
      <div className="wrap">{days > 0 && <button className="btn btn-call" onClick={onMore}>Train again ({plural(days, "day")} left)</button>}<button className="btn btn-gold" autoFocus onClick={onDone}>Done</button></div>
    </div>
  );
}
/** The board on one side, the words on the other. */
const Split = ({ board, children }: { board: ReactNode; children: ReactNode }) => <div className="train-cols"><div>{board}</div><div className="train-side">{children}</div></div>;
const arrowOf = (m: Move | undefined): Arrow[] => (m ? [{ from: m.from, to: m.to, main: true }] : []);

// ---- Your missed positions ----
export function Puzzles({ spend }: { spend: Spend }) {
  const { career, look, options } = useCareer();
  const [list] = useState(() => pickDue(career.data.puzzles, career.today));
  const [i, setI] = useState(0);
  const [tried, setTried] = useState<Puzzle[]>([]), [solved, setSolved] = useState<Puzzle[]>([]);
  /** null: still to be answered. "": asked to see it. */
  const [answer, setAnswer] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  const p = list[i], right = !!p && !!answer && isSolution(p, answer);
  const line = useMemo(() => (p ? playLine(answer && isSolution(p, answer) && answer !== p.best ? [answer] : p.line.length ? p.line : [p.best], p.fen) : []), [p, answer]);
  useKeys({ ArrowLeft: () => answer !== null && setAt(Math.max(0, at - 1)), ArrowRight: () => answer !== null && setAt(Math.min(line.length, at + 1)) });
  if (!p) return <p>Nothing is due today. Positions you miss in your games turn up here.</p>;
  const reply = (san: string) => { setAnswer(san); setAt(1); setTried([...tried, p]); if (san && isSolution(p, san)) setSolved([...solved, p]); };
  const finish = () => spend({ tried, solved }, `You solved ${solved.length} of ${tried.length}. Solved ones come back later and later; the others are back tomorrow.`);
  const last = i === list.length - 1, color = p.fen.split(" ")[1] as Side;
  return (
    <Split board={<PlayBoard look={look} dots={options.dots} start={p.fen} moves={answer === null ? [] : line.slice(0, at)} flipped={color === "b"} onMove={answer === null ? (m) => reply(m.san) : undefined} arrows={answer !== null && at === 0 ? arrowOf(line[0]) : undefined} />}>
      <p className="train-small">Position {i + 1} of {list.length} · {solved.length} solved</p>
      <h3>{sideName(color)} to move</h3>
      <p>From {p.from}. You played <b>{p.played}</b>, and {lossText(p.loss)}. Find a better move.</p>
      {answer === null ? <button className="btn btn-dark" onClick={() => reply("")}>Show me the move</button> : <>
        <div className={`note${right ? " good" : " bad"}`} role="status">
          <b>{right ? "Right!" : answer ? `Not ${answer}.` : "Here it is."}</b> {right && answer !== p.best ? `${p.best} is just as good.` : right ? "" : `The move was ${p.best}${p.also.length ? `, and ${p.also.join(" or ")} was as good` : ""}.`}
          {!right && answer === p.played && " That is the same move as in the game."}
        </div>
        <p className="train-small">{right ? "How it goes on:" : "Why: this is how the engine carries on."}</p>
        <Line ply={plyOfFen(p.fen)} sans={line.map((m) => m.san)} at={at} onAt={setAt} />
        <div className="wrap">
          {!last && <button className="btn btn-gold" autoFocus onClick={() => { setI(i + 1); setAnswer(null); setAt(0); }}>Next position</button>}
          <button className={`btn ${last ? "btn-gold" : "btn-dark"}`} onClick={finish}>{last ? "Finish the day" : "Stop here and finish the day"}</button>
        </div>
      </>}
    </Split>
  );
}

// ---- Clock drill ----
/** Positions you once missed, against the clock. It does not change when they come back as puzzles. */
export function Drill({ spend }: { spend: Spend }) {
  const { career, look, options } = useCareer();
  // A different handful each day.
  const [list] = useState(() => { const all = career.data.puzzles, from = (career.today * 7) % Math.max(1, all.length); return [...all.slice(from), ...all.slice(0, from)].slice(0, DRILL_A_DAY); });
  const [on, setOn] = useState(false), [i, setI] = useState(0), [solved, setSolved] = useState<Puzzle[]>([]), [answer, setAnswer] = useState<string | null>(null), [left, setLeft] = useState(DRILL_SECONDS * 1000);
  const p = list[i], right = !!p && !!answer && isSolution(p, answer), last = i === list.length - 1, running = on && !!p && answer === null;
  useEffect(() => {
    if (!running) return;
    const until = performance.now() + DRILL_SECONDS * 1000;
    const t = setInterval(() => { const ms = Math.max(0, until - performance.now()); setLeft(ms); if (!ms) setAnswer(""); }, 100);
    return () => clearInterval(t);
  }, [running, i]);
  const played = useMemo(() => (p && answer ? playLine([answer], p.fen) : []), [p, answer]), best = useMemo(() => (p ? playLine([p.best], p.fen)[0] : undefined), [p]);
  if (!p) return <p>There are no positions for a drill yet. They come from your own games.</p>;
  if (!on) return (
    <div className="train-stack">
      <p>{plural(list.length, "position")} from your own games, {DRILL_SECONDS} seconds each. Find a good move before the time runs out. It is about a calm head when the clock is low, so trust yourself and play.</p>
      <p className="train-small">Each one you get is worth 0.75 Time management and 0.75 Composure.</p>
      <div className="wrap"><button className="btn btn-gold" autoFocus onClick={() => setOn(true)}>Start the clock</button></div>
    </div>
  );
  const color = p.fen.split(" ")[1] as Side, next = () => { setI(i + 1); setAnswer(null); setLeft(DRILL_SECONDS * 1000); };
  const clock = <div className={`drill-clock${left < 6000 ? " low" : ""}`} role="timer" aria-label={`${Math.ceil(left / 1000)} seconds left`}><i style={{ width: `${left / (DRILL_SECONDS * 10)}%` }} /><b>{(left / 1000).toFixed(left < 10_000 ? 1 : 0)}</b></div>;
  return (
    <Split board={<div className="train-stack">{clock}<PlayBoard key={i} look={look} dots={options.dots} start={p.fen} moves={played} flipped={color === "b"} onMove={running ? (m) => { setAnswer(m.san); if (isSolution(p, m.san)) setSolved([...solved, p]); } : undefined} arrows={answer !== null && !right ? arrowOf(best) : undefined} /></div>}>
      <p className="train-small">Position {i + 1} of {list.length} · {solved.length} solved</p>
      <h3>{sideName(color)} to move</h3>
      {answer !== null && <>
        <div className={`note${right ? " good" : " bad"}`} role="status"><b>{right ? "Right!" : answer ? `Not ${answer}.` : "Out of time."}</b>{right ? "" : ` The move was ${p.best}.`}</div>
        <button className="btn btn-gold" autoFocus onClick={last ? () => spend({ tried: [], solved }, `${solved.length} of ${list.length} in time.`) : next}>{last ? "Finish the day" : "Next position"}</button>
      </>}
    </Split>
  );
}

// ---- Opening study ----
/** Search every named opening. The index is built while you are here. */
export function OpeningSearch({ onPick }: { onPick: (sans: readonly string[], name: string) => void }) {
  const [text, setText] = useState(""), [, setFound] = useState(0);
  const names = nameIndex(), wanted = !!text.trim();
  useEffect(() => { if (!wanted || nameIndex().done) return; const ix = nameIndex(); return inPieces(() => ix.step(), () => setFound(ix.found.length)); }, [wanted]);
  const hits = names.search(text);
  return (
    <div className="field">
      <label className="field"><span>Find an opening by name</span><input type="search" value={text} placeholder="Najdorf, Caro-Kann, London…" onChange={(e) => setText(e.target.value)} /></label>
      {wanted && <div className="train-hits">
        {hits.map((h) => <button key={h.name} onClick={() => onPick(h.sans, h.name)}><b>{h.name}</b><small>{h.sans.map((s, i) => (i % 2 ? s : moveText(i, s))).join(" ")}</small></button>)}
        {(!hits.length || !names.done) && <p className="train-small" role="status">{names.done ? "No opening with that name in the book." : `Looking through the book: ${names.found.length.toLocaleString("en-US")} names so far…`}</p>}
      </div>}
    </div>
  );
}
export function Study({ spend }: { spend: Spend }) {
  const { career } = useCareer();
  const [color, setColor] = useState<Side>("w");
  const [pick, setPick] = useState<StudyChoice | null>(null);
  const choices = useMemo(() => studyChoices(career), [career]);
  if (pick) return <Lesson key={pick.color + pick.name} choice={pick} spend={spend} onOther={() => setPick(null)} />;
  return (
    <div className="train-stack">
      <div className="field"><span>Lines you play or have met</span>
        {choices.length ? <div className="train-hits">{choices.map((c) => <button key={c.color + c.name} onClick={() => setPick(c)}><b>{c.name}</b><small>As {sideName(c.color)} · {c.from}</small></button>)}</div> : <p className="train-small">Nothing yet. Search for an opening you would like to play.</p>}
      </div>
      <div className="field"><span>Play it as</span><div className="menu-toggle">{(["w", "b"] as const).map((c) => <button key={c} className={color === c ? "on" : ""} aria-pressed={color === c} onClick={() => setColor(c)}>{sideName(c)}</button>)}</div></div>
      <OpeningSearch onPick={(sans, name) => setPick({ sans, name, color, from: "The book" })} />
    </div>
  );
}
export function Lesson({ choice, spend, onOther }: { choice: StudyChoice; spend: Spend; onOther: () => void }) {
  const { career, look, options } = useCareer();
  const [lesson] = useState(() => lessonOf(career, choice.sans, choice.color));
  const line = useMemo(() => playLine(lesson?.sans ?? []), [lesson]);
  const [at, setAt] = useState(lesson?.from ?? 0), [recall, setRecall] = useState(false), [slips, setSlips] = useState(0), [hint, setHint] = useState("");
  const next = line[at], over = at >= line.length, mine = next?.color === choice.color;
  // From memory: the other side answers by itself.
  useEffect(() => { if (!recall || over || mine) return; const t = setTimeout(() => setAt(at + 1), 500); return () => clearTimeout(t); }, [recall, over, mine, at]);
  useKeys({ ArrowRight: () => !recall && !over && setAt(at + 1), ArrowLeft: () => !recall && at > lesson!.from && setAt(at - 1) });
  if (!lesson) return <><p>The book has nothing to teach you in this line.</p><button className="btn btn-dark" onClick={onOther}>Choose another</button></>;
  const guess = (m: Move) => { if (m.san === next!.san) { setHint(""); setAt(at + 1); } else { setHint(m.san); setSlips(slips + 1); } };
  const today = lesson.sans.slice(lesson.from);
  return (
    <Split board={<PlayBoard look={look} dots={options.dots} moves={line.slice(0, at)} flipped={choice.color === "b"} arrows={!recall || hint ? arrowOf(next) : undefined} onMove={recall && mine ? guess : undefined} />}>
      <h3>{choice.name}</h3>
      <p className="train-small">You play {sideName(choice.color)}.{lesson.fresh ? "" : " You already know this line as deep as your rating goes, so this is practice."}</p>
      {!recall ? <>
        <p>{lesson.fresh ? "New today" : "Go over"}: <b>{today.map((s, i) => (i && (lesson.from + i) % 2 ? s : moveText(lesson.from + i, s))).join(" ")}</b></p>
        <Line ply={lesson.from} sans={today} at={at - lesson.from} onAt={(n) => setAt(lesson.from + n)} />
        <p className="train-small">{over ? "That is all of it. Now play it from memory." : `${next!.color === choice.color ? "You play" : "They answer"} ${next!.san}.`}</p>
        <div className="wrap">{over ? <button className="btn btn-gold" autoFocus onClick={() => { setAt(lesson.from); setRecall(true); }}>From memory</button> : <button className="btn btn-gold" onClick={() => setAt(at + 1)}>Next move</button>}<button className="btn btn-dark" onClick={onOther}>Another line</button></div>
      </> : over ? <>
        <div className="note good" role="status">{slips ? `Done, with ${plural(slips, "slip")}.` : "All from memory!"}</div>
        <button className="btn btn-gold" autoFocus onClick={() => spend({ line: { sans: lesson.sans, color: choice.color } }, lesson.fresh ? `${choice.name}: ${today.length} more half-moves are in your bag.` : `${choice.name} is fresh in your mind again.`)}>Finish the day</button>
      </> : <p role="status">{hint ? <>Not {hint}. The move is <b>{next!.san}</b>: play it to go on.</> : mine ? "Your move, from memory." : "They are answering…"}</p>}
    </Split>
  );
}

// ---- Endgame practice ----
export function Endgames({ spend }: { spend: Spend }) {
  const { career } = useCareer();
  const [list] = useState(() => nextEndgames(career.data.solvedEndgames));
  const [e, setE] = useState<Endgame | null>(null), [go, setGo] = useState(0);
  if (e) return <PlayOut key={go} endgame={e} spend={spend} onAgain={() => setGo(go + 1)} onOther={() => setE(null)} />;
  return <div className="train-cards">{list.map((x) => <button key={x.id} className="train-card" onClick={() => setE(x)}><b>{x.name}</b><span>{x.goal === "win" ? "Win it" : "Hold the draw"} as {sideName(x.side)}.</span><small>Level {x.level} of 5{career.data.solvedEndgames.includes(x.id) ? " · solved before" : ""}</small></button>)}</div>;
}
export function PlayOut({ endgame: e, spend, onAgain, onOther }: { endgame: Endgame; spend: Spend; onAgain: () => void; onOther: () => void }) {
  const { look, options } = useCareer(), { ask, stop } = useAsk();
  const [moves, setMoves] = useState<Move[]>([]), [end, setEnd] = useState<{ result: 0 | 0.5 | 1; how: string } | null>(null), [hint, setHint] = useState(false), [cp, setCp] = useState(Infinity), [stuck, setStuck] = useState(false), [refused, setRefused] = useState(false);
  const mine = moves.filter((m) => m.color === e.side).length, turn = moves.length % 2 === 0;
  const reply = (all: Move[]) => ask(async (engine, signal) => {
    setStuck(false);
    const a = await bestMove(engine, all.at(-1)!.after, signal, 900);
    if (signal.aborted) return;
    const m = a && playLine([a.san], all.at(-1)!.after)[0];
    if (!m) { setStuck(true); return; }
    const next = [...all, m];
    setCp(a.cp); setMoves(next); setEnd(verdict(e.fen, next, e.side));
  });
  const play = (m: Move) => { const next = [...moves, m], over = verdict(e.fen, next, e.side); setRefused(false); setMoves(next); if (over) setEnd(over); else reply(next); };
  const won = !!end && goalReached(e, end.result), counts = !!end && (end.how !== "resignation" || mine >= 10);
  const finish = () => spend(won ? { done: e.id } : {}, won ? `${e.name}: you reached the goal. It is marked as solved.` : `${e.name}: not this time. It will be here for another try.`);
  return (
    <Split board={<PlayBoard look={look} dots={options.dots} start={e.fen} moves={moves} flipped={e.side === "b"} onMove={!end && turn ? play : undefined} />}>
      <h3>{e.name}</h3>
      <p>You are {sideName(e.side)}. {e.goal === "win" ? "Win this position." : "Hold the draw."} The engine plays at full strength, and there is no clock.</p>
      {hint ? <div className="note">{e.hint}</div> : <button className="btn btn-dark" onClick={() => setHint(true)}>Give me a hint</button>}
      {end ? <>
        <div className={`note${won ? " good" : " bad"}`} role="status"><b>{won ? "You did it." : "Not this time."}</b> {end.result === 1 ? "You won" : end.result ? "Drawn" : "You lost"} by {end.how}, in {plural(mine, "move")}.</div>
        {!counts && <p className="train-small">You stopped early, so this does not count as a day's work yet.</p>}
        <div className="wrap">{counts && <button className="btn btn-gold" autoFocus onClick={finish}>Finish the day</button>}<button className="btn btn-call" onClick={onAgain}>Try again</button><button className="btn btn-dark" onClick={onOther}>Another endgame</button></div>
      </> : <>
        <p className="train-small" role="status">{stuck ? "The engine did not answer." : !turn ? "The engine is thinking…" : refused ? "The engine wants to play on." : `Your move. ${plural(mine, "move")} played.`}</p>
        <div className="wrap">
          {stuck && <button className="btn btn-gold" onClick={() => reply(moves)}>Ask again</button>}
          {e.goal === "draw" && turn && mine >= 10 && <button className="btn btn-call" onClick={() => { if (agreesToDraw(mine, cp)) setEnd({ result: 0.5, how: "agreement" }); else setRefused(true); }}>Offer a draw</button>}
          <button className="btn btn-dark" disabled={!moves.length} onClick={onAgain}>Start over</button>
          <button className="btn btn-fold" disabled={!moves.length} onClick={() => { stop(); setEnd({ result: 0, how: "resignation" }); }}>Resign</button>
        </div>
      </>}
    </Split>
  );
}

// ---- Famous games ----
let file: Promise<FamousFile> | null = null;
/** Loaded once a visit. */
function famousFile(): Promise<FamousFile> {
  return (file ??= fetch(`${import.meta.env.BASE_URL}famous.json`).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<FamousFile>; }).catch((e) => { file = null; throw e; }));
}
function Famous({ spend }: { spend: Spend }) {
  const { career } = useCareer();
  const [data, setData] = useState<FamousFile | null>(null), [failed, setFailed] = useState(false), [skip, setSkip] = useState(0), [on, setOn] = useState(false), [go, setGo] = useState(0);
  useEffect(() => { let here = true; setFailed(false); famousFile().then((f) => here && setData(f), () => here && setFailed(true)); return () => { here = false; }; }, [go]);
  if (failed) return <div className="wrap"><span>The games could not be loaded.</span><button className="btn btn-dark" onClick={() => setGo(go + 1)}>Try again</button></div>;
  if (!data) return <p role="status">Fetching the games…</p>;
  const game = pickFamous(data, career.data.playedFamous, career.today + skip);
  if (!game) return <p>There are no games to guess.</p>;
  return (
    <div className="train-stack">
      {on ? <Guess game={game} spend={spend} /> : <div className="train-stack">
        <GameHead game={game} />
        <p>You see the opening. From move 11 you guess what {game.side === "w" ? game.white : game.black} played, up to {GUESSES} times. A move just as good scores in full.</p>
        <div className="wrap"><button className="btn btn-gold" autoFocus onClick={() => setOn(true)}>Start</button><button className="btn btn-dark" onClick={() => setSkip(skip + 1)}>Another game</button></div>
      </div>}
      <p className="train-small">{data.attribution}, shared under <a href={data.licenseUrl} target="_blank" rel="noreferrer">{data.license}</a>. {data.changes} <a href={game.link} target="_blank" rel="noreferrer">This game on Lichess</a> · <a href={data.source} target="_blank" rel="noreferrer">Source</a></p>
    </div>
  );
}
const GameHead = ({ game: g }: { game: FamousGame }) => <div><h3>{g.white} ({g.whiteElo}) – {g.black} ({g.blackElo})</h3><p className="train-small">{g.event} · {g.date.slice(0, 4)} · {g.speed} · {g.result}</p></div>;
export function Guess({ game, spend }: { game: FamousGame; spend: Spend }) {
  const { look, options } = useCareer(), { ask } = useAsk();
  const all = useMemo(() => playLine(game.moves.split(" ")), [game]), turns = useMemo(() => guessTurns(game).slice(0, GUESSES), [game]);
  const [i, setI] = useState(0), [at, setAt] = useState(turns[0]?.ply ?? 0), [guess, setGuess] = useState<Move | null>(null), [score, setScore] = useState<GuessScore | null>(null), [scores, setScores] = useState<GuessScore[]>([]);
  const turn = turns[i], ready = !!turn && at === turn.ply, name = game.side === "w" ? game.white : game.black, over = !!score && i === turns.length - 1;
  useEffect(() => { if (!turn || at >= turn.ply) return; const t = setTimeout(() => setAt(at + 1), 650); return () => clearTimeout(t); }, [turn, at]);
  if (!turn) return <p>This game was over before there was anything to guess.</p>;
  const settle = (s: GuessScore) => { setScore(s); setScores((x) => [...x, s]); };
  const answer = (m: Move) => {
    setGuess(m);
    if (m.san === turn.san) { settle(scoreGuess(m.san, turn.san)); return; }
    ask(async (engine, signal) => {
      let rated: Awaited<ReturnType<typeof rateMoves>> = null;
      try { rated = await rateMoves(engine, turn.fen, signal); } catch { /* scored without the engine */ }
      if (!signal.aborted) settle(scoreGuess(m.san, turn.san, rated?.get(m.san)?.loss, rated?.get(turn.san)?.loss));
    });
  };
  const total = scores.reduce((s, x) => s + x.points, 0);
  const next = () => { setI(i + 1); setAt(at + 1); setGuess(null); setScore(null); };
  return (
    <Split board={<PlayBoard look={look} dots={options.dots} moves={score ? all.slice(0, at + 1) : guess ? [...all.slice(0, at), guess] : all.slice(0, at)} flipped={game.side === "b"} onMove={ready && !guess ? answer : undefined} />}>
      <GameHead game={game} />
      <p className="train-small">Guess {i + 1} of {turns.length} · {plural(total, "point")} of {3 * scores.length}</p>
      {score && guess ? <>
        <div className={`note${score.points === 3 ? " good" : score.points ? "" : " bad"}`} role="status"><b>{score.verdict === "exact" ? "Exactly!" : score.verdict === "just as good" ? "Just as good." : score.verdict === "close" ? "Close." : "Not that one."}</b> {score.verdict === "exact" ? `${name} played ${turn.san}.` : `You chose ${guess.san}; ${name} played ${turn.san}.`} {plural(score.points, "point")}.</div>
        {over ? <button className="btn btn-gold" autoFocus onClick={() => spend({ done: game.id }, `${game.white} – ${game.black}: ${total} of ${3 * turns.length} points.`)}>Finish the day</button> : <button className="btn btn-gold" autoFocus onClick={next}>Next move</button>}
      </> : <p role="status">{guess ? `Comparing ${guess.san} with the game…` : ready ? `${moveText(turn.ply, "")}What did ${name} play?` : "The game goes on…"}</p>}
    </Split>
  );
}

// ---- Review with your opponent ----
export function Together({ moments: given, spend }: { moments: readonly Moment[]; spend: Spend }) {
  const { look, options } = useCareer(), { ask, stop } = useAsk();
  const [moments] = useState(given), [i, setI] = useState(0), [first, setFirst] = useState(0);
  const [tries, setTries] = useState(0), [asked, setAsked] = useState<Move | null>(null), [note, setNote] = useState<{ good: boolean; text: string } | null>(null), [shown, setShown] = useState(false), [at, setAt] = useState(1);
  const m = moments[i], before = useMemo(() => playLine(m?.before ?? []), [m]), line = useMemo(() => (m ? playLine(m.line.length ? m.line : [m.answer], before.at(-1)?.after ?? START) : []), [m, before]);
  if (!m) return <p>There is nothing to go over.</p>;
  const them = m.opponent.split(" ")[0]!, last = i === moments.length - 1;
  const solve = (text: string) => { if (!tries) setFirst(first + 1); setAsked(null); setNote({ good: true, text }); setAt(1); setShown(true); };
  const wrong = (text: string) => { setTries(tries + 1); setAsked(null); setNote({ good: false, text }); };
  const guess = (g: Move) => {
    if (g.san === m.answer) { solve(m.good ? "Yes, that is what you found in the game." : `Yes, ${m.answer}. ${them} was worried about that one.`); return; }
    if (g.san === m.played) { wrong(`${g.san} is what you played. ${m.why}.`); return; }
    setAsked(g); setNote(null);
    ask(async (engine, signal) => {
      const rated = await rateMoves(engine, before.at(-1)?.after ?? START, signal);
      if (signal.aborted) return;
      const loss = rated?.get(g.san)?.loss;
      if (loss !== undefined && loss <= 30) solve(`${g.san} is good too. The engine's choice is ${m.answer}.`);
      else wrong(`${g.san} is not it.${rated?.get(g.san)?.line[1] ? ` ${them} would answer ${rated.get(g.san)!.line[1]}.` : ""}`);
    });
  };
  const next = () => { setI(i + 1); setTries(0); setNote(null); setShown(false); setAt(1); };
  return (
    <Split board={<PlayBoard look={look} dots={options.dots} moves={shown ? [...before, ...line.slice(0, at)] : asked ? [...before, asked] : before} flipped={m.color === "b"} onMove={!shown && !asked ? guess : undefined} />}>
      <p className="train-small">Moment {i + 1} of {moments.length} · you had {sideName(m.color)} against {m.opponent}</p>
      <h3>Move {Math.floor(m.ply / 2) + 1}</h3>
      <p>{m.good ? `You found something good here, and ${them} asks how. Find it again.` : `${them} stops the game here. You played ${m.played}. What was better?`}</p>
      {note && <div className={`note${note.good ? " good" : " bad"}`} role="status">{note.text}</div>}
      {asked && <p role="status">Looking at {asked.san} together…</p>}
      {shown ? <>
        {!m.good && <p>{m.why}.</p>}
        <Line ply={m.ply} sans={line.map((x) => x.san)} at={at} onAt={setAt} />
        {last ? <button className="btn btn-gold" autoFocus onClick={() => spend({}, `You and your opponents went over ${plural(moments.length, "moment")}. You got ${first} right at the first try.`)}>Finish the day</button> : <button className="btn btn-gold" autoFocus onClick={next}>Next moment</button>}
      </> : <button className="btn btn-dark" onClick={() => { stop(); setTries(tries + 1); setAsked(null); setNote({ good: false, text: `The move was ${m.answer}.` }); setAt(1); setShown(true); }}>Show me</button>}
    </Split>
  );
}

// ---- Scouting ----
export function Scout({ spend, seen: already, onDone }: { spend: Spend; seen: boolean; onDone: () => void }) {
  const { career, act, look } = useCareer(), turn = career.turn();
  /** As it was when you came in: scouting today still lets you prepare. */
  const [seen] = useState(already);
  const [open, setOpen] = useState(seen), [pick, setPick] = useState<{ label: string; sans: readonly string[] } | null>(null), [at, setAt] = useState(0), [added, setAdded] = useState<Record<string, string>>({});
  const them = turn?.kind === "game" ? career.person(turn.opponent) : undefined, me: Side = turn?.kind === "game" ? turn.color : "w";
  const elo = turn?.kind === "game" && them ? them.ratings[turn.speed] : 0;
  /** What they do with the color they will have, and a line to show for each as it is found. */
  const groups = useMemo(() => {
    if (!open || !them) return [];
    const r = repertoireOf({ ...them, title: them.title === "NM" ? "" : them.title }, them.ratings.classical), group = (title: string, labels: readonly string[], start: string[]) => ({ title, labels, finder: new LineFinder(labels, start) });
    return me === "b" ? [group("With White", r.white, [])] : [group("Against 1. e4", r.e4, ["e4"]), group("Against 1. d4", r.d4, ["d4"])];
  }, [open, them, me]);
  const [searching, setSearching] = useState(true);
  useEffect(() => { if (groups.length) return inPieces(() => groups.every((g) => g.finder.step()), (done) => setSearching(!done)); }, [groups]);
  const line = useMemo(() => playLine(pick?.sans ?? []), [pick]);
  useKeys({ ArrowLeft: () => setAt(Math.max(0, at - 1)), ArrowRight: () => setAt(Math.min(line.length, at + 1)) });
  if (!them || turn?.kind !== "game") return <p>You have no opponent to scout yet.</p>;
  const plate = <Plate name={them.name} country={them.country} main={them.colors.main} accent={them.colors.accent} elo={elo} title={them.title === "NM" ? "" : them.title} line={them.style} />;
  if (!open) return <div className="train-stack">{plate}<p>You have {sideName(me)} against {them.name} in {turn.label}. Spend the day on their old games?</p><button className="btn btn-gold" autoFocus onClick={() => { if (spend({}, `You know what to expect from ${them.name}.`, true)) setOpen(true); }}>Scout them</button></div>;
  const show = (label: string, sans: readonly string[]) => { setPick({ label, sans }); setAt(sans.length); };
  const learn = () => {
    const n = act((c) => { const d = c.data, r = learnLine(d.bag, pick!.sans, me, { elo: c.me.ratings.classical, speed: "classical", openings: d.skills.levels.Openings }); d.bag = r.bag; return r.added; });
    setAdded({ ...added, [pick!.label]: n ? `${plural(n, "half-move")} added to your bag` : "Your bag already has this as deep as your rating goes" });
  };
  return (
    <Split board={<PlayBoard look={look} moves={line.slice(0, at)} flipped={me === "b"} />}>
      {plate}
      {groups.map((g) => <div className="field" key={g.title}><span>{g.title}</span><div className="wrap">{g.labels.map((l) => <button key={l} className={`chip-btn${pick?.label === l ? " on" : ""}`} aria-pressed={pick?.label === l} disabled={!g.finder.found.has(l)} onClick={() => show(l, g.finder.found.get(l)!)}>{l}</button>)}{!g.labels.length && <p className="train-small">Nothing in particular: they make it up as they go.</p>}</div></div>)}
      {pick ? <>
        <Line ply={0} sans={pick.sans} at={at} onAt={setAt} />
        {seen ? <p className="train-small">You have already prepared for this game. Opening study adds more.</p> : added[pick.label] ? <div className="note good" role="status">{added[pick.label]}.</div> : <button className="btn btn-call" onClick={learn}>Prepare this line as {sideName(me)}</button>}
      </> : <p className="train-small">{searching ? "Finding the moves…" : "Choose an opening to see it on the board."}</p>}
      <button className="btn btn-gold" onClick={onDone}>Done</button>
    </Split>
  );
}
