/** An event as tables: standings, pairings, crosstable, bracket and teams. Used while it is played and on its final page. */
import { useState } from "react";
import { bracket, crosstable, finished, games, pairings, performance, preludeTable, table, teamMatches, teams, type BracketMatch, type Cell, type EventState } from "../../tournament/event";
import { USER, type Entrant, type Row, type Tiebreak } from "../../tournament/types";
import { flag, Person, points, Scroll, Tabs } from "./career-parts";

const isKnockout = (s: EventState) => s.spec.format === "knockout" || s.spec.format === "timedKnockout", isRobin = (s: EventState) => s.spec.format === "roundRobin" || s.spec.format === "doubleRoundRobin";
const entrant = (state: EventState, id: number): Entrant | undefined => state.field.find((e) => e.id === id);
const Player = ({ state, id, elo = false }: { state: EventState; id: number; elo?: boolean }) => { const e = entrant(state, id); return <Person id={id} known={e} {...(elo && e && { elo: e.elo })} />; };
const TIES: Record<Tiebreak, readonly [string, string]> = {
  direct: ["Direct", "Points against the others level on score"], sonneborn: ["SB", "Sonneborn-Berger: the scores of those beaten, and half of those drawn with"], buchholz: ["Buch", "Buchholz: all opponents' scores added up"], buchholzCut1: ["Buch −1", "Buchholz without the lowest opponent"],
  aroCut1: ["Avg opp", "Average rating of opponents without the lowest"], wins: ["Wins", "Games won"], blacks: ["Blacks", "Games with Black"], lots: ["", "Lots"],
};
export const scoreLine = (a: number, b: number) => `${points(a)}–${points(b)}`;
const whiteScore = (s: number) => (s === 1 ? "1–0" : s === 0 ? "0–1" : "½–½");

/** The top of a table, the rows around you, and the rest on request. */
function useShort<T>(rows: readonly T[], mine: (r: T) => boolean, top = 12) {
  const [all, setAll] = useState(false), me = rows.findIndex(mine), short = rows.length > top + 6 && !all;
  const list = rows.map((row, i) => ({ row, i })).filter(({ i }) => !short || i < top || (me >= 0 && Math.abs(i - me) <= 2));
  return { list, more: rows.length > top + 6 && <button className="pill" onClick={() => setAll(!all)}>{all ? "Show less" : `Show all ${rows.length}`}</button> };
}
export function Standings({ state, prelude = false }: { state: EventState; prelude?: boolean }) {
  const { spec } = state, team = spec.format === "teamSwiss", ko = isKnockout(state), rows = prelude ? preludeTable(state) : table(state);
  const own = team ? teams(state).findIndex((t) => t.members.some((m) => m.id === USER)) : USER, { list, more } = useShort(rows, (r: Row) => r.id === own);
  const ties = team ? [["Board points", "Points on all four boards"], ["Buch", "Opponents' match points added up"]] as const : prelude || ko ? [] : spec.tiebreaks.map((t) => TIES[t]);
  return <>
    <table className="c-table"><thead><tr><th scope="col">Place</th><th scope="col">{team ? "Team" : "Player"}</th><th scope="col">{ko ? "Matches won" : team ? "Match points" : "Score"}</th><th scope="col" className="c-wide">Games</th>{ties.map(([n, why]) => n && <th key={n} scope="col" className="c-wide" title={why}>{n}</th>)}</tr></thead>
      <tbody>{list.map(({ row: r, i }, n) => <tr key={r.id} className={`${r.id === own ? "me" : ""}${n && list[n - 1]!.i !== i - 1 ? " gap" : ""}`}><td>{r.rank}</td><td>{team ? <span className="c-person">{flag(r.team!)}<span className="c-person-name">{r.team}</span></span> : <Player state={state} id={r.id} elo />}</td><td><b>{points(r.score)}</b></td><td className="c-wide">{r.games}</td>
        {ties.map(([name], k) => name && <td key={name} className="c-wide">{points(r.tiebreaks[k] ?? 0)}</td>)}</tr>)}</tbody></table>
    {more}
  </>;
}

/** What each player has against everyone else. */
export function Crosstable({ state }: { state: EventState }) {
  const rows = crosstable(state), norway = state.spec.scoring === "norway";
  const text = (c: Cell) => { if (!c || c === "bye") return ""; if (!norway) return c.score === 0.5 ? "½" : String(c.score); return c.score === 1 ? "3" : c.score === 0 ? "0" : c.armageddon === undefined ? "1" : c.armageddon ? "1½" : "1"; };
  return <Scroll label="Crosstable"><table className="c-table c-cross"><thead><tr><th scope="col">Place</th><th scope="col">Player</th>{rows.map((r, i) => <th key={r.id} scope="col" title={entrant(state, r.id)?.name}>{i + 1}</th>)}<th scope="col">Score</th></tr></thead>
    <tbody>{rows.map((r, i) => <tr key={r.id} className={r.id === USER ? "me" : ""}><td>{i + 1}</td><td><Player state={state} id={r.id} /></td>
      {rows.map((o) => <td key={o.id} className={o.id === r.id ? "self" : ""}>{o.id === r.id ? "" : r.rounds.filter((c) => c && c !== "bye" && c.opponent === o.id).map(text).join(" ")}</td>)}<td><b>{points(r.score)}</b></td></tr>)}</tbody></table></Scroll>;
}

/** Olympiad matches of a round, four boards each. */
function TeamRound({ state, round, pairs }: { state: EventState; round: number; pairs: readonly (readonly [number, number])[] }) {
  const all = teams(state), of = new Map(all.flatMap((t, i) => t.members.map((m) => [m.id, i] as const))), done = teamMatches(state).filter((m) => m.round === round), log = games(state).filter((g) => g.round === round);
  const matches = new Map<string, { a: number; b: number; boards: (readonly [number, number])[] }>();
  for (const p of pairs) { const x = of.get(p[0])!, y = of.get(p[1])!, key = `${Math.min(x, y)}-${Math.max(x, y)}`, m = matches.get(key) ?? { a: x, b: y, boards: [] }; m.boards.push(p); matches.set(key, m); }
  const mine = of.get(USER), board = (p: readonly [number, number]) => log.find((g) => g.white === p[0] && g.black === p[1]);
  const list = [...matches.values()].map((m) => ({ ...m, boards: [...m.boards].sort((p, q) => (board(p)?.board ?? 0) - (board(q)?.board ?? 0)) })).sort((m, n) => Number(n.a === mine || n.b === mine) - Number(m.a === mine || m.b === mine));
  return <div className="c-rounds">{list.map((m) => {
    const r = done.find((d) => (d.white === m.a && d.black === m.b) || (d.white === m.b && d.black === m.a)), sa = r && (r.white === m.a ? r.whiteScore : r.blackScore), own = m.a === mine || m.b === mine;
    return <details key={`${m.a}-${m.b}`} open={own} className={own ? "me" : ""}><summary>{flag(all[m.a]!.country)} {all[m.a]!.country} <b>{sa === undefined ? "against" : scoreLine(sa, 4 - sa)}</b> {flag(all[m.b]!.country)} {all[m.b]!.country}</summary>
      <Pairs state={state} pairs={m.boards} result={(p) => { const g = board(p); return g ? whiteScore(g.score) : null; }} /></details>;
  })}</div>;
}
function Pairs({ state, pairs, result }: { state: EventState; pairs: readonly (readonly [number, number])[]; result: (p: readonly [number, number]) => string | null }) {
  const mine = pairs.findIndex((p) => p.includes(USER)), rows = pairs.map((p, i) => ({ p, board: i + 1 })).sort((a, b) => Number(b.board === mine + 1) - Number(a.board === mine + 1)), { list, more } = useShort(rows, () => false);
  return <><ol className="c-list">{list.map(({ row: { p, board } }) => <li key={board} className={`c-pair${p.includes(USER) ? " me" : ""}`}><small>{board}</small><Player state={state} id={p[0]} elo /><b>{result(p) ?? "–"}</b><Player state={state} id={p[1]} elo /></li>)}</ol>{more}</>;
}
export function Pairings({ state }: { state: EventState }) {
  const now = pairings(state), rounds = crosstable(state)[0]?.rounds.length ?? 0, prelude = !!state.spec.prelude && !rounds;
  const last = isRobin(state) && rounds ? rounds : Math.min(rounds || now.round, now.round), [picked, setPicked] = useState<number | null>(null);
  const extra = !prelude && now.round > rounds && picked === null, round = Math.min(picked ?? now.round, extra ? now.round : last), { pairs } = extra || prelude ? now : pairings(state, round);
  const log = games(state).filter((g) => g.round === round && (prelude ? g.kind === "prelude" : extra ? g.kind === "playoff" : g.kind === "main" || (g.armageddon && state.spec.scoring === "norway")));
  const result = ([w, b]: readonly [number, number]) => {
    const g = log.filter((x) => (x.white === w && x.black === b) || (x.white === b && x.black === w)), arm = g.find((x) => x.armageddon);
    if (!g.length) return null;
    if (extra && g.length > 1) { const s = g.reduce((n, x) => n + (x.white === w ? x.score : 1 - x.score), 0); return scoreLine(s, g.length - s); }
    return whiteScore(g[0]!.score) + (arm && arm !== g[0] ? ` (${arm.score === 1 ? "White" : "Black"} won armageddon)` : "");
  };
  return <>
    <div className="wrap c-pager">{!prelude && <button className="pill" disabled={round <= 1} aria-label="Round before" onClick={() => setPicked(Math.min(round, last + 1) - 1)}>←</button>}<b aria-live="polite">{prelude ? `Blitz, round ${round}` : extra ? "Playoff" : `Round ${round} of ${rounds}`}</b>{!prelude && <button className="pill" disabled={extra || round >= last} aria-label="Round after" onClick={() => setPicked(round + 1)}>→</button>}</div>
    {!pairs.length ? <p className="c-muted">The pairings are not out yet.</p> : state.spec.format === "teamSwiss" ? <TeamRound state={state} round={round} pairs={pairs} /> : <><p className="c-muted">White is named first.</p><Pairs key={round} state={state} pairs={pairs} result={result} /></>}
  </>;
}

const roundTitle = (state: EventState, round: number, matches: readonly BracketMatch[]) => {
  if (state.spec.byes && round === 1) return "Round 1";
  const n = matches.filter((m) => !m.third).length;
  return n === 1 ? "Final" : n === 2 ? "Semifinals" : n === 4 ? "Quarterfinals" : `Round of ${n * 2}`;
};
function MatchBox({ state, m }: { state: EventState; m: BracketMatch }) {
  const side = (id: number, score: number) => <div className={m.winner === id ? "won" : m.winner !== null ? "lost" : ""}><Player state={state} id={id} elo /><b>{points(score)}</b></div>;
  if (m.b === null) return null;
  return <div className={`c-match${m.a === USER || m.b === USER ? " me" : ""}`}>{m.third && <small>Third place</small>}{side(m.a, m.scoreA)}{side(m.b, m.scoreB)}</div>;
}
/** Your own way through, then every round. Early rounds of a big event stay folded. */
export function Bracket({ state }: { state: EventState }) {
  const rounds = bracket(state), mine = rounds.flatMap((r) => r.matches.filter((m) => m.a === USER || m.b === USER).map((m) => ({ m, round: r.round, title: m.third ? "Third place" : roundTitle(state, r.round, r.matches) })));
  if (!rounds.length) return <p className="c-muted">The bracket is not out yet.</p>;
  return <>
    {mine.length > 0 && <><h4>Your matches</h4><div className="c-bracket">{mine.map(({ m, round, title }) => <div key={round}><small>{title}</small>{m.b === null ? <p className="c-match">You go straight to the next round</p> : <MatchBox state={state} m={m} />}</div>)}</div></>}
    <div className="c-rounds">{[...rounds].reverse().map(({ round, matches }) => { const byes = matches.filter((m) => m.b === null).length, real = matches.length - byes; return (
      <details key={round} open={real <= 8}><summary>{roundTitle(state, round, matches)} <small>{real} {real === 1 ? "match" : "matches"}{byes ? `, and the top ${byes} go straight through` : ""}</small></summary>
        <div className="c-bracket">{matches.map((m) => <MatchBox key={m.a} state={state} m={m} />)}</div></details>); })}</div>
  </>;
}
/** Your Olympiad team and how everyone is doing. */
export function TeamSheet({ state }: { state: EventState }) {
  const team = teams(state).find((t) => t.members.some((m) => m.id === USER));
  if (!team) return null;
  return <table className="c-table"><thead><tr><th scope="col">Board</th><th scope="col">{team.country}</th><th scope="col">Score</th><th scope="col" className="c-wide">Performance</th></tr></thead>
    <tbody>{team.members.map((m, i) => { const p = performance(state, m.id); return <tr key={m.id} className={m.id === USER ? "me" : ""}><td>{i === 4 ? "Reserve" : i + 1}</td><td><Player state={state} id={m.id} elo /></td><td>{p.games ? `${points(p.score)} of ${p.games}` : "–"}</td><td className="c-wide">{p.performance || "–"}</td></tr>; })}</tbody></table>;
}

type Tab = "standings" | "pairings" | "cross" | "bracket" | "team";
/** Whichever tables suit the format. */
export function EventTables({ state }: { state: EventState }) {
  const { format, prelude, finals } = state.spec, ko = isKnockout(state), blitz = !!prelude && !crosstable(state)[0]?.rounds.length;
  const tabs: (readonly [Tab, string])[] = [...(ko || (finals && bracket(state).length) ? [["bracket", "Bracket"] as const] : []), ["standings", ko && !finished(state) ? "Still in" : "Standings"], ...(ko || format === "match" ? [] : [["pairings", "Pairings"] as const]), ...(isRobin(state) && !blitz ? [["cross", "Crosstable"] as const] : []), ...(format === "teamSwiss" ? [["team", "Your team"] as const] : [])];
  const [tab, setTab] = useState<Tab>(tabs[0]![0]), at = tabs.some(([t]) => t === tab) ? tab : tabs[0]![0];
  return <div className="c-tables">
    {tabs.length > 1 && <Tabs label="Tables" value={at} onChange={setTab} items={tabs} />}
    {at === "standings" ? <Standings state={state} prelude={blitz} /> : at === "pairings" ? <Pairings state={state} /> : at === "cross" ? <Crosstable state={state} /> : at === "bracket" ? <Bracket state={state} /> : <TeamSheet state={state} />}
  </div>;
}
