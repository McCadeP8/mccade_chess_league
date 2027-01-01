/** A quick game against anyone in the league. */
import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { openingName } from "../chess/openings";
import { ratingChange } from "../game/elo";
import type { Result, Session } from "../game/session";
import { controlLabel, timeControl } from "../game/timeControls";
import { playedInOpening } from "../insight/bag";
import { everySkill, startMs, type Thinker } from "../insight/thinker";
import { MAX_ELO, MIN_ELO, type Player } from "../players/pool";
import { Chess } from "chess.js";
import { clockNumbers } from "../career/stats";
import { engine } from "./engine";
import { lookAt, onLooks, reviewQuick } from "./quickLook";
import { addGame, addShift, loadBag, loadGames, saveBag, saveCurrent, scoutUser, type GameRecord, type GameSetup, type Options, type Profile, type SavedGame } from "./store";
import { Table } from "./Table";
import { spanText } from "./ThinkPanel";
import type { Look } from "./themes";
export { engine };
/** A dead level endgame need not be played out to move 100. */
const EXTRA = { botOffersDraws: true };

export function GameScreen({ setup, player, elo, profile, look, options, onProfile, onAgain, onExit, onLook, onReview }: {
  setup: GameSetup | SavedGame; player: Player; elo: number; profile: Profile; look: Look; options: Options;
  onProfile: (p: Profile) => void; onAgain: (s: GameSetup) => void; onExit: () => void; onLook: () => void; onReview: (g: GameRecord) => void;
}) {
  const tc = timeControl(setup.tc), { color, insight } = setup, rated = setup.rated && !insight;
  const startElo = useRef(profile.ratings[tc.speed]).current;
  const past = useMemo(loadGames, []);
  const saved = "moves" in setup ? setup : undefined;
  const seed = useMemo(() => setup.seed ?? Math.floor(Math.random() * 2 ** 31), []);
  const base: GameSetup = { opponentId: player.id, tc: tc.id, color, rated, ...(insight ? { insight, seed } : {}) };
  const think = useMemo(() => (insight ? { skills: everySkill(insight), seed } : undefined), []);
  const [bag, setBag] = useState(loadBag);
  const [outcome, setOutcome] = useState<{ result: Result; change: number; game: GameRecord } | null>(null);
  const review = useSyncExternalStore(onLooks, () => (outcome ? lookAt(outcome.game.date)?.review : undefined), () => undefined);

  const end = (result: Result, session: Session, thinker: Thinker | null) => {
    const played = past.filter((g) => g.rated && g.speed === tc.speed).length;
    const change = rated ? ratingChange(startElo, elo, result.score, played) : 0, rating = Math.max(100, startElo + change);
    if (rated) {
      onProfile({ ...profile, ratings: { ...profile.ratings, [tc.speed]: rating } });
      const theirs = ratingChange(elo, startElo, (1 - result.score) as 0 | 0.5 | 1, 100);
      addShift(player.id, tc.speed, Math.min(MAX_ELO, Math.max(MIN_ELO, elo + theirs)) - elo);
    }
    const moves = session.history.map((m) => m.san);
    const date = new Date().toISOString(), clock = clockNumbers(session.times, moves);
    const game: GameRecord = { date, opponentId: player.id, opponent: player.name, opponentElo: elo, speed: tc.speed, tc: tc.id, color, score: result.score, how: result.how, opening: openingName(moves), moves, rated, change, rating, ...(clock && { clock }) };
    addGame(game);
    saveCurrent(null);
    setOutcome({ result, change, game });
    reviewQuick(game, { times: session.times, ...(thinker ? { insight: { ...thinker.setup, startMs: startMs(session), budgetMinutes: thinker.budget, elo: startElo }, known: thinker.analyses } : {}) });
  };
  const lines = review && [
    ...review.found.slice(0, 1).map((f) => `Found it yourself: ${f.text}.`),
    ...(review.clock.wastedMs >= 1000 ? [`You kept thinking for ${spanText(review.clock.wastedMs)} after the last useful thing had appeared.`] : []),
    ...review.bag.corrections.slice(0, 2).map((c) => `In the opening, ${c.correct} is better than ${c.played}. Its arrow will be there next time.`),
  ];
  return <Table player={player} them={{ name: player.name, country: player.country, main: player.colors.main, accent: player.colors.accent, elo, title: player.title }} me={{ name: profile.name, country: profile.country, main: profile.main, accent: profile.accent, elo: startElo, title: "" }}
    tc={tc} color={color} saved={saved} prep={useMemo(() => scoutUser(past, color), [])} think={think} bag={bag} extra={EXTRA} look={look} options={options} onExit={onExit} onLook={onLook}
    subtitle={`${tc.speed[0]!.toUpperCase() + tc.speed.slice(1)} ${controlLabel(tc)} · ${insight ? `Insight, skill ${insight}` : rated ? "Rated" : "Casual"}`}
    notes={elo >= 1800 && past.some((g) => g.color === color) ? [`${player.name.split(" ")[0]} has studied your past games as ${color === "w" ? "White" : "Black"}.`] : []}
    onSave={(s) => saveCurrent({ ...base, ...s })} onEnd={end}
    onMoved={(m, analysis) => { if (think) { const next = playedInOpening(loadBag(), new Chess(m.before), m.san, analysis, { elo: startElo }).bag; saveBag(next); setBag(next); } }}
    card={(hide) => outcome && (
      <div className="result menu-fade" role="dialog" aria-label="Result">
        <div className="result-title">{outcome.result.score === 1 ? "You win!" : outcome.result.score === 0 ? "You lose" : "Draw"}</div>
        <div className="result-how">by {outcome.result.how}</div>
        {rated ? <div className="result-elo"><span>{startElo}</span> → <b>{Math.max(100, startElo + outcome.change)}</b> <i className={outcome.change >= 0 ? "up" : "down"}>{outcome.change >= 0 ? "+" : ""}{outcome.change}</i></div> : <div className="result-how">Casual game: ratings unchanged</div>}
        {insight && <ul className="result-notes">{lines ? (lines.length ? lines : ["Nothing was wasted, and the opening held up."]).map((l) => <li key={l}>{l}</li>) : <li>Looking back over your moves…</li>}</ul>}
        <div className="result-buttons">
          <button className="btn btn-gold" onClick={() => onAgain({ opponentId: player.id, tc: tc.id, rated, color: color === "w" ? "b" : "w", ...(insight ? { insight } : {}) })}>Rematch</button>
          {outcome.game.moves.length > 0 && <button className="btn btn-call" onClick={() => onReview(outcome.game)}>Review</button>}
          <button className="btn btn-dark" onClick={hide}>Board</button>
          <button className="btn btn-dark" onClick={onExit}>Menu</button>
        </div>
      </div>)} />;
}
