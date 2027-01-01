/** How a career works, with your own numbers: the circle of playing and training, every skill, energy, money, rating and solo strength. */
import { stageOf } from "../../career/career";
import { adviseDay, climb, coachQuiet, nextMark, SKILL_GUIDE, slower } from "../../career/coaching";
import { COACH_COST, GAME_ENERGY, levelCost, MAX_LEVEL, restEnergy, roundEnergy, weekEnergy } from "../../career/skills";
import { Bar, Card, money, Page, plural } from "./career-parts";
import { useCareer } from "./context";

const LOOP: readonly (readonly [string, string, string])[] = [
  ["♞", "Play", "Events on the calendar, one a week"], ["♟", "Mistakes", "Moves you got wrong become puzzles"], ["♜", "Train", "Six days a week to work on them"],
  ["♝", "Skills", "You see danger and chances sooner"], ["♛", "Rating", "You win more and climb"], ["♚", "Events", "Bigger ones open up"],
];
const num = (n: number) => n.toFixed(1).replace(/\.0$/, "");

export function Guide() {
  const { career, go, act } = useCareer(), d = career.data, lv = d.skills.levels, stage = stageOf(career), way = climb(career), tip = adviseDay(career), { age } = career, solo = career.soloStrength, stamina = lv.Stamina, quiet = !!d.coach?.off;
  return (
    <Page title="How your career works" note="Everything here uses your own numbers as they are today.">
      <ol className="c-loop" aria-label="The circle of a career">{LOOP.map(([icon, name, text]) => <li key={name}><span aria-hidden="true">{icon}</span><b>{name}</b><small>{text}</small></li>)}</ol>
      <div className="c-cols">
        <Card title="Why train">
          <p>Your skills decide how soon the game helps you. Training is the fastest way to raise them: a game brings up to about 40 points, and a week has six days worth up to 15 points each, or 30 for a day of puzzles.</p>
          {tip ? <p className="note"><b>Today:</b> {tip.why}.</p> : <p className="c-muted">You have no training days left this week.</p>}
          <button className="pill" onClick={() => go({ at: "training" })}>Go to training</button>
        </Card>
        <Card title="Where you are going">
          <p>Stage {stage.n} of 9: <b>{stage.name}</b>. {stage.goal}.</p>
          {way && <p className="c-toward-next"><Bar value={way.part} max={1} label={`${Math.round(way.part * 100)}% of the way`} /><small>{way.left} rating points to the next stage, at {way.next}</small></p>}
          <p>Your career rating is your <b>classical</b> rating. It changes at the end of a rated event, and it decides which events let you in. Rapid and blitz have ratings of their own.</p>
          <button className="pill" onClick={() => go({ at: "calendar" })}>This week's events</button>
        </Card>
        <Card title="What each skill does" className="c-span">
          <p className="c-muted">The times are for a middling position in a 15+10 game when you are fresh. Longer games stretch them, shorter ones shrink them.</p>
          <div className="c-guide">{SKILL_GUIDE.map((g) => {
            const n = lv[g.skill], to = nextMark(n), need = Math.ceil(levelCost(n) - d.skills.progress[g.skill]);
            return (
              <section key={g.skill}>
                <h4>{g.skill} <b>{n}</b></h4>
                <p>{g.does}</p>
                <dl><dt>{g.measure}</dt><dd><b>{g.at(n)}</b> now{to > n && <>, <b>{g.at(to)}</b> at {to}</>}</dd></dl>
                <p className="c-grows"><b>Grows with:</b> {g.grows}.{n < MAX_LEVEL && ` ${plural(need, "point")} to ${n + 1}.`}</p>
              </section>
            );
          })}</div>
        </Card>
        <Card title="Energy">
          <p>You have <b>{Math.round(d.energy)}</b> of 100{slower(d.energy) ? `, so you see things ${slower(d.energy)}% slower than when you are fresh` : ", so you are as sharp as you can be"}. At zero it would be 50%.</p>
          <dl className="c-facts">
            {(["classical", "rapid", "blitz"] as const).map((s) => <div key={s}><dt>A {s} game</dt><dd>−{num(roundEnergy(stamina, s))}<small>of {GAME_ENERGY[s]} without Stamina</small></dd></div>)}
            <div><dt>A training day</dt><dd>−3<small>exercise −5, scouting nothing</small></dd></div>
            <div><dt>A day of rest</dt><dd>+{restEnergy(age)}</dd></div><div><dt>Each new week</dt><dd>+{weekEnergy(age)}</dd></div>
          </dl>
        </Card>
        <Card title="Money">
          <p>You have <b>{money(d.money)}</b>. It comes from prizes, and it does two things.</p>
          <dl className="c-facts"><div><dt>Entry fees</dt><dd>$40 to $250 for opens, up to $500 for title events</dd></div><div><dt>A trainer for a day</dt><dd>{money(COACH_COST)}, and every point you earn that day counts double</dd></div></dl>
          <p>Club nights are free and pay a little. Later, invitations to the top events cost nothing and pay best.</p>
        </Card>
        <Card title="Solo strength" className="c-span">
          <p>{solo ? <>Yours is <b>{solo}</b>, beside a career rating of {career.me.ratings.classical}.</> : "Yours appears once you have made 30 moves that count."} It is how strong you are <b>without any help</b>: your rating is you and your skills together, solo strength is only you.</p>
          <p>It looks at moves you made before anything had been crossed out or signalled, apart from obvious blunders. Known opening moves are left out, and so are positions already won or lost. It takes how much worse each one was than the best move, on average, and finds the rating of players who lose the same amount. Recent games count most. Losing about half a pawn a move is near 1700, a third of a pawn near 2100. It is good to about 100 points.</p>
          <p>It changes nothing in the game. It is there to show whether <b>you</b> are getting better at chess.</p>
        </Card>
      </div>
      <div className="c-row"><button className="pill" onClick={() => act((c) => coachQuiet(c, !quiet))}>{quiet ? "Let the coach speak between games" : "Stop the coach's messages between games"}</button></div>
    </Page>
  );
}
