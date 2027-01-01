/** Small pieces the career screens share: plates, names, tables, dates and the way to do something slow. */
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { repertoireOf } from "../../bots/repertoire";
import type { Career, Option } from "../../career/career";
import { weekNumber } from "../../career/cycle";
import { slower } from "../../career/coaching";
import { rankings } from "../../career/league";
import { botOverall, botSkills, levelCost, MAX_LEVEL, overall, type SkillState } from "../../career/skills";
import { monthOf, SKILLS, type GameDate, type LeaguePlayer, type Skills } from "../../career/types";
import { expectedScore } from "../../game/elo";
import { controlLabel, timeControl } from "../../game/timeControls";
import { countryCode } from "../../players/names";
import { SPEEDS, STYLE_TEXT, type Speed, type Title } from "../../players/pool";
import { finished } from "../../tournament/event";
import { USER, type AnyTitle } from "../../tournament/types";
import { Plate } from "../Plate";
import { useCareer } from "./context";

/** What only CareerApp knows: whether a game was left unfinished. */
export const CareerExtra = createContext<{ readonly unfinished: boolean }>({ unfinished: false });
export const useUnfinished = () => useContext(CareerExtra).unfinished;

// ---- Words and numbers ----
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const dateText = (d: GameDate) => `${MONTHS[monthOf(d.week) - 1]} ${d.year}, week ${d.week}`;
export const shortDate = (d: GameDate) => `${MONTHS[monthOf(d.week) - 1]!.slice(0, 3)} ${d.year}`;
export const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
export const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n)}`;
export const points = (n: number) => (n % 1 === 0.5 ? `${n > 1 ? Math.floor(n) : ""}½` : String(Math.round(n * 100) / 100));
export const ordinal = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
export const TITLE_WORDS: Record<Exclude<AnyTitle, "">, string> = { GM: "Grandmaster", IM: "International Master", FM: "FIDE Master", CM: "Candidate Master", NM: "National Master" };
export const record = (h?: { wins: number; draws: number; losses: number }) => (h ? `${plural(h.wins, "win")}, ${plural(h.draws, "draw")}, ${plural(h.losses, "loss", "losses")}` : "You have not played each other");
export const tcText = (id: string, quick = false) => controlLabel(timeControl(quick && !id.endsWith(":quick") ? `${id}:quick` : id));
export const minutes = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.round((ms % 60_000) / 1000)).padStart(2, "0")}`;

// ---- Slow answers, kept until the career changes ----
const caches = new WeakMap<Career, { key: string; values: Map<string, unknown> }>();
function kept<T>(c: Career, name: string, work: () => T): T {
  const d = c.data, key = [d.step, d.phase, d.results.length, d.played.length, d.money, c.world.declined.length, c.world.week, !!d.held].join();
  let at = caches.get(c);
  if (at?.key !== key) caches.set(c, (at = { key, values: new Map() }));
  if (!at.values.has(name)) at.values.set(name, work());
  return at.values.get(name) as T;
}
export const ranked = (c: Career, speed: Speed = "classical") => kept(c, `ranks:${speed}`, () => rankings(c.world.league, speed));
const places = (c: Career, speed: Speed) => kept(c, `places:${speed}`, () => new Map(ranked(c, speed).map((p, i) => [p.id, i + 1])));
export const rankOf = (c: Career, id: number, speed: Speed = "classical") => places(c, speed).get(id) ?? 0;
/** A Speed Chess that ended for you in December still turns up in February: leave it out. */
const over = (c: Career, o: Option) => o.entry.part === "finals" && !!c.data.held && finished(c.data.held.state);
const mark = (c: Career, o: Option): Option => (over(c, o) ? { ...o, eligible: { ok: false, reason: "You were knocked out before the semifinals" } } : o);
export const optionsNow = (c: Career) => kept(c, "options", () => c.options().map((o) => mark(c, o)));
export const agendaOf = (c: Career) => kept(c, "agenda", () => c.agenda().filter((o) => weekNumber(o.entry) > weekNumber(c.world)).map((o) => mark(c, o)));
export const canEnter = (o: Option) => o.eligible.ok && o.affordable;

// ---- People ----
export interface Named { readonly name: string; readonly country: string; readonly title?: AnyTitle }
export const flag = (country: string) => <span className={`fi fi-${countryCode(country)} flag`} title={country} />;
export function usePerson(): (id: number) => Named | undefined {
  const { career } = useCareer();
  return (id) => career.person(id) ?? career.world.past[id];
}
/** A name that opens the player's page. */
export function Person({ id, elo, known }: { id: number; elo?: number; known?: Named }) {
  const { go } = useCareer(), p = usePerson()(id) ?? known;
  if (!p) return <span>Unknown</span>;
  return (
    <button className={`c-person${id === USER ? " me" : ""}`} onClick={() => go(id === USER ? { at: "me" } : { at: "player", id })}>
      {flag(p.country)}<span className="c-person-name">{p.title && <b className="title">{p.title}</b>}{p.name}</span>{elo !== undefined && <small>{elo}</small>}
    </button>
  );
}
export const PlayerPlate = ({ p, speed = "classical", line }: { p: LeaguePlayer; speed?: Speed; line?: ReactNode }) =>
  // NM is this league's own title, which the plate only has to print.
  <Plate name={p.name} country={p.country} main={p.colors.main} accent={p.colors.accent} elo={p.ratings[speed]} title={p.title as Title} line={line ?? speed} />;
/** Energy with what it does to you. */
export const Energy = ({ value }: { value: number }) => <><span>{Math.round(value)}</span><Bar value={value} max={100} label={`${Math.round(value)} of 100`} /><small>{slower(value) >= 5 ? `${slower(value)}% slower to see things` : "Fresh"}</small></>;
export const Bar = ({ value, max = MAX_LEVEL, label }: { value: number; max?: number; label: string }) => <span className="c-bar" role="img" aria-label={label}><i style={{ width: `${Math.max(0, Math.min(100, (100 * value) / max))}%` }} /></span>;
export function SkillList({ levels, state }: { levels: Skills; state?: SkillState }) {
  return (
    <ul className="c-skills">{SKILLS.map((s) => {
      const n = levels[s], need = levelCost(n), have = state?.progress[s] ?? 0;
      return <li key={s}><span>{s}</span><Bar value={n} label={`${n} of ${MAX_LEVEL}`} /><b>{n}</b>{state && <small>{n >= MAX_LEVEL ? "As high as it goes" : <><i className="c-toward" aria-hidden="true"><i style={{ width: `${Math.min(100, (100 * have) / need)}%` }} /></i>{`${plural(Math.ceil(need - have), "point")} to ${n + 1}`}</>}</small>}</li>;
    })}</ul>
  );
}
export const Ovr = ({ value }: { value: number }) => <span className="c-ovr"><small>OVR</small><b>{value}</b></span>;
export const myOvr = (c: Career) => overall(c.data.skills.levels);
export function Ratings({ p }: { p: LeaguePlayer }) {
  const { career } = useCareer();
  return <div className="scout-ratings">{[...SPEEDS].reverse().map((s) => <div key={s}><small>{s}</small><b>{p.ratings[s]}</b><small className="c-plain">{ordinal(rankOf(career, p.id, s))} in the world</small></div>)}</div>;
}
export function Openings({ p }: { p: LeaguePlayer }) {
  const r = useMemo(() => repertoireOf({ id: p.id, style: p.style, title: p.title as Title }, p.ratings.classical), [p]);
  return <dl className="c-facts">{([["With White", r.white], ["Against 1.e4", r.e4], ["Against 1.d4", r.d4]] as const).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v.join(" · ") || "No fixed openings"}</dd></div>)}</dl>;
}
/** The person across the board: who they are, how they play, and what you know about them. */
export function OpponentCard({ id, speed }: { id: number; speed: Speed }) {
  const { career, go } = useCareer(), p = career.person(id);
  if (!p) return null;
  const scouted = career.data.scouted.includes(id), placement = career.data.phase === "placement";
  return (
    <div className="scout c-opponent">
      <div className="c-row"><PlayerPlate p={p} speed={speed} /><Ovr value={botOverall(p.ratings.classical)} /></div>
      <p><b>{p.style}.</b> {STYLE_TEXT[p.style]}.</p>
      {!placement && <SkillList levels={botSkills(p)} />}
      {!placement && <p>{record(career.world.league.headToHead[id])}. Your expected score: <b>{Math.round(100 * expectedScore(career.me.ratings[speed], p.ratings[speed]))}%</b></p>}
      {!placement && (scouted ? <Openings p={p} /> : career.days > 0 && <p>You have not scouted their openings. <button className="c-link" onClick={() => go({ at: "training" })}>Scout them</button></p>)}
    </div>
  );
}

// ---- Layout ----
export function Page({ title, note, wide = false, children }: { title: string; note?: ReactNode; wide?: boolean; children: ReactNode }) {
  const { back, view } = useCareer();
  return (
    <section className={`c-page menu-fade${wide ? " wide" : ""}`}>
      <header className="c-page-head">{view.at !== "home" && <button className="menu-back" onClick={back}>← Back</button>}<h2>{title}</h2>{note && <p>{note}</p>}</header>
      {children}
    </section>
  );
}
export const Card = ({ title, children, className = "" }: { title?: ReactNode; children: ReactNode; className?: string }) => <section className={`c-card ${className}`}>{title && <h3>{title}</h3>}{children}</section>;
export function Tabs<T extends string>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: readonly (readonly [T, string])[]; label: string }) {
  return <div className="wrap" role="group" aria-label={label}>{items.map(([v, text]) => <button key={v} className={`chip-btn${v === value ? " on" : ""}`} aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>)}</div>;
}
/** A wide table scrolls inside its own box, never the page. */
export const Scroll = ({ label, children }: { label: string; children: ReactNode }) => <div className="c-scroll" tabIndex={0} role="region" aria-label={label}>{children}</div>;
export const Score = ({ score }: { score: number }) => <b className={`res res-${score * 2}`} aria-label={score === 1 ? "Won" : score === 0 ? "Lost" : "Drew"}>{score === 1 ? "W" : score === 0 ? "L" : "D"}</b>;
/** Asks once more before something that cannot be undone. */
export function Confirm({ label, ask, yes, onYes, className = "pill", disabled = false }: { label: string; ask: ReactNode; yes: string; onYes: () => void; className?: string; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button className={className} disabled={disabled} onClick={() => setOpen(true)}>{label}</button>;
  return <div className="c-confirm" role="group" aria-label={label}><span>{ask}</span><button autoFocus className="btn btn-fold" disabled={disabled} onClick={() => { setOpen(false); onYes(); }}>{yes}</button><button className="btn btn-dark" onClick={() => setOpen(false)}>Cancel</button></div>;
}

// ---- Doing things ----
/** Changes the career, showing that it is working and what went wrong. A week can take a moment, so the screen is drawn first. */
export function useDo() {
  const { act } = useCareer(), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const run = <T,>(change: (c: Career) => T, then?: (result: T) => void) => {
    if (busy) return;
    setBusy(true); setError(null);
    setTimeout(() => {
      try { const out = act(change); setBusy(false); then?.(out); } catch (e) { setBusy(false); setError(e instanceof Error ? e.message : String(e)); }
    }, 30);
  };
  return { run, busy, problem: error && <p className="note bad" role="alert">{error}</p> };
}
/** The end of the week, with a warning if training days would be lost. */
export function EndWeek({ main = false }: { main?: boolean }) {
  const { career, go } = useCareer(), { run, busy, problem } = useDo(), { days } = career;
  const semifinal = optionsNow(career).some((o) => o.entry.part === "finals" && o.eligible.ok), end = () => run((c) => c.advance(), () => go({ at: "home" }));
  const cls = main ? "menu-big-button small" : "btn btn-gold";
  if (semifinal) return <p className="c-muted">Play your Speed Chess semifinal before the week ends.</p>;
  return <div className="c-end">{days > 0
    ? <Confirm className={cls} label={busy ? "Playing the week…" : "End the week"} disabled={busy} ask={`You still have ${plural(days, "training day")}. Unused days are lost, and each could raise your skills or bring back energy.`} yes="End it anyway" onYes={end} />
    : <button className={cls} disabled={busy} onClick={end}>{busy ? "Playing the week…" : "End the week"}</button>}{problem}</div>;
}
