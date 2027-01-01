/** Where a career is run from: how you are doing, and what comes next. */
import { stageOf } from "../../career/career";
import { adviseDay, climb } from "../../career/coaching";
import { ageIn } from "../../career/league";
import { PLACEMENT_GAMES } from "../../career/placement";
import type { Activity } from "../../career/skills";
import { finished } from "../../tournament/event";
import { soloStrength } from "../../insight/solo";
import { Bar, canEnter, Card, dateText, EndWeek, Energy, money, myOvr, OpponentCard, optionsNow, ordinal, Ovr, Page, Person, PlayerPlate, plural, rankOf, record, Score, SkillList, tcText, useUnfinished } from "./career-parts";
import { useCareer } from "./context";
import { NewsRows } from "./News";

function Placement() {
  const { career, go } = useCareer(), d = career.data, turn = career.turn(), left = useUnfinished(), done = d.placement.filter((p) => p.score !== null);
  if (turn?.kind !== "game") return null;
  return (
    <Page title="Placement games" note="Five games to find your level. There is no help from the move list, signals or arrows.">
      <Card title={`Game ${d.placement.length} of ${PLACEMENT_GAMES}`}>
        <OpponentCard id={turn.opponent} speed="rapid" />
        <p>You have the {turn.color === "w" ? "white" : "black"} pieces. {tcText(turn.tc)}: 15 minutes each, and 10 seconds more for every move.</p>
        <button className="menu-big-button small" onClick={() => go({ at: "play" })}>{left ? "Continue your game" : "Play"}</button>
      </Card>
      {done.length > 0 && <Card title="So far"><ul className="c-list">{done.map((p, i) => <li key={i} className="c-line"><Score score={p.score!} /><Person id={p.opponent} elo={p.elo} /></li>)}</ul></Card>}
    </Page>
  );
}

const ADVICE: Record<Activity, string> = { puzzles: "Solve your missed positions", drill: "Do a clock drill", opening: "Study an opening", endgame: "Practise an endgame", famous: "Go through a famous game", review: "Go over your games with an opponent", fitness: "Get some exercise", scout: "Scout your next opponent", rest: "Take a day off" };
/** The big gold button: whatever makes sense next. */
function Next() {
  const { career, go } = useCareer(), d = career.data, turn = career.turn(), left = useUnfinished();
  if (d.phase === "event" && turn) {
    const who = turn.kind === "number" ? "" : `Against ${career.person(turn.opponent)?.name ?? "your opponent"}`;
    return <>
      <p className="c-next-text"><b>{d.active!.state.spec.name}</b><span>{turn.label}</span>{who && <span>{who}</span>}</p>
      <button className="menu-big-button small" onClick={() => go({ at: left ? "play" : "event" })}>{left ? "Continue your game" : turn.kind === "game" ? "Play your next game" : turn.kind === "bid" ? "Make your bid" : "Choose your number"}</button>
      {left && <button className="pill" onClick={() => go({ at: "event" })}>See the event</button>}
    </>;
  }
  const open = optionsNow(career).filter(canEnter);
  if (open.length) return <><p className="c-next-text"><b>{plural(open.length, "event")} you can enter this week</b><span>{open.map((o) => o.name).join(", ")}</span></p><button className="menu-big-button small" onClick={() => go({ at: "calendar" })}>Pick an event</button><EndWeek /></>;
  return <><p className="c-next-text"><b>Nothing left to enter this week</b><span>{career.days ? `You can still train for ${plural(career.days, "day")}.` : "On to the next one."}</span></p><EndWeek main /></>;
}

export function Home() {
  const { career, go } = useCareer(), d = career.data;
  if (d.phase === "placement") return <Placement />;
  const me = career.me, stage = stageOf(career), solo = soloStrength({ moves: d.solo.moves, total: d.solo.loss }), first = career.world.league.rival, rival = first === null ? undefined : career.person(first), tip = adviseDay(career), way = climb(career);
  const held = d.held && !finished(d.held.state), days = career.days, event = d.phase === "event";
  return (
    <Page title="Home" note={dateText(career.world)}>
      <div className="c-top">
        <PlayerPlate p={me} line={`${ordinal(rankOf(career, me.id))} in the world`} />
        <dl className="c-stats">
          <div><dt>Career rating</dt><dd>{me.ratings.classical}</dd></div>
          <div><dt>Solo strength</dt><dd>{solo ?? <small>After a few games</small>}</dd></div>
          <div><dt>Money</dt><dd>{money(d.money)}</dd></div>
          <div><dt>Energy</dt><dd><Energy value={d.energy} /></dd></div>
          <div><dt>{event ? "Rest days left" : "Training days left"}</dt><dd>{days}</dd></div>
        </dl>
      </div>
      <Card className="c-next"><Next />{held && <p className="c-muted">You are in the Speed Chess semifinals, played live in February, week 6.</p>}</Card>
      <nav className="c-choices" aria-label="What to do">
        <button className="main-menu-item" onClick={() => go({ at: event ? "event" : "calendar" })}><span className="main-menu-icon" aria-hidden="true">♞</span><span className="main-menu-label">Play</span><span className="main-menu-detail">{event ? "Your event" : "This week's events"}</span></button>
        <button className="main-menu-item" onClick={() => go({ at: "training" })}><span className="main-menu-icon" aria-hidden="true">♜</span><span className="main-menu-label">Train</span><span className="main-menu-detail">{days ? `${plural(days, "day")} left` : "No days left"}</span></button>
        <button className="main-menu-item" disabled={!d.games.length} onClick={() => go({ at: "games" })}><span className="main-menu-icon" aria-hidden="true">♛</span><span className="main-menu-label">Review</span><span className="main-menu-detail">Look back at a game</span></button>
      </nav>
      {tip && <section className="c-advice" aria-label="Your coach"><span aria-hidden="true">♝</span><p><b>{ADVICE[tip.activity]}.</b> {tip.why}.</p><button className="pill" onClick={() => go({ at: "training" })}>Train</button></section>}
      <div className="c-cols">
        <Card title={`The climb: stage ${stage.n} of 9`}><p className="c-big">{stage.name}</p><p>{stage.goal}.</p>{way && <p className="c-toward-next"><Bar value={way.part} max={1} label={`${Math.round(way.part * 100)}% of the way`} /><small>{way.left} rating points to the next stage, at {way.next}</small></p>}<div className="c-steps" aria-hidden="true">{Array.from({ length: 9 }, (_, i) => <i key={i} className={i < stage.n ? "on" : ""} />)}</div></Card>
        {rival && <Card title="Your rival"><Person id={rival.id} elo={rival.ratings.classical} /><p>{ageIn(rival, career.world.year)} years old, {rival.ratings.classical === me.ratings.classical ? "level with you" : `${Math.abs(rival.ratings.classical - me.ratings.classical)} points ${rival.ratings.classical > me.ratings.classical ? "ahead of" : "behind"} you`}.</p><p className="c-muted">{record(career.world.league.headToHead[rival.id])}.</p></Card>}
        <Card title={<>Your skills <Ovr value={myOvr(career)} /></>}><SkillList levels={d.skills.levels} state={d.skills} /><button className="pill" onClick={() => go({ at: "guide" })}>What each skill does</button></Card>
        <Card title="News">{d.news.length ? <NewsRows news={d.news.slice(0, 6)} /> : <p className="c-muted">Nothing yet.</p>}<button className="pill" onClick={() => go({ at: "news" })}>All news</button></Card>
      </div>
    </Page>
  );
}
