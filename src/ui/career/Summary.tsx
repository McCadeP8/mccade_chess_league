/** The end of an event: your place, what you earned, and a proper moment when it is a big one. */
import type { ReactNode } from "react";
import type { EventSummary } from "../../career/career";
import { SPEEDS } from "../../players/pool";
import { boardMedals, teams } from "../../tournament/event";
import { USER } from "../../tournament/types";
import { canEnter, cap, Card, dateText, money, optionsNow, ordinal, Page, Person, points, signed, TITLE_WORDS } from "./career-parts";
import { EventTables } from "./career-event";
import { useCareer } from "./context";
import { GameRows } from "./Games";

const Moment = ({ badge, title, children, grand = false }: { badge: string; title: string; children: ReactNode; grand?: boolean }) => <div className={`c-moment${grand ? " grand" : ""}`}><span className="c-moment-badge" aria-hidden="true">{badge}</span><h3>{title}</h3><p>{children}</p></div>;
const CROWNS: Record<string, string> = { "world-championship": "World Champion", "world-rapid": "World Rapid Champion", "world-blitz": "World Blitz Champion" };

export function Summary({ summary: s }: { summary: EventSummary }) {
  const { career, go } = useCareer(), { world, data: d } = career, name = d.person.name, team = s.event === "olympiad", latest = d.results[0]?.name === s.name && d.results[0]?.year === s.year && d.results[0]?.week === s.week;
  // The Speed Chess goes on in February without you, so its result is not known yet.
  const open = s.event === "speed-chess" && s.week > 26, crown = !team && s.winner === USER ? CROWNS[s.event] : undefined, triple = world.tripleCrowns.some((t) => t.id === USER && t.year === s.year && t.week === s.week);
  const medal = team && s.state ? boardMedals(s.state).flatMap((b, i) => { const at = b.findIndex((p) => p.id === USER); return at < 0 ? [] : [{ board: i, at }]; })[0] : undefined;
  const mine = d.games.filter((g) => g.event === s.event && g.year === s.year && g.week === s.week), blitz = latest && s.event === "world-rapid" && optionsNow(career).some((o) => o.entry.event === "world-blitz" && canEnter(o));
  return (
    <Page title={s.name} note={dateText(s)} wide>
      {crown && <Moment grand badge="♔" title={`${name}, ${crown}`}>{s.event === "world-championship" ? "You have beaten the best there is. The crown is yours until someone takes it from you." : "The title is yours until next December."}</Moment>}
      {triple && <Moment grand badge="♛" title="The triple crown">You hold the classical, rapid and blitz titles at the same time.</Moment>}
      {s.titles.map((t) => t && <Moment key={t} grand={t === "GM"} badge={t} title={`${name}, ${TITLE_WORDS[t]}`}>{t === "NM" ? "You have reached 2200. The title is yours for life." : "The norms are made and the rating is reached. The title is yours for life."}</Moment>)}
      {s.norm && <Moment badge="★" title={`${s.norm.title} norm`}>A performance of {s.norm.performance} over {s.norm.games} games.</Moment>}
      {medal && <Moment badge="♗" title={`${["Gold", "Silver", "Bronze"][medal.at]} medal`}>{medal.board === 4 ? "For your result as the reserve" : `For your result on board ${medal.board + 1}`}</Moment>}
      <Card className="c-next">
        <p className="c-place">{s.place === 1 ? (team ? "Your team won!" : "You won!") : `${ordinal(s.place)} place`}<small>of {s.of}{team ? " teams" : ""}</small></p>
        <dl className="c-stats">
          <div><dt>{team ? "Your score" : s.event === "world-cup" || s.event === "speed-chess" ? "Matches won" : "Score"}</dt><dd>{points(s.score)}{s.event !== "world-cup" && s.event !== "speed-chess" && s.event !== "norway" && <small> of {s.games}</small>}</dd></div>
          {s.performance > 0 && <div><dt>Performance</dt><dd>{s.performance}</dd></div>}
          <div><dt>Prize</dt><dd>{s.prize ? money(s.prize) : "None"}</dd></div>
          {[...SPEEDS].reverse().filter((x) => s.change[x]).map((x) => <div key={x}><dt>{cap(x)} rating</dt><dd className={s.change[x] > 0 ? "up" : "down"}>{signed(s.change[x])}{latest && <small> to {career.person(USER)?.ratings[x]}</small>}</dd></div>)}
        </dl>
        {s.notes.length > 0 && <p className="c-muted">{s.notes.join(". ")}.</p>}
        <div className="wrap">
          {blitz ? <button className="menu-big-button small" onClick={() => go({ at: "calendar" })}>On to the World Blitz</button> : <button className="menu-big-button small" onClick={() => go({ at: "home" })}>Continue</button>}
          {latest && d.canReview && career.days > 0 && <button className="pill" onClick={() => go({ at: "training" })}>Go over a game with an opponent</button>}
        </div>
      </Card>
      {open ? <p className="c-muted">The semifinals and the final are played live in February.</p>
        : s.state ? <Card title="Final standings">{team && s.top[0] && <p>{s.top[0].name} win with {teams(s.state)[s.top[0].id]?.members[0]?.name} on board one.</p>}<EventTables state={s.state} /></Card>
        : <Card title="Final standings"><ol className="c-list">{s.top.map((t, i) => <li key={t.id} className="c-line"><b>{i + 1}</b>{team ? <span>{t.name}</span> : <Person id={t.id} />}<b>{points(t.score)}</b></li>)}</ol></Card>}
      {mine.length > 0 && <Card title="Your games"><GameRows games={mine} /></Card>}
    </Page>
  );
}
