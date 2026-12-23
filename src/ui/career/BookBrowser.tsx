/** The opening book, to walk through: what is played, by whom, how you have done in it, and what is in your bag. */
import { useContext, useEffect, useMemo, useState, type CSSProperties } from "react";
import { Chess, type Move } from "chess.js";
import { bookMoves, bookSize, nameAt, openingName, positionKey } from "../../chess/openings";
import { arrowsAt } from "../../insight/bag";
import { createPool } from "../../players/pool";
import { USER } from "../../tournament/types";
import { countryCode } from "../../players/names";
import { loadGames, loadLook, loadOptions, loadProfile } from "../store";
import { CareerContext } from "./context";
import { OpeningSearch } from "./Training";
import { Line, PlayBoard, useKeys, type Arrow } from "./train-board";
import { addToBag, bagAt, inPieces, makeMain, playLine, plays, plural, positionsOf, removeFromBag, sampleOf, shares, sideName, START, tally, type Fan, type OwnGame, type Side } from "./train-lib";

const BAND_NAMES = ["Under 1700", "1700+", "2100+", "2400+"];
const ROWS = 10;
/** The same 10,000 players as in a quick game. */
let pool: Fan[] | null = null;

export function BookBrowser({ onBack }: { onBack: () => void }) {
  const ui = useContext(CareerContext), career = ui?.career;
  const [own] = useState(() => ({ look: loadLook(), options: loadOptions(), profile: loadProfile() }));
  const look = ui?.look ?? own.look, options = ui?.options ?? own.options;
  const [line, setLine] = useState<readonly Move[]>([]), [at, setAt] = useState(0), [flipped, setFlipped] = useState(false), [all, setAll] = useState(false);
  const moves = useMemo(() => line.slice(0, at), [line, at]), fen = moves.at(-1)?.after ?? START, turn = fen.split(" ")[1] as Side;
  const rows = useMemo(() => shares(bookMoves(fen)), [fen]), name = useMemo(() => openingName(moves.map((m) => m.san)), [moves]);
  /** The name each move leads to, when it is a new one. */
  const names = useMemo(() => rows.map(({ move }) => nameAt(playLine([move.san], fen)[0]?.after ?? "") ?? ""), [rows, fen]);
  const go = (m: Move) => { const same = line[at]?.san === m.san; if (!same) setLine([...line.slice(0, at), m]); setAt(at + 1); setAll(false); };
  const step = (n: number) => { setAt(Math.max(0, Math.min(line.length, at + n))); setAll(false); };
  useKeys({ ArrowLeft: () => step(-1), ArrowRight: () => step(1), ArrowUp: () => step(-99), ArrowDown: () => step(99), f: () => setFlipped(!flipped) });

  const bag = career?.data.bag, mine = bag ? bagAt(bag, fen) : [];
  const arrows: Arrow[] = mine.length ? mine.map((m, i) => ({ from: m.from, to: m.to, main: !i })) : rows.slice(0, 2).flatMap(({ move }, i) => playLine([move.san], fen).map((m) => ({ from: m.from, to: m.to, main: !i })));
  const change = (f: typeof addToBag, san: string) => ui?.act((c) => { c.data.bag = f(c.data.bag, fen, san); });
  /** Kept in the bag, but too deep for the arrows to show in a game yet. */
  const deep = !!bag && !!career && mine.length > 0 && !arrowsAt(bag, new Chess(fen), career.me.ratings.classical, "classical").length;
  const empty = !bookSize().positions;
  return (
    <div className="menu-panel setup menu-fade train">
      <div className="setup-head"><button className="menu-back" onClick={onBack}>← Back</button><h2 className="menu-heading">Opening book</h2><span className="menu-back ghost" aria-hidden="true">← Back</span></div>
      {empty && <div className="note bad" role="alert">The opening book has not loaded. Go back and try again in a moment.</div>}
      <div className="train-cols">
        <div className="train-stack">
          <PlayBoard look={look} dots={options.dots} moves={moves} flipped={flipped} arrows={arrows} onMove={go} />
          <div className="wrap"><button className="pill" disabled={!at} onClick={() => step(-99)}>Start</button><button className="pill" onClick={() => setFlipped(!flipped)}>Flip board</button></div>
          {line.length > 0 && <Line ply={0} sans={line.map((m) => m.san)} at={at} onAt={(n) => step(n - at)} />}
        </div>
        <div className="train-side">
          <div className="opening" aria-live="polite"><small>Opening</small><span>{name || (at ? "No name yet" : "Starting position")}</span></div>
          <OpeningSearch onPick={(sans) => { const l = playLine(sans); setLine(l); setAt(l.length); setAll(false); }} />
          {rows.length ? <div className="train-book">
            <table>
              <caption>What {sideName(turn)} plays here, by the player's rating</caption>
              <thead><tr><th scope="col">Move</th>{BAND_NAMES.map((b) => <th scope="col" key={b}>{b}</th>)}{career && <th scope="col">Bag</th>}</tr></thead>
              <tbody>{rows.slice(0, all ? undefined : ROWS).map(({ move, percent }, i) => {
                const has = mine.some((m) => m.san === move.san);
                return <tr key={move.san}>
                  <th scope="row"><button className="train-link" onClick={() => { const m = playLine([move.san], fen)[0]; if (m) go(m); }}>{move.san}</button>{names[i] && names[i] !== name && <small>{names[i]}</small>}</th>
                  {percent ? percent.map((p, b) => <td key={b} style={{ "--share": `${p ?? 0}%` } as CSSProperties}>{p === null ? "–" : p > 0 && p < 1 ? "<1%" : `${Math.round(p)}%`}</td>) : <td colSpan={4}>Theory from the engine</td>}
                  {career && <td><button className={`pill${has ? " on" : ""}`} aria-pressed={has} aria-label={`${has ? "Take" : "Put"} ${move.san} ${has ? "out of" : "in"} your bag`} onClick={() => change(has ? removeFromBag : addToBag, move.san)}>{has ? "✓" : "+"}</button></td>}
                </tr>;
              })}</tbody>
            </table>
            {rows.length > ROWS && !all && <button className="pill" onClick={() => setAll(true)}>Show all {rows.length} moves</button>}
          </div> : !empty && <p className="note">The book ends here. Step back to go on from an earlier move.</p>}
          {career && <section className="train-stack"><h3>Your bag as {sideName(turn)}</h3>
            {mine.length ? <>{mine.map((m, i) => <div className="train-bag" key={m.san}><b>{m.san}</b><small>{m.fix ? "Saved after a mistake" : i ? "Second choice" : "Main move"}</small>{i > 0 && <button className="pill" onClick={() => change(makeMain, m.san)}>Make main</button>}<button className="pill" aria-label={`Remove ${m.san}`} onClick={() => change(removeFromBag, m.san)}>Remove</button></div>)}
              {deep && <p className="train-small">This is deeper than your rating reaches, so the arrow will not show in a game yet.</p>}</> : <p className="train-small">Nothing for this position. Press + next to a move to keep it.</p>}
          </section>}
          <Results fen={fen} />
          <Fans moves={moves} elo={career?.me.ratings.classical ?? own.profile?.ratings.classical ?? 1500} />
        </div>
      </div>
    </div>
  );
}

/** How you have done from this position, however you reached it. */
function Results({ fen }: { fen: string }) {
  const career = useContext(CareerContext)?.career, stored = career?.data.games;
  const games = useMemo((): OwnGame[] => (stored ? stored.map((g) => ({ moves: g.moves, color: g.color, score: g.score, opponent: g.opponentName })) : loadGames().map((g) => ({ moves: g.moves, color: g.color, score: g.score, opponent: g.opponent }))), [stored]);
  const [read, setRead] = useState(0);
  useEffect(() => { let i = 0; return inPieces(() => { const g = games[i]; if (g) { positionsOf(g.moves); i++; } return i >= games.length; }, () => setRead(i)); }, [games]);
  const key = positionKey(fen), here = useMemo(() => games.slice(0, read).filter((g) => positionsOf(g.moves).has(key)), [games, read, key]);
  return (
    <section className="train-stack"><h3>Your results from here</h3>
      {here.length ? (["w", "b"] as const).map((c) => { const t = tally(here.filter((g) => g.color === c)); return t.games ? <p key={c}>As {sideName(c)}: {plural(t.games, "game")}, <b>{t.wins}</b> won, <b>{t.draws}</b> drawn, <b>{t.losses}</b> lost</p> : null; }) : <p className="train-small">{read < games.length ? "Looking through your games…" : "You have not had this position yet."}</p>}
    </section>
  );
}
/** Who in the league usually plays this line. Worked out only when asked for. */
function Fans({ moves, elo }: { moves: readonly Move[]; elo: number }) {
  const career = useContext(CareerContext)?.career;
  const [open, setOpen] = useState(false), [state, setState] = useState<{ who: Record<Side, Fan[]>; done: number; of: number } | null>(null);
  useEffect(() => {
    if (!open || !moves.length) { setState(null); return; }
    const players = sampleOf<Fan>(career ? career.world.league.players.filter((p) => p.id !== USER).map((p) => ({ ...p, title: p.title === "NM" ? "" : p.title })) : (pool ??= createPool()), elo);
    const who: Record<Side, Fan[]> = { w: [], b: [] }, colors = (["w", "b"] as const).filter((c) => moves.some((m) => m.color === c));
    let i = 0;
    const step = () => { const p = players[i++]; if (p) for (const c of colors) if (plays(p, moves, c)) who[c].push(p); return i >= players.length; };
    return inPieces(step, () => setState({ who: { w: [...who.w], b: [...who.b] }, done: Math.min(i, players.length), of: players.length }));
  }, [open, moves, career, elo]);
  return (
    <section className="train-stack"><h3>Who plays it</h3>
      {!open ? <button className="btn btn-dark" onClick={() => setOpen(true)}>Look through the league</button> : !moves.length ? <p className="train-small">Play a move first.</p> : state && <>
        {(["w", "b"] as const).filter((c) => moves.some((m) => m.color === c)).map((c) => <div key={c}><p><b>As {sideName(c)}</b>: {state.who[c].length ? `${state.who[c].length} of ${state.done}` : state.done < state.of ? "nobody yet" : "nobody we looked at"}</p>
          <ul className="train-fans">{state.who[c].slice(0, 6).map((p) => <li key={p.id}><span className={`fi fi-${countryCode(p.country)} flag`} title={p.country} /><span>{p.title && <b className="title">{p.title}</b>}{p.name}</span><b>{p.ratings.classical}</b></li>)}</ul></div>)}
        <p className="train-small" role="status">{state.done < state.of ? `Asked ${state.done} of ${state.of} players…` : `The top 150 players and 150 near your rating, by the moves they usually choose.`}</p>
      </>}
    </section>
  );
}
