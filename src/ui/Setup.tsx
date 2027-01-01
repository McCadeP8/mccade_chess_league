import { useMemo, useState } from "react";
import { expectedScore } from "../game/elo";
import { TIME_CONTROLS, timeControl } from "../game/timeControls";
import { countryCode } from "../players/names";
import { levelOf, SPEEDS, STYLE_TEXT, STYLES, type Player, type Speed } from "../players/pool";
import { repertoireOf } from "../bots/repertoire";
import { Plate } from "./Plate";
import { loadSetup, saveSetup, type GameRecord, type GameSetup, type InsightLevel, type Profile } from "./store";

const elo = (lo: number, hi: number) => (_: Player, r: number) => r >= lo && r <= hi;
const BANDS: readonly (readonly [string, (p: Player, rating: number) => boolean])[] = [
  ["Everyone", () => true], ["Super GMs 2700+", elo(2700, 9999)], ["Grandmasters", (p) => p.title === "GM"], ["International Masters", (p) => p.title === "IM"], ["FMs and CMs", (p) => p.title === "FM" || p.title === "CM"],
  ["2000–2299", elo(2000, 2299)], ["1700–1999", elo(1700, 1999)], ["1400–1699", elo(1400, 1699)], ["1100–1399", elo(1100, 1399)], ["Beginners under 1100", elo(0, 1099)],
];
const ROW = 46;
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

export function SetupScreen({ pool, ratingOf, profile, games, last, onStart, onBack }: {
  pool: readonly Player[]; ratingOf: (p: Player, s: Speed) => number; profile: Profile; games: readonly GameRecord[]; last: string; onStart: (s: GameSetup) => void; onBack: () => void;
}) {
  const [tcId, setTc] = useState(last);
  const tc = timeControl(tcId), speed = tc.speed, mine = profile.ratings[speed];
  const [before] = useState(loadSetup);
  const [side, setSide] = useState<"w" | "b" | "random">(before.side);
  const [rated, setRated] = useState(before.rated);
  const [insight, setInsight] = useState<InsightLevel | null>(before.insight);
  const [query, setQuery] = useState("");
  const [band, setBand] = useState(0);
  const [style, setStyle] = useState("");
  const [sort, setSort] = useState<"near" | "high" | "low">("near");
  const [scroll, setScroll] = useState(0);
  const near = () => { for (let gap = 60; ; gap *= 2) { const c = pool.filter((p) => Math.abs(ratingOf(p, speed) - mine) <= gap); if (c.length) return c[Math.floor(Math.random() * c.length)]!; } };
  const [chosen, setChosen] = useState<Player>(near);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase(), [, fits] = BANDS[band]!;
    const r = new Map(pool.map((p) => [p, ratingOf(p, speed)]));
    return pool
      .filter((p) => fits(p, r.get(p)!) && (!style || p.style === style) && (!q || p.name.toLowerCase().includes(q) || p.country.toLowerCase().includes(q)))
      .sort((a, b) => sort === "near" ? Math.abs(r.get(a)! - mine) - Math.abs(r.get(b)! - mine) : sort === "high" ? r.get(b)! - r.get(a)! : r.get(a)! - r.get(b)!);
  }, [pool, ratingOf, query, band, style, sort, speed, mine]);
  const first = Math.max(0, Math.floor(scroll / ROW) - 4);
  const rating = ratingOf(chosen, speed);
  const openings = useMemo(() => repertoireOf(chosen, chosen.ratings.classical), [chosen]);
  const met = games.filter((g) => g.opponentId === chosen.id && g.opponent === chosen.name);
  const count = (s: number) => met.filter((g) => g.score === s).length;
  const reset = () => { setScroll(0); document.querySelector(".pool-list")?.scrollTo(0, 0); };

  return (
    <div className="menu-panel setup menu-fade">
      <div className="setup-head"><button className="menu-back" onClick={onBack}>← Back</button><h2 className="menu-heading">Quick Game</h2><span className="menu-back ghost">← Back</span></div>
      <div className="setup-cols">
        <section>
          <div className="pool-filters">
            <input aria-label="Search players" placeholder="Search 10,000 players or a country" value={query} onChange={(e) => { setQuery(e.target.value); reset(); }} />
            <select aria-label="Level" value={band} onChange={(e) => { setBand(Number(e.target.value)); reset(); }}>{BANDS.map(([n], i) => <option key={n} value={i}>{n}</option>)}</select>
            <select aria-label="Style" value={style} onChange={(e) => { setStyle(e.target.value); reset(); }}><option value="">Any style</option>{STYLES.map((s) => <option key={s}>{s}</option>)}</select>
            <select aria-label="Sort" value={sort} onChange={(e) => { setSort(e.target.value as typeof sort); reset(); }}><option value="near">Closest to me</option><option value="high">Highest first</option><option value="low">Lowest first</option></select>
          </div>
          <div className="pool-list" onScroll={(e) => setScroll(e.currentTarget.scrollTop)}>
            <div style={{ height: list.length * ROW, position: "relative" }}>
              {list.slice(first, first + 24).map((p, i) => (
                <button key={p.id} className={`pool-row${p.id === chosen.id ? " on" : ""}`} style={{ top: (first + i) * ROW, height: ROW - 4 }} onClick={() => setChosen(p)}>
                  <span className={`fi fi-${countryCode(p.country)} flag`} title={p.country} />
                  <span className="pool-name">{p.title && <b className="title">{p.title}</b>}{p.name}</span>
                  <span className="pool-style">{p.style}</span>
                  <b className="pool-elo">{ratingOf(p, speed)}</b>
                </button>
              ))}
            </div>
            {!list.length && <p className="pool-none">No players match. Try a wider rating range.</p>}
          </div>
          <div className="pool-foot"><span>{list.length.toLocaleString("en-US")} players</span><button className="pill" onClick={() => setChosen(near())}>🎲 Someone my level</button></div>
        </section>
        <section className="setup-right">
          <div className="scout" >
            <Plate name={chosen.name} country={chosen.country} main={chosen.colors.main} accent={chosen.colors.accent} elo={rating} title={chosen.title} line={levelOf(rating, chosen.title)} />
            <div className="scout-ratings">{SPEEDS.map((s) => <div key={s} className={s === speed ? "on" : ""}><small>{s}</small><b>{ratingOf(chosen, s)}</b></div>)}</div>
            <p><b>{chosen.style}.</b> {STYLE_TEXT[chosen.style]}.</p>
            <dl>
              <dt>White</dt><dd>{openings.white.join(" · ") || "Makes it up"}</dd>
              <dt>vs 1.e4</dt><dd>{openings.e4.join(" · ") || "Makes it up"}</dd>
              <dt>vs 1.d4</dt><dd>{openings.d4.join(" · ") || "Makes it up"}</dd>
            </dl>
            <p className="scout-odds">Expected score for you: <b>{Math.round(expectedScore(mine, rating) * 100)}%</b>{met.length > 0 && <> · Your record: {count(1)}–{count(0)}–{count(0.5)} (W–L–D)</>}</p>
          </div>
          <div className="field"><span>Time control</span>
            {SPEEDS.map((s) => <div key={s} className="tc-row"><small>{cap(s)}</small>{TIME_CONTROLS.filter((t) => t.speed === s).map((t) => <button key={t.id} className={`chip-btn${t.id === tcId ? " on" : ""}`} onClick={() => setTc(t.id)}>{t.id}</button>)}</div>)}
          </div>
          <div className="field-row">
            <div className="field"><span>You play</span><div className="menu-toggle">{(["w", "random", "b"] as const).map((c) => <button key={c} className={side === c ? "on" : ""} onClick={() => setSide(c)}>{c === "w" ? "White" : c === "b" ? "Black" : "Random"}</button>)}</div></div>
            <div className="field"><span>Game</span><div className="menu-toggle"><button disabled={!!insight} className={rated && !insight ? "on" : ""} onClick={() => setRated(true)}>Rated</button><button className={!rated || insight ? "on" : ""} onClick={() => setRated(false)}>Casual</button></div></div>
          </div>
          <div className="field"><span>Insight</span><div className="menu-toggle">{([null, 20, 60, 99] as const).map((n) => <button key={String(n)} className={insight === n ? "on" : ""} onClick={() => setInsight(n)}>{n === null ? "Off" : `Skill ${n}`}</button>)}</div>
            {insight && <p className="field-note">The longer you think, the more you see: blunders are crossed out, tactics glow, and the buttons under your moves let you skip ahead. These games are casual.</p>}
            {!insight && rating - mine >= 250 && <p className="field-note">{chosen.name.split(" ")[0]} is {rating - mine} points above you. With Insight on, your clock becomes a weapon: thinking crosses out blunders and shows tactics. <button className="c-link" onClick={() => setInsight(99)}>Turn it on</button></p>}</div>
          <button className="menu-big-button small" onClick={() => { saveSetup({ side, rated, insight }); onStart({ opponentId: chosen.id, tc: tcId, rated: rated && !insight, ...(insight ? { insight } : {}), color: side === "random" ? (Math.random() < 0.5 ? "w" : "b") : side }); }}>Play {chosen.name.split(" ")[0]}</button>
        </section>
      </div>
    </div>
  );
}
