/** Your own page: skills, titles, trophies, and your rating beside your strength without help. */
import { bestGames } from "../../career/legacy";
import { rivals } from "../../career/league";
import { NORM_GAMES } from "../../career/norms";
import { SPEEDS } from "../../players/pool";
import { USER } from "../../tournament/types";
import { SoloChart } from "./career-chart";
import { cap, Card, dateText, money, myOvr, ordinal, Ovr, Page, Person, PlayerPlate, plural, points, rankOf, Ratings, record, shortDate, signed, SkillList, TITLE_WORDS } from "./career-parts";
import { useCareer } from "./context";
import { GameRows } from "./Games";
import { Trophies } from "./PlayerPage";

export function MyPage() {
  const { career, go } = useCareer(), d = career.data, me = career.me, best = bestGames(d.games, 1)[0], met = rivals(career.world.league);
  const covered = (t: "IM" | "GM") => d.norms.filter((n) => n.title === t || n.title === "GM").reduce((s, n) => s + n.games, 0);
  const wins = d.results.filter((r) => r.place === 1).length;
  return (
    <Page title="Your page" note={`${me.country}, ${career.age} years old. Your career began in ${shortDate(d.began)}.`}>
      <div className="c-row"><PlayerPlate p={me} line={`${ordinal(rankOf(career, USER))} in the world`} /><Ovr value={myOvr(career)} /><button className="btn btn-gold" onClick={() => go({ at: "stats" })}>All your stats</button></div>
      <Ratings p={me} />
      <div className="c-cols">
        <Card title="Skills"><SkillList levels={d.skills.levels} state={d.skills} /><div className="wrap"><button className="pill" onClick={() => go({ at: "training" })}>Train</button><button className="pill" onClick={() => go({ at: "guide" })}>What each skill does</button></div></Card>
        <Card title="Titles and norms">
          {d.titles.length ? <ul className="c-list">{d.titles.map((t) => <li key={t.title}><b className="title">{t.title}</b>{t.title && TITLE_WORDS[t.title]}, {shortDate(t)}</li>)}</ul> : <p className="c-muted">No title yet. Reach 2200 in a tournament to become a National Master.</p>}
          {me.title !== "GM" && (["IM", "GM"] as const).filter((t) => t !== me.title).map((t) => <p key={t}>{TITLE_WORDS[t]}: rating {t === "IM" ? 2400 : 2500} {d.earnedElo >= (t === "IM" ? 2400 : 2500) ? "reached" : "to reach"}, and norms from {Math.min(NORM_GAMES, covered(t))} of the {NORM_GAMES} games needed.</p>)}
          {d.norms.length > 0 && <ul className="c-list">{d.norms.map((n, i) => <li key={i}><b>{n.title} norm</b> {n.event}, {n.year}<small> · {plural(n.games, "game")}, performance {n.performance}</small></li>)}</ul>}
        </Card>
        <Card title="Career rating and solo strength" className="c-span"><p className="c-muted">Your rating is you with your skills helping. Solo strength is how well you play before the game has shown you anything.</p><SoloChart history={d.soloHistory} /></Card>
        <Card title="Trophies"><Trophies career={career} id={USER} /></Card>
        <Card title="Records">
          <dl className="c-facts">
            <div><dt>Highest rating</dt><dd>{d.bestElo}</dd></div><div><dt>Starting rating</dt><dd>{d.startElo}</dd></div><div><dt>Events won</dt><dd>{wins} of {d.results.length}</dd></div><div><dt>Prize money</dt><dd>{money(d.results.reduce((s, r) => s + r.prize, 0))}</dd></div>
            {[...SPEEDS].reverse().map((s) => { const g = d.games.filter((x) => x.speed === s), n = (v: number) => g.filter((x) => x.score === v).length; return <div key={s}><dt>{cap(s)}</dt><dd>{record({ wins: n(1), draws: n(0.5), losses: n(0) })}</dd></div>; })}
          </dl>
          {best && <><h4>Best win</h4><GameRows games={d.games.filter((g) => g === best)} /></>}
        </Card>
        {met.length > 0 && <Card title="Rivals"><ul className="c-list">{met.slice(0, 6).map((r) => <li key={r.id}><Person id={r.id} elo={career.person(r.id)?.ratings.classical} /><small>{record(career.world.league.headToHead[r.id])}{r.first ? ". Joined your club on day one" : ""}</small></li>)}</ul></Card>}
        <Card title="Results" className="c-span">{d.results.length ? <ul className="c-list">{d.results.slice(0, 60).map((r, i) => <li key={i}><button className="c-news" onClick={() => go({ at: "summary", summary: r })}><b>{ordinal(r.place)}</b><span>{r.name}<small>{dateText(r)} · {points(r.score)} points · {signed(r.change.classical || r.change.rapid || r.change.blitz)} rating{r.prize ? ` · ${money(r.prize)}` : ""}{r.norm ? ` · ${r.norm.title} norm` : ""}</small></span></button></li>)}</ul> : <p className="c-muted">No events played yet.</p>}</Card>
      </div>
      <div className="wrap c-foot"><button className="pill" onClick={() => go({ at: "games" })}>All your games</button><button className="pill" onClick={() => go({ at: "book" })}>Opening book</button><button className="pill" onClick={() => go({ at: "hall" })}>Hall of Fame</button><button className="pill" onClick={() => go({ at: "retire" })}>Retire</button></div>
    </Page>
  );
}
