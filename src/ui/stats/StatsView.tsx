/** Every number about how you play, for single games or a career. The counting is in src/career/stats.ts. */
import { useMemo, useState, type ReactNode } from "react";
import { accuracyOf, percent, statsOf, type Row, type StatGame, type Stats, type Tally } from "../../career/stats";
import { SPEEDS, type Speed } from "../../players/pool";
import { cap, Card, plural, Scroll, Tabs } from "../career/career-parts";
import "../career/career.css";
import "./stats.css";

const one = (n: number) => String(Math.round(n * 10) / 10), pct = (n: number) => `${Math.round(n)}%`, big = (n: number) => Math.round(n).toLocaleString("en-US");
const PIECE = { P: "Pawn", N: "Knight", B: "Bishop", R: "Rook", Q: "Queen", K: "King" } as const, SHOWN = 10;
const moveCount = (g: StatGame) => plural(Math.ceil(g.moves.length / 2), "move");
export function span(ms: number): string {
  const s = Math.round(ms / 1000), m = Math.floor(s / 60), h = Math.floor(m / 60);
  return h ? `${h} h ${m % 60} min` : m >= 10 ? `${m} min` : m ? `${m} min ${s % 60} s` : `${s} s`;
}
export type Fact = readonly [label: string, value: ReactNode, note?: ReactNode] | false | null | undefined;
export const Tiles = ({ of }: { of: readonly Fact[] }) => <dl className="c-stats">{of.filter((f): f is Exclude<Fact, false | null | undefined> => !!f).map(([k, v, note]) => <div key={k}><dt>{k}</dt><dd>{v}{note && <small className="s-note">{note}</small>}</dd></div>)}</dl>;
export const Facts = ({ of }: { of: readonly Fact[] }) => <dl className="c-facts">{of.filter((f): f is Exclude<Fact, false | null | undefined> => !!f).map(([k, v, note]) => <div key={k}><dt>{k}</dt><dd>{v}{note && <small className="s-note">{note}</small>}</dd></div>)}</dl>;
const against = (g: StatGame) => `${g.title ? `${g.title} ` : ""}${g.name} (${g.theirs})`;

/** Wins, draws and losses as one bar, with the numbers written out beside it. */
function Split({ t }: { t: Tally }) {
  const words = `${plural(t.w, "win")}, ${plural(t.d, "draw")}, ${plural(t.l, "loss", "losses")}`;
  return <span className="s-split" role="img" aria-label={words} title={words}>{([["w", t.w], ["d", t.d], ["l", t.l]] as const).map(([k, n]) => n > 0 && <i key={k} className={k} style={{ flexGrow: n }} />)}</span>;
}
const Legend = () => <p className="s-legend"><span><i className="w" />Won</span><span><i className="d" />Drawn</span><span><i className="l" />Lost</span></p>;
export function Results({ rows, empty = "Nothing here yet." }: { rows: readonly Row[]; empty?: string }) {
  const [all, setAll] = useState(false);
  if (!rows.length) return <p className="c-muted">{empty}</p>;
  return <><ul className="s-rows">{(all ? rows : rows.slice(0, SHOWN)).map((r) => <li key={r.key}><span className="s-key">{cap(r.key)}</span><Split t={r} /><b>{pct(percent(r))}</b><small>{plural(r.n, "game")}: {r.w}–{r.d}–{r.l}</small></li>)}</ul>
    {rows.length > SHOWN && <button className="pill" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${rows.length}`}</button>}</>;
}
/** Plain amounts: one colour, the number at the end. */
export function Bars({ rows, unit = big }: { rows: readonly (readonly [string, number])[]; unit?: (n: number) => string }) {
  const most = Math.max(1, ...rows.map((r) => r[1]));
  return <ul className="s-rows plain">{rows.map(([k, n]) => <li key={k}><span className="s-key">{k}</span><span className="s-bar" aria-hidden="true"><i style={{ width: `${(100 * n) / most}%` }} /></span><b>{unit(n)}</b></li>)}</ul>;
}
function Form({ form }: { form: Stats["form"] }) {
  return <p className="s-form" role="img" aria-label={`Latest games, oldest first: ${form.map((s) => (s === 1 ? "won" : s === 0 ? "lost" : "drew")).join(", ")}`}>{form.map((s, i) => <b key={i} className={`res res-${s * 2}`} aria-hidden="true">{s === 1 ? "W" : s === 0 ? "L" : "D"}</b>)}</p>;
}
function Heat({ squares }: { squares: Readonly<Record<string, number>> }) {
  const [at, setAt] = useState<string | null>(null), most = Math.max(1, ...Object.values(squares)), top = Object.entries(squares).sort((a, b) => b[1] - a[1]);
  const names = [8, 7, 6, 5, 4, 3, 2, 1].flatMap((r) => [..."abcdefgh"].map((f) => `${f}${r}`)), shown = at ?? top[0]?.[0];
  return <>
    <p aria-live="polite"><b>{shown}</b>: {shown ? plural(squares[shown] ?? 0, "move") : ""} {at ? "" : <span className="c-muted">· your favourite square</span>}</p>
    <div className="s-heat" role="img" aria-label={`Where your moves land. Most often ${top.slice(0, 5).map(([s, n]) => `${s}, ${n}`).join("; ")}.`} onPointerLeave={() => setAt(null)}>
      {names.map((s) => <span key={s} onPointerEnter={() => setAt(s)} onPointerDown={() => setAt(s)} style={{ "--heat": `${Math.round(100 * Math.sqrt((squares[s] ?? 0) / most))}%` } as React.CSSProperties}><small>{s}</small></span>)}
    </div>
    <p className="s-scale" aria-hidden="true"><span>Never</span><i /><span>{plural(most, "move")}</span></p>
    <details><summary>Show as a table</summary><Scroll label="Squares"><table className="c-table s-table"><thead><tr><th scope="col">Square</th><th scope="col">Moves</th></tr></thead><tbody>{top.slice(0, 16).map(([s, n]) => <tr key={s}><td>{s}</td><td>{n}</td></tr>)}</tbody></table></Scroll></details>
  </>;
}
const W = 640, H = 190, L = 40, R = 12, T = 12, B = 14;
function Trend({ rows }: { rows: NonNullable<Stats["quality"]>["trend"] }) {
  const [at, setAt] = useState<number | null>(null);
  if (rows.length < 2) return <p className="c-muted">The line begins after two longer games.</p>;
  const low = Math.max(0, Math.floor((Math.min(...rows.map((r) => r.accuracy)) - 2) / 10) * 10), x = (i: number) => L + ((W - L - R) * i) / (rows.length - 1), y = (v: number) => T + ((H - T - B) * (100 - v)) / (100 - low);
  const i = Math.min(at ?? rows.length - 1, rows.length - 1), now = rows[i]!, ticks = Array.from({ length: Math.floor((100 - low) / 10) + 1 }, (_, n) => low + n * 10).filter((t) => (100 - low <= 50 || t % 20 === 0));
  return (
    <figure className="c-chart s-trend">
      <figcaption aria-live="polite"><span><b>{one(now.accuracy)}%</b> against {against(now.game)}</span><span className="c-muted">{now.game.when}</span></figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" tabIndex={0} aria-label={`Accuracy over your latest ${rows.length} longer games. Use the arrow keys to look at each one.`} onPointerLeave={() => setAt(null)}
        onPointerMove={(e) => { const b = e.currentTarget.getBoundingClientRect(); setAt(Math.max(0, Math.min(rows.length - 1, Math.round(((((e.clientX - b.left) / b.width) * W - L) / (W - L - R)) * (rows.length - 1))))); }}
        onKeyDown={(e) => { const by = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0; if (by) { e.preventDefault(); setAt(Math.max(0, Math.min(rows.length - 1, i + by))); } }}>
        {ticks.map((t) => <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className="grid" /><text x={L - 8} y={y(t) + 4} textAnchor="end">{t}</text></g>)}
        <path className="solo" d={rows.map((r, n) => `${n ? "L" : "M"}${x(n).toFixed(1)} ${y(r.accuracy).toFixed(1)}`).join("")} />
        {at !== null && <line x1={x(i)} x2={x(i)} y1={T} y2={H - B} className="cross" />}<circle className="solo" cx={x(i)} cy={y(now.accuracy)} r={5} />
      </svg>
      <details><summary>Show as a table</summary><Scroll label="Accuracy by game"><table className="c-table s-table"><thead><tr><th scope="col">Opponent</th><th scope="col">Accuracy</th></tr></thead><tbody>{rows.map((r, n) => <tr key={n}><td>{against(r.game)}</td><td>{one(r.accuracy)}%</td></tr>)}</tbody></table></Scroll></details>
    </figure>
  );
}

function Overview({ s }: { s: Stats }) {
  const g = s.games, c = s.clock, q = s.quality;
  return <div className="c-cols">
    <Card title="At a glance" className="c-span">
      <Tiles of={[["Games", big(s.all.n)], ["Score", pct(s.percent), `${s.all.w}–${s.all.d}–${s.all.l}`], ["Plays like", s.performance ?? "–", "by results"], q && ["Accuracy", `${one(q.accuracy)}%`, plural(q.games, "game")], ["Average opponent", big(s.average)], c && ["Time on your clock", span(c.thinkMs)], ["Moves made", big(s.moves.own)], ["People met", big(s.people.met)]]} />
      <Split t={s.all} /><Legend />
    </Card>
    <Card title="Form and streaks"><Form form={s.form} /><Facts of={[
      s.now && ["Right now", s.now.kind === "wins" ? `${plural(s.now.n, "win")} in a row` : s.now.kind === "losses" ? `${plural(s.now.n, "loss", "losses")} in a row` : `${plural(s.now.n, "game")} unbeaten`],
      ["Most wins in a row", s.streaks.wins], ["Longest unbeaten", plural(s.streaks.unbeaten, "game")], ["Most losses in a row", s.streaks.losses], ["Longest without a win", plural(s.streaks.winless, "game")]]} /></Card>
    <Card title="Record book"><Facts of={[
      g.upset && g.upset.theirs > g.upset.mine! && ["Biggest upset", against(g.upset), `${g.upset.theirs - g.upset.mine!} points above you`], g.slip && g.slip.theirs < g.slip.mine! && ["Worst slip", against(g.slip), `${g.slip.mine! - g.slip.theirs} points below you`], g.strongest && ["Strongest beaten", against(g.strongest)],
      g.quickestMate && ["Fastest checkmate", moveCount(g.quickestMate), `against ${against(g.quickestMate)}`], g.quickest && ["Shortest win", moveCount(g.quickest), `against ${against(g.quickest)}`], g.longest && ["Longest game", moveCount(g.longest), `against ${against(g.longest)}`]]} /></Card>
    <Card title="By colour"><Results rows={s.colors} /></Card><Card title="By speed"><Results rows={s.speeds} /></Card>
    <Card title="By opponent's strength"><Results rows={s.gaps} empty="Counted from your next game on." /></Card><Card title="By length of game"><Results rows={s.lengths} /></Card>
    {(["won", "lost", "drawn"] as const).map((k) => <Card key={k} title={k === "won" ? "How you win" : k === "lost" ? "How you lose" : "How you draw"}>{s.ends[k].length ? <Bars rows={s.ends[k].map((r) => [cap(r.key), r.n] as const)} /> : <p className="c-muted">Nothing here yet.</p>}</Card>)}
    {s.calendar && <><Card title="By day of the week"><Results rows={s.calendar.weekdays} /></Card><Card title="By time of day"><Results rows={s.calendar.hours} /><Facts of={[["Days played", s.calendar.days], ["Most days in a row", s.calendar.streak]]} /></Card></>}
  </div>;
}
function Quality({ s, insight }: { s: Stats; insight: string }) {
  const q = s.quality;
  if (!q) return <Card><p>{insight}</p></Card>;
  return <div className="c-cols">
    <Card title="How well you play" className="c-span"><Tiles of={[["Accuracy", `${one(q.accuracy)}%`], ["Best move played", pct(q.best)], ["Lost a move", `${one(q.loss / 100)}`, "pawns"], ["Blunders", q.blunders, `${one((100 * q.blunders) / q.moves)} in 100 moves`], ["Mistakes", q.mistakes], ["Inaccuracies", q.inaccuracies], ["Clean games", q.clean, `of ${q.games}`]]} />
      <p className="c-muted">From {plural(q.games, "reviewed game")}. Opening-book moves are left out. {insight}</p></Card>
    <Card title="Accuracy, game by game" className="c-span"><Trend rows={q.trend} /></Card>
    <Card title="By part of the game"><Bars rows={(["Opening", "Middlegame", "Endgame"] as const).flatMap((n, i) => (q.phases[i]!.accuracy === null ? [] : [[n, q.phases[i]!.accuracy!] as const]))} unit={(n) => `${one(n)}%`} /><Facts of={[q.colors[0] !== null && ["With White", `${one(q.colors[0]!)}%`], q.colors[1] !== null && ["With Black", `${one(q.colors[1]!)}%`]]} /></Card>
    <Card title="Sharp eyes"><Facts of={[["Only moves found", q.onlyMoves], ["Found before being shown", q.found], ["Chances walked past", q.missed], ["Traps avoided", `${q.trapsMet - q.trapsFell} of ${q.trapsMet}`]]} /></Card>
    <Card title="Drama" className="c-span"><Facts of={[q.finest && ["Finest game", `${one(accuracyOf(q.finest.quality!)!)}%`, `against ${against(q.finest)}`], ["Comebacks", plural(q.comebacks, "win"), "from an expected result of 20% or less"], q.comeback && ["Greatest escape", against(q.comeback), `down to ${pct(q.comeback.quality!.low)}, and won`], ["Slipped away", plural(q.thrown, "loss", "losses"), "from an expected result of 80% or more"]]} /></Card>
  </div>;
}
function Moves({ s }: { s: Stats }) {
  const m = s.moves, n = Math.max(1, s.colors.reduce((t, r) => t + r.n, 0));
  return <div className="c-cols">
    <Card title="Where your moves land"><Heat squares={m.squares} /></Card>
    <div className="c-stack">
      <Card title="Who does the work"><Bars rows={(Object.keys(PIECE) as (keyof typeof PIECE)[]).map((p) => [`${PIECE[p]}s`, m.piece[p]] as const)} /></Card>
      <Card title="Who gives mate">{Object.values(m.mates).some(Boolean) ? <Bars rows={(Object.keys(PIECE) as (keyof typeof PIECE)[]).filter((p) => m.mates[p]).map((p) => [PIECE[p], m.mates[p]] as const)} /> : <p className="c-muted">No checkmates yet.</p>}</Card>
    </div>
    <Card title="Habits"><Facts of={[["Average game", plural(Math.round(m.average), "move")], ["Captures", big(m.captures), `${one(m.captures / n)} a game`], ["Checks given", big(m.checks), `${one(m.checks / n)} a game`], ["Promotions", m.promotions, m.under ? `${m.under} not to a queen` : undefined], ["Early queen", plural(m.quickQueen, "game"), "out in your first five moves"],
      m.busy.captures > 0 && ["Most captures", `${m.busy.captures} in a game`, m.mostCaptures && `against ${against(m.mostCaptures)}`], m.busy.checks > 0 && ["Most checks", `${m.busy.checks} in a game`, m.mostChecks && `against ${against(m.mostChecks)}`]]} /></Card>
    <Card title="Castling"><Results rows={m.castled} />{m.castleMove !== null && <p className="c-muted">Usually around move {Math.round(m.castleMove)}.</p>}</Card>
  </div>;
}
function Openings({ s }: { s: Stats }) {
  const best = (rows: readonly Row[], f: (r: Row) => number) => [...rows].filter((r) => r.n >= 3).sort((a, b) => f(b) - f(a))[0], both = [...s.openings.white, ...s.openings.black], good = best(both, (r) => percent(r)), bad = best(both, (r) => -percent(r));
  return <div className="c-cols">
    <Card title="At a glance" className="c-span"><Tiles of={[["Different openings", s.openings.kinds], s.moves.first[0] && ["Favourite first move", s.moves.first[0][0], plural(s.moves.first[0][1], "game")], good && ["Best opening", pct(percent(good)), good.key], bad && bad !== good && ["Hardest opening", pct(percent(bad)), bad.key]]} /></Card>
    <Card title="With White"><Results rows={s.openings.white} /></Card><Card title="With Black"><Results rows={s.openings.black} /></Card>
    {s.moves.first.length > 0 && <Card title="Your first move with White"><Bars rows={s.moves.first.slice(0, SHOWN)} /></Card>}
  </div>;
}
function Opponents({ s }: { s: Stats }) {
  const p = s.people, who = (o: NonNullable<typeof p.nemesis>) => `${o.title ? `${o.title} ` : ""}${o.key} (${o.theirs})`, line = (o: Tally) => `${plural(o.w, "win")}, ${plural(o.d, "draw")}, ${plural(o.l, "loss", "losses")}`;
  return <div className="c-cols">
    <Card title="Special people" className="c-span"><Facts of={[p.nemesis && ["Your nemesis", who(p.nemesis), line(p.nemesis)], p.favourite && ["Favourite opponent", who(p.favourite), line(p.favourite)], p.most[0] && ["Played most", who(p.most[0]), line(p.most[0])], ["Paid back", plural(p.revenge, "time"), "beat someone who won your last game"], ["People met", p.met]]} />{!p.nemesis && !p.favourite && <p className="c-muted">A nemesis or a favourite takes three games against the same person.</p>}</Card>
    <Card title="By title"><Results rows={p.titles} /></Card><Card title="By playing style"><Results rows={p.styles} /></Card>
    <Card title="By country"><Results rows={p.countries} /></Card><Card title="Played most"><Results rows={p.most} /></Card>
  </div>;
}
function Clock({ s }: { s: Stats }) {
  const c = s.clock, q = s.quality;
  if (!c) return <Card><p>Your clock is counted from your next game on.</p></Card>;
  return <div className="c-cols">
    <Card title="Your clock" className="c-span"><Tiles of={[["Thinking in all", span(c.thinkMs), plural(c.games, "game")], ["Average move", span(c.perMove)], ["Longest think", span(c.longest.clock!.longestMs), `${c.longest.clock!.longestSan} against ${c.longest.name}`], c.closest && ["Closest shave", span(c.closest.clock!.lowMs), `left against ${c.closest.name}, without losing`], q && ["Thinking for nothing", span(q.idleMs), "after the last useful thing appeared"]]} /></Card>
    <Card title="Under a minute"><Results rows={c.low.n ? [{ key: "Fell under 1:00", ...c.low }] : []} empty="You have never fallen under a minute." /></Card>
  </div>;
}
function Badges({ s }: { s: Stats }) {
  const done = s.badges.filter((b) => b.have >= b.need), list = [...done, ...s.badges.filter((b) => b.have < b.need).sort((a, b) => b.have / b.need - a.have / a.need)];
  return <Card title={`${done.length} of ${s.badges.length} badges`}><ul className="s-badges">{list.map((b) => { const got = b.have >= b.need; return <li key={b.name} className={got ? "got" : ""}><span aria-hidden="true">{got ? "★" : "☆"}</span><div><b>{b.name}</b><small>{b.what}</small></div><em>{got ? "Earned" : `${b.have} of ${b.need}`}</em></li>; })}</ul></Card>;
}

const TABS = [["overview", "Overview"], ["quality", "Quality"], ["openings", "Openings"], ["opponents", "Opponents"], ["moves", "Moves"], ["clock", "Clock"], ["badges", "Badges"]] as const;
type Tab = (typeof TABS)[number][0] | "career" | "games";
/** `career` and `games` add tabs of their own. */
export function StatsView({ games, insight, career, list }: { games: readonly StatGame[]; /** Where move quality comes from. */ insight: string; career?: ReactNode; list?: ReactNode }) {
  const [tab, setTab] = useState<Tab>("overview"), [speed, setSpeed] = useState<Speed | "all">("all"), [color, setColor] = useState<"all" | "w" | "b">("all");
  const chosen = useMemo(() => games.filter((g) => tab === "badges" || (speed === "all" || g.speed === speed) && (color === "all" || g.color === color)), [games, speed, color, tab === "badges"]), s = useMemo(() => statsOf(chosen), [chosen]);
  const tabs: (readonly [Tab, string])[] = [...TABS, ...(career ? [["career", "Career"] as const] : []), ...(list ? [["games", "Games"] as const] : [])], own = tab === "career" || tab === "games", whole = own || tab === "badges"; // Badges count every game.
  return <>
    <Tabs value={tab} onChange={setTab} label="Statistics" items={tabs} />
    {!whole && games.length > 0 && <div className="wrap s-filters"><Tabs value={speed} onChange={setSpeed} label="Speed" items={[["all", "All speeds"], ...SPEEDS.map((x) => [x, cap(x)] as const)]} /><Tabs value={color} onChange={setColor} label="Colour" items={[["all", "Both colours"], ["w", "White"], ["b", "Black"]]} /></div>}
    {tab === "career" ? career : tab === "games" ? list : !games.length ? <Card><p>Play a game and your numbers start here.</p></Card> : !s.all.n ? <Card><p>No games like that yet.</p></Card>
      : tab === "overview" ? <Overview s={s} /> : tab === "quality" ? <Quality s={s} insight={insight} /> : tab === "openings" ? <Openings s={s} /> : tab === "opponents" ? <Opponents s={s} /> : tab === "moves" ? <Moves s={s} /> : tab === "clock" ? <Clock s={s} /> : <Badges s={s} />}
  </>;
}
