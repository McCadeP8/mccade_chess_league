/** The end of a career, a look back, and the next generation. */
import { useState } from "react";
import type { Person as NewPerson, StoredGame } from "../../career/career";
import { bestGames } from "../../career/legacy";
import { SPEEDS } from "../../players/pool";
import { cap, Card, Confirm, flag, ordinal, Page, Person, record, shortDate, TITLE_WORDS, useDo } from "./career-parts";
import { useCareer } from "./context";
import { GameRows } from "./Games";
import { NewCareer } from "./Slots";

export function Retire({ onSuccessor }: { onSuccessor: (p: NewPerson) => void }) {
  const { career, go, exit } = useCareer(), d = career.data, { run, busy, problem } = useDo(), [next, setNext] = useState(false), s = d.summary;
  if (d.phase !== "retired") return (
    <Page title="Retire">
      <p>Your career ends here, and you get a summary of it and a place in the Hall of Fame. Your character stays in the league, playing at their final rating. You can then start a new career in the same world and meet them across the board.</p>
      {d.phase !== "week" ? <p className="c-no">Finish what you are playing first.</p> : <Confirm className="btn btn-fold" label="Retire" disabled={busy} ask={`End ${d.person.name}'s career? This cannot be undone.`} yes="Yes, retire" onYes={() => run((c) => c.retire(), () => go({ at: "retire" }))} />}{problem}
    </Page>
  );
  if (!s) return null;
  if (next) return <div className="c-center"><NewCareer note={`You join the same league in ${career.world.year}. ${s.name} is still playing in it.`} onBack={() => setNext(false)} onStart={onSuccessor} /></div>;
  return (
    <Page title={s.name} note={`${s.country}, retired at ${s.age}. ${s.from} to ${s.to}.`} wide>
      <Card className="c-next"><p className="c-place">{s.title ? TITLE_WORDS[s.title] : "Career complete"}<small>{flag(s.country)}</small></p>
        <dl className="c-stats"><div><dt>Started at</dt><dd>{s.startElo}</dd></div><div><dt>Highest rating</dt><dd>{s.peakElo}</dd></div><div><dt>Finished at</dt><dd>{s.finalElo}</dd></div></dl>
        <div className="wrap"><button className="menu-big-button small" onClick={() => setNext(true)}>New career in this world</button><button className="pill" onClick={() => go({ at: "hall" })}>Hall of Fame</button><button className="pill" onClick={exit}>Main menu</button></div></Card>
      <div className="c-cols">
        <Card title="Titles and records">{s.titles.length + s.records.length + s.reigns.length ? <ul className="c-list">{s.reigns.map((r, i) => <li key={`r${i}`}><b>World Champion, {r.speed}</b>, {r.from} to {r.to ?? "the end"}</li>)}{s.titles.map((t) => <li key={t.title}>{t.title && TITLE_WORDS[t.title]}, {shortDate(t)}</li>)}{s.records.map((r) => <li key={r}>{r}</li>)}</ul> : <p className="c-muted">No titles this time.</p>}</Card>
        <Card title="Games"><dl className="c-facts">{[...SPEEDS].reverse().map((x) => <div key={x}><dt>{cap(x)}</dt><dd>{record(s.results[x])}</dd></div>)}</dl></Card>
        <Card title="Trophies">{s.trophies.length ? <ul className="c-list">{s.trophies.map((t) => <li key={t.event + (t.section ?? "")}><b>{t.name}{t.section ? `: ${t.section}` : ""}</b><small> {t.places.flatMap((y, i) => (y.length ? [`${ordinal(i + 1)} in ${y.join(", ")}`] : [])).join(" · ")}</small></li>)}</ul> : <p className="c-muted">None.</p>}</Card>
        {s.rivals.length > 0 && <Card title="Rivals"><ul className="c-list">{s.rivals.map((r) => <li key={r.id}><Person id={r.id} known={{ name: r.name, country: "" }} /><small>{record(r.record)}</small></li>)}</ul></Card>}
        {s.best.length > 0 && <Card title="Best wins" className="c-span"><GameRows games={bestGames(d.games) as StoredGame[]} /></Card>}
      </div>
    </Page>
  );
}
