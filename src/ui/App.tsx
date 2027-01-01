import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { timeControl } from "../game/timeControls";
import { NATIONALITIES } from "../players/names";
import { createPool, MAX_ELO, MIN_ELO, SPEEDS, type Player, type Speed } from "../players/pool";
import { GameScreen } from "./GameScreen";
import { LookScreen } from "./LookScreen";
import { Piece } from "./pieces";
import { Plate } from "./Plate";
import { SetupScreen } from "./Setup";
import { setSoundOn } from "./sound";
import { loadGames, loadLook, loadOptions, loadProfile, loadSaved, loadShifts, saveLook, saveOptions, saveProfile, type GameRecord, type GameSetup, type Options, type Profile, type SavedGame } from "./store";
import { lookStyle, type Look } from "./themes";

const CareerApp = lazy(() => import("./career/CareerApp").then((m) => ({ default: m.CareerApp })));
const BookBrowser = lazy(() => import("./career/BookBrowser").then((m) => ({ default: m.BookBrowser })));
const QuickReview = lazy(() => import("./QuickReviewScreen").then((m) => ({ default: m.QuickReview })));
const ProfilePage = lazy(() => import("./stats/ProfilePage").then((m) => ({ default: m.ProfilePage })));
type Screen = "career" | "book" | "title" | "profile" | "setup" | "looks" | "games" | "options";
const SWATCHES: [string, string][] = [["#2a62b4", "#8fbcf5"], ["#8f1f19", "#ffb4a8"], ["#1b6340", "#7fe0a8"], ["#5a34a6", "#c9a7ff"], ["#7a5a0c", "#ffe08a"], ["#111317", "#c9ccd3"], ["#0c646d", "#7fe5ee"], ["#8a1f5c", "#ff9fd4"]];
const LEVELS: [string, number][] = [["New to chess", 800], ["Know the basics", 1100], ["Club player", 1500], ["Strong", 1900], ["Master", 2300]];

/** Chess pieces drifting slowly behind the menus. */
function Drift({ look }: { look: Look }) {
  return (
    <div className="menu-drift" aria-hidden="true" style={lookStyle(look)}>
      {Array.from({ length: 13 }, (_, i) => (
        <div key={i} className="menu-drift-piece" style={{ left: `${(i * 37) % 100}%`, animationDelay: `${-(i * 2.9)}s`, animationDuration: `${18 + (i % 5) * 4}s`, "--r": `${((i * 47) % 60) - 30}deg`, "--s": 0.8 + ((i * 13) % 6) / 8 } as CSSProperties}>
          <Piece type={(["n", "q", "p", "r", "b", "k"] as const)[i % 6]!} color={i % 2 ? "b" : "w"} set={look.set} />
        </div>
      ))}
    </div>
  );
}

function ProfileForm({ profile, onSave, onBack }: { profile: Profile | null; onSave: (p: Profile) => void; onBack?: () => void }) {
  const [name, setName] = useState(profile?.name ?? "");
  const [country, setCountry] = useState(profile?.country ?? "United States");
  const [colors, setColors] = useState<[string, string]>(profile ? [profile.main, profile.accent] : SWATCHES[0]!);
  const [level, setLevel] = useState(1100);
  const ratings = profile?.ratings ?? { classical: level, rapid: level, blitz: level };
  return (
    <form className="menu-panel narrow menu-fade" onSubmit={(e) => { e.preventDefault(); if (name.trim()) onSave({ name: name.trim(), country, main: colors[0], accent: colors[1], ratings }); }}>
      <h2 className="menu-heading">{profile ? "Your player" : "Join the league"}</h2>
      <Plate name={name} country={country} main={colors[0]} accent={colors[1]} elo={ratings.rapid} line="rapid" />
      <label className="field"><span>Name</span><input autoFocus maxLength={24} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="field"><span>Country</span><select value={country} onChange={(e) => setCountry(e.target.value)}>{NATIONALITIES.map((n) => <option key={n.code}>{n.name}</option>)}</select></label>
      <div className="field"><span>Plate colours</span><div className="wrap">{SWATCHES.map((s) => <button type="button" key={s[0]} aria-label={`Colour ${s[0]}`} className={`round${colors[0] === s[0] ? " on" : ""}`} style={{ background: s[0], borderColor: s[1] }} onClick={() => setColors(s)} />)}</div></div>
      {!profile && <div className="field"><span>Starting rating</span><div className="wrap">{LEVELS.map(([n, r]) => <button type="button" key={r} className={`chip-btn${level === r ? " on" : ""}`} onClick={() => setLevel(r)}>{n} · {r}</button>)}</div></div>}
      <div className="wrap">{onBack && <button type="button" className="menu-back" onClick={onBack}>← Back</button>}<button className="menu-big-button small" disabled={!name.trim()}>{profile ? "Save" : "Start"}</button></div>
    </form>
  );
}

export function App() {
  const pool = useMemo(() => createPool(), []);
  const [profile, setProfile] = useState(loadProfile);
  const [look, setLook] = useState(loadLook);
  const [options, setOptions] = useState(loadOptions);
  const [screen, setScreen] = useState<Screen>("title");
  const [game, setGame] = useState<{ setup: GameSetup | SavedGame; key: number } | null>(null);
  const [shifts, setShifts] = useState(loadShifts);
  const [saved, setSaved] = useState(loadSaved);
  const [lookOver, setLookOver] = useState(false);
  /** The quick game being looked back over. */
  const [review, setReview] = useState<GameRecord | null>(null);
  const games = useMemo(loadGames, [game, screen]);
  setSoundOn(options.sound);

  const ratingOf = useCallback((p: Player, s: Speed) => Math.min(MAX_ELO, Math.max(MIN_ELO, p.ratings[s] + (shifts[`${p.id}:${s}`] ?? 0))), [shifts]);
  const keepProfile = (p: Profile) => { saveProfile(p); setProfile(p); };
  const changeLook = (l: Look) => { saveLook(l); setLook(l); };
  const change = (o: Partial<Options>) => { const next = { ...options, ...o }; saveOptions(next); setOptions(next); };
  const start = (setup: GameSetup | SavedGame) => { setShifts(loadShifts()); setGame({ setup, key: Date.now() }); };
  const leave = () => { setGame(null); setScreen("title"); };
  // The game saves itself as it leaves the screen, so read it back after that.
  useEffect(() => { if (!game) { setSaved(loadSaved()); setShifts(loadShifts()); } }, [game]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { if (lookOver) setLookOver(false); else if (!game && !review && profile && screen !== "career") setScreen("title"); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lookOver, game, profile, screen, review]);

  if (review) return <Suspense fallback={<div className="app"><p className="pool-none">Opening…</p></div>}><QuickReview key={review.date} game={review} player={pool[review.opponentId - 1]} look={look} options={options} onBack={() => setReview(null)} /></Suspense>;

  if (game && profile) {
    const player = pool[game.setup.opponentId - 1]!;
    return <>
      <GameScreen key={game.key} setup={game.setup} player={player} elo={ratingOf(player, timeControl(game.setup.tc).speed)} profile={profile} look={look} options={options}
        onProfile={keepProfile} onAgain={start} onExit={leave} onLook={() => setLookOver(true)} onReview={(g) => { setReview(g); setGame(null); setScreen("games"); }} />
      {lookOver && <div className="overlay"><LookScreen look={look} onChange={changeLook} onBack={() => setLookOver(false)} /></div>}
    </>;
  }

  if (screen === "games" && profile) return <Suspense fallback={<div className="app"><p className="pool-none">Opening…</p></div>}><ProfilePage games={games} pool={pool} onBack={() => setScreen("title")}
    head={<><div className="c-row"><Plate name={profile.name} country={profile.country} main={profile.main} accent={profile.accent} elo={profile.ratings.rapid} line="Quick games" /><button className="pill" onClick={() => setScreen("profile")}>Edit</button></div><div className="scout-ratings">{SPEEDS.map((s) => { const g = games.filter((x) => x.speed === s), n = (v: number) => g.filter((x) => x.score === v).length; return <div key={s}><small>{s}</small><b>{profile.ratings[s]}</b><small>{n(1)}W {n(0)}L {n(0.5)}D</small></div>; })}</div></>}
    list={<>
            {!games.length && <p className="pool-none">No games yet. Your results will show up here.</p>}
            <div className="games">{games.map((g) => (
              <button key={g.date} className="game-row c-game" disabled={!g.moves.length} aria-label={`Review your game against ${g.opponent}`} onClick={() => setReview(g)}><b className={`res res-${g.score * 2}`}>{g.score === 1 ? "W" : g.score === 0 ? "L" : "D"}</b>
                <span><b>{g.opponent}</b> ({g.opponentElo})<small>{g.color === "w" ? "White" : "Black"} · {g.speed} {g.tc} · {g.opening || "Irregular opening"} · {g.how}</small></span>
                <i className={g.change >= 0 ? "up" : "down"}>{g.rated ? `${g.change >= 0 ? "+" : ""}${g.change}` : "casual"}</i></button>))}</div>
    </>} /></Suspense>;

  if (screen === "career" || screen === "book") return <Suspense fallback={<div className="app"><p className="pool-none">Opening…</p></div>}>{screen === "career" ? <CareerApp look={look} options={options} onExit={() => setScreen("title")} /> : <BookBrowser onBack={() => setScreen("title")} />}</Suspense>;

  const back = () => setScreen("title");
  const page = (title: string, body: ReactNode) => (
    <div className="menu-panel narrow menu-fade"><div className="setup-head"><button className="menu-back" onClick={back}>← Back</button><h2 className="menu-heading">{title}</h2><span className="menu-back ghost">← Back</span></div>{body}</div>
  );
  const item = (icon: string, label: string, detail: string, go: () => void, red = false) => (
    <button className="main-menu-item" onClick={go}><span className={`main-menu-icon${red ? " red" : ""}`} aria-hidden="true">{icon}</span><span className="main-menu-label">{label}</span><span className="main-menu-detail">{detail}</span></button>
  );
  const vs = saved && pool[saved.opponentId - 1];
  return (
    <div className="menu">
      <div className="menu-stage" aria-hidden="true" />
      <Drift look={look} />
      {!profile || screen === "profile" ? <ProfileForm profile={profile} onSave={(p) => { keepProfile(p); back(); }} onBack={profile ? back : undefined} />
        : screen === "title" ? (
          <div className="menu-title menu-fade">
            <div className="menu-logo"><div className="menu-logo-suits" aria-hidden="true">♜ ♞ ♝ ♛</div><div className="menu-logo-name">McCade's</div><div className="menu-logo-line">Chess League</div></div>
            <div className="menu-tagline">10,000 players. Every opening. One ladder to climb.</div>
            <div className="main-menu-who">
              <Plate name={profile.name} country={profile.country} main={profile.main} accent={profile.accent} elo={profile.ratings.rapid} line={`rapid · ${profile.ratings.blitz} blitz · ${profile.ratings.classical} classical`} />
              <button className="pill" onClick={() => setScreen("profile")}>Edit</button>
            </div>
            <nav className="main-menu" aria-label="Main menu">
              {saved && vs && <button className="main-menu-item main-menu-continue" onClick={() => start(saved)}><span className="main-menu-label">Continue</span><span className="main-menu-detail">vs {vs.name} · {timeControl(saved.tc).speed} {saved.tc} · move {Math.floor(saved.moves.length / 2) + 1}</span></button>}
              {item("♞", "Quick Game", saved ? "Pick a new opponent (replaces your saved game)" : "Pick an opponent and a time control, and play", () => setScreen("setup"))}
              {item("♔", "Career", "From your first club night to World Champion", () => setScreen("career"), true)}
              {item("♗", "Opening Book", "Step through the openings and see who plays them", () => setScreen("book"))}
              {item("♛", "Board & Pieces", "Boards, piece shapes and colours", () => setScreen("looks"), true)}
              {item("★", "My Profile", "Your stats, records, badges and games", () => setScreen("games"))}
              {item("⚙", "Options", "Touch-move, the clock, sound and more", () => setScreen("options"))}
            </nav>
          </div>
        ) : screen === "setup" ? <SetupScreen pool={pool} ratingOf={ratingOf} profile={profile} games={games} last={games[0]?.tc ?? "15+10"} onStart={start} onBack={back} />
        : screen === "looks" ? <LookScreen look={look} onChange={changeLook} onBack={back} />
        : screen === "options" ? page("Options", <div className="opts">
            {([["sound", "Sound", "Piece knocks, checks and results"], ["dots", "Show legal moves", "Dots on the squares a picked-up piece can reach"], ["touchMove", "Touch-move", "Pick up a piece that can move and you have to move it"], ["pressClock", "Press the clock", "Your move counts once you press your clock (or the space bar). Turn it off to move instantly and to queue premoves"], ["fastThink", "Fast-forward opponents", "In rapid and classical, wait a few seconds at most. Their clock still loses the full time"]] as const).map(([k, n, d]) => (
              <label key={k} className="opt"><input type="checkbox" checked={options[k]} onChange={(e) => change({ [k]: e.target.checked })} /><span><b>{n}</b><small>{d}</small></span></label>))}
          </div>)
        : null}
    </div>
  );
}
