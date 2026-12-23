/** This week's events, the weeks ahead, and the road to the World Championship. */
import { useState } from "react";
import type { Option } from "../../career/career";
import { circuitStandings, cycleYear, nextCandidates } from "../../career/cycle";
import { USER } from "../../tournament/types";
import { agendaOf, Card, canEnter, Confirm, dateText, EndWeek, money, optionsNow, Page, Person, plural, tcText, useDo } from "./career-parts";
import { useCareer } from "./context";
import { Champions } from "./Rankings";

const FORMATS = { swiss: "Swiss", roundRobin: "Round robin", doubleRoundRobin: "Double round robin", knockout: "Knockout", match: "Match", timedKnockout: "Knockout of timed matches", teamSwiss: "Swiss for teams" };
function format({ listing: { spec, fieldSize } }: Option) {
  const rounds = spec.rounds ?? (spec.format === "roundRobin" ? fieldSize - 1 : spec.format === "doubleRoundRobin" ? 2 * (fieldSize - 1) : 0);
  return `${FORMATS[spec.format]}${rounds ? `, ${rounds} rounds` : spec.format === "match" ? ` over ${spec.games} games` : ""}`;
}
const invited = (o: Option) => o.eligible.ok && o.listing.entry === "invitation" && !o.entry.part?.startsWith("finals");
function Decline({ o }: { o: Option }) {
  const { run, busy, problem } = useDo();
  return <><Confirm label="Decline" disabled={busy} ask={`Turn down the ${o.name} this year? You cannot change your mind.`} yes="Decline it" onYes={() => run((c) => c.decline(o.entry.event))} />{problem}</>;
}
function EventCard({ o }: { o: Option }) {
  const { career, go } = useCareer(), { run, busy, problem } = useDo(), [section, setSection] = useState(o.sections.at(-1)?.index ?? 0);
  const { spec, prizes } = o.listing, first = o.sections.find((s) => s.index === section)?.first ?? prizes[0] ?? 0, quick = career.data.person.quick, norms = spec.norms && section === 0 && career.me.title !== "GM";
  const enter = () => run((c) => { c.enter(o.entry.key, o.sections.length ? section : undefined); return c.data.phase === "event" ? null : c.data.results[0] ?? null; }, (s) => go(s ? { at: "summary", summary: s } : { at: "event" }));
  return (
    <article className={`c-card c-event${canEnter(o) ? "" : " shut"}`}>
      <h3>{o.name}{o.entry.part === "finals" ? ": semifinals and final" : ""}</h3>
      <p className={o.eligible.ok ? "c-ok" : "c-no"}>{o.eligible.ok ? `${invited(o) ? "You have a place: " : ""}${o.eligible.reason}` : `You cannot enter. ${o.eligible.reason}.`}</p>
      <dl className="c-facts">
        <div><dt>Format</dt><dd>{format(o)}</dd></div>
        <div><dt>Time</dt><dd>{spec.segments ? spec.segments.map((s) => s.tc).join(", then ") : `${tcText(spec.tc, quick)}${spec.prelude ? `, after a ${spec.prelude.tc} blitz section` : ""}`}</dd></div>
        <div><dt>Entry</dt><dd>{o.fee ? money(o.fee) : "Free"}</dd></div>
        <div><dt>First prize</dt><dd>{first ? money(first) : spec.id === "speedQualifier" ? "Top eight reach the Speed Chess Championship" : "Medals"}</dd></div>
        <div><dt>Takes</dt><dd>{plural(Math.max(1, o.entry.weeks), "week")}, with {plural(Math.min(o.days, career.data.daysLeft), "day")} left to train</dd></div>
        {norms && <div><dt>Norms</dt><dd>Title norms are possible</dd></div>}
      </dl>
      {o.eligible.ok && o.sections.length > 0 && <div className="field"><span>Section</span><div className="wrap" role="group" aria-label="Section">{o.sections.map((s) => <button key={s.index} className={`chip-btn${s.index === section ? " on" : ""}`} aria-pressed={s.index === section} onClick={() => setSection(s.index)}>{s.name}</button>)}</div>{o.sections.length > 1 && <small className="c-muted">The higher section has tougher games and more rating to gain.</small>}</div>}
      {o.eligible.ok && !o.affordable && <p className="c-no">You cannot afford the entry fee.</p>}
      {canEnter(o) && <div className="wrap"><button className="btn btn-gold" disabled={busy} onClick={enter}>{busy ? "Entering…" : invited(o) ? "Accept and play" : o.fee ? `Enter for ${money(o.fee)}` : "Enter"}</button>{invited(o) && <Decline o={o} />}</div>}
      {problem}
    </article>
  );
}
function Agenda() {
  const { career } = useCareer(), list = agendaOf(career), year = career.world.year;
  return <ul className="c-list">{list.map((o) => {
    // Next year's invitations go out in January, so nothing can be said about them yet.
    const later = o.entry.year !== year && o.listing.entry === "invitation";
    return <li key={o.entry.key} className="c-agenda"><small>{dateText(o.entry)}</small><b>{o.name}{o.entry.part === "finals" ? ", finals" : ""}</b><span className={later ? "c-muted" : o.eligible.ok ? "c-ok" : "c-no"}>{later ? "Invitations go out in January" : `${o.eligible.ok ? "" : "Not yet: "}${o.eligible.reason}`}</span>{!later && invited(o) && <Decline o={o} />}</li>;
  })}</ul>;
}
function Cycle() {
  const { career } = useCareer(), { world } = career, year = nextCandidates(world), circuit = circuitStandings(world, world.year), mine = circuit.findIndex((c) => c.id === USER);
  return <>
    <Card title="World Championship"><p>{world.year} is year {cycleYear(world.year)} of the two-year cycle. The next Candidates is in {year}, and its winner plays the champion.</p><Champions />
      {world.challenger !== null && <p className="c-row">Challenger: <Person id={world.challenger} /></p>}</Card>
    <Card title={`${year} Candidates: ${world.candidates.length} of 8 places decided`}>{world.candidates.length ? <ul className="c-list">{world.candidates.map((q) => <li key={q.id} className="c-line"><Person id={q.id} elo={career.person(q.id)?.ratings.classical} /><small>{q.route}</small></li>)}</ul> : <p className="c-muted">Nobody has qualified yet. Places come from the World Cup (3), the Grand Swiss (2), the Circuit (2) and the rating list (1).</p>}</Card>
    <Card title={`${world.year} Circuit`}>{circuit.length ? <ol className="c-list">{circuit.map((c, i) => ({ c, i })).filter(({ i }) => i < 8 || i === mine).map(({ c, i }) => <li key={c.id} className={`c-line${c.id === USER ? " me" : ""}`}><b>{i + 1}</b><Person id={c.id} /><b>{c.points}</b></li>)}</ol> : <p className="c-muted">No points yet this year. Strong events give points for the top eight places, and your best five count.</p>}</Card>
  </>;
}
export function Calendar() {
  const { career, go } = useCareer(), d = career.data, options = [...optionsNow(career)].sort((a, b) => Number(canEnter(b)) - Number(canEnter(a)));
  return (
    <Page title="Calendar" note={dateText(career.world)} wide>
      {d.phase === "event" ? <Card><p>You are playing the {d.active?.state.spec.name}.</p><button className="btn btn-gold" onClick={() => go({ at: "event" })}>Go to your event</button></Card>
        : <Card className="c-next"><p>{options.some(canEnter) ? "Enter an event, train, or leave the week free." : "There is nothing left to enter this week."} {career.days ? `${plural(career.days, "training day")} left.` : ""}</p><div className="wrap">{career.days > 0 && <button className="pill" onClick={() => go({ at: "training" })}>Train</button>}<EndWeek /></div></Card>}
      {options.length > 0 && <><h3 className="c-sub">This week</h3><div className="c-cols">{options.map((o) => <EventCard key={o.entry.key} o={o} />)}</div></>}
      <div className="c-cols"><Card title="Coming up"><Agenda /></Card><div className="c-stack"><Cycle /></div></div>
    </Page>
  );
}
