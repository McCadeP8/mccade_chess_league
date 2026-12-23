/** The event you are in: what comes next, how everyone stands, and what you need. */
import { useState } from "react";
import type { UserTurn } from "../../tournament/types";
import { berger, preludeTable } from "../../tournament/event";
import { Card, minutes, OpponentCard, Page, plural, points, tcText, useDo, useUnfinished } from "./career-parts";
import { EventTables } from "./career-event";
import { useCareer } from "./context";
import { GameRows } from "./Games";

type Game = Extract<UserTurn, { kind: "game" }>;
/** Minutes and seconds as typed, in milliseconds, or null. */
export function readTime(text: string): number | null {
  const [, m, s] = /^\s*(\d{1,2})[:.](\d{1,2})\s*$/.exec(text) ?? [];
  return s === undefined || Number(s) > 59 ? null : (Number(m) * 60 + Number(s)) * 1000;
}
function Bid({ turn }: { turn: Extract<UserTurn, { kind: "bid" }> }) {
  const { career, go } = useCareer(), { run, busy, problem } = useDo(), [text, setText] = useState(""), ms = readTime(text), ok = ms !== null && ms >= 1000 && ms <= turn.maxMs;
  return (
    <form className="c-form" onSubmit={(e) => { e.preventDefault(); if (ok) run((c) => c.answer({ kind: "bid", ms }), (s) => { setText(""); if (s) go({ at: "summary", summary: s }); }); }}>
      <p>{turn.again ? "You both bid the same, so bid again. " : ""}One game decides it. White gets {minutes(turn.maxMs)}. How little time would you take to play Black, when a draw wins for Black? The lower bid gets Black.</p>
      <label className="field"><span>Your bid, minutes:seconds</span><input autoComplete="off" placeholder={minutes(turn.maxMs * 0.75)} value={text} onChange={(e) => setText(e.target.value)} aria-describedby="bid-help" /></label>
      <small id="bid-help" className="c-muted">{text && !ok ? `Type a time from 0:01 to ${minutes(turn.maxMs)}, such as ${minutes(turn.maxMs * 0.75)}.` : `${career.person(turn.opponent)?.name ?? "Your opponent"} bids in secret too. You will see both bids together.`}</small>
      <button className="menu-big-button small" disabled={!ok || busy}>Bid</button>{problem}
    </form>
  );
}
function StartingNumber({ turn }: { turn: Extract<UserTurn, { kind: "number" }> }) {
  const { career, go } = useCareer(), { run, busy, problem } = useDo(), n = career.data.active!.state.field.length, rounds = berger(n), place = preludeTable(career.data.active!.state).findIndex((r) => r.id === 0) + 1;
  return <>
    <p>You finished {place === 1 ? "first" : `in place ${place}`} in the blitz, so you can choose from the numbers left. Your number sets your colours in the first half. In the second half they are reversed.</p>
    <div className="c-numbers">{turn.free.map((k) => <button key={k} className="chip-btn" disabled={busy} onClick={() => run((c) => c.answer({ kind: "number", number: k }), (s) => { if (s) go({ at: "summary", summary: s }); })}><b>{k}</b><small>{rounds.map((r) => (r.some(([w]) => w === k) ? "White" : "Black")).join(", ")}</small></button>)}</div>{problem}
  </>;
}
function Intro({ turn }: { turn: Game }) {
  const { career, go } = useCareer(), left = useUnfinished(), { spec } = career.data.active!.state, a = turn.armageddon, team = spec.format === "teamSwiss";
  return <>
    <OpponentCard id={turn.opponent} speed={turn.speed} />
    {turn.match && <div className="c-match-clock"><div><small>You</small><b>{points(turn.match.mine)}</b></div><div><small>Left in this segment</small><b>{minutes(turn.match.remainingMs)}</b></div><div><small>Them</small><b>{points(turn.match.theirs)}</b></div></div>}
    {turn.match && <p className="c-muted">The match clock runs down by the time you both use. A new game starts as long as any time is left.</p>}
    {a?.bids && <p className="note">The bids: you {minutes(a.bids.mine)}, your opponent {minutes(a.bids.theirs)}. You play {turn.color === "w" ? "White" : "Black"}.</p>}
    <p>You have the <b>{turn.color === "w" ? "white" : "black"}</b> pieces. {a ? `White starts with ${minutes(a.whiteMs)} and Black with ${minutes(a.blackMs)}${a.incrementMs ? `, plus ${a.incrementMs / 1000} seconds a move` : ""}. A draw wins for Black.` : `${tcText(turn.tc)}.`}</p>
    {!team && turn.mustWin && <p className="note">You have to win this game.</p>}{!team && turn.mustDraw && <p className="note">You must not lose this game.</p>}
    {turn.drawFrom && <p className="c-muted">Draws can be offered from move {turn.drawFrom}.</p>}
    <button className="menu-big-button small" onClick={() => go({ at: "play" })}>{left ? "Continue your game" : "Play"}</button>
  </>;
}
export function EventPage() {
  const { career, go } = useCareer(), d = career.data, a = d.active, turn = career.turn();
  if (d.phase !== "event" || !a) return <Page title="Your event"><p>You are not in an event right now.</p><div className="wrap"><button className="menu-big-button small" onClick={() => go({ at: "calendar" })}>Pick an event</button>{d.results[0] && <button className="pill" onClick={() => go({ at: "summary", summary: d.results[0]! })}>Your last event</button>}</div></Page>;
  const { state } = a, tracker = career.tracker(), mine = d.games.filter((g) => g.event === a.entry.event && g.year === career.world.year && g.week === career.world.week);
  return (
    <Page title={state.spec.name} note={`${state.field.length} players. ${state.spec.format === "match" ? `First to ${points(state.spec.games! / 2 + 0.5)} points.` : state.spec.segments ? "Timed matches of 5+1, 3+1 and 1+1 games." : `${tcText(state.spec.tc, state.quick)}.`}`} wide>
      {turn && <Card title={turn.label} className="c-next">{turn.kind === "game" ? <Intro turn={turn} /> : turn.kind === "bid" ? <Bid key={d.active!.state.actions.length} turn={turn} /> : <StartingNumber turn={turn} />}</Card>}
      {tracker && <p className="note c-tracker"><b>★</b> {tracker}</p>}
      {career.days > 0 && <p className="c-row">You have {plural(career.days, "rest day")} to use between rounds. <button className="pill" onClick={() => go({ at: "training" })}>Train or rest</button></p>}
      <Card title="The event"><EventTables state={state} /></Card>
      {mine.length > 0 && <Card title="Your games"><GameRows games={mine} /></Card>}
    </Page>
  );
}
