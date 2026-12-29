/** Your next career game at the board, saved after every move. */
import { useEffect, useMemo, useState } from "react";
import type { Career, CareerSave, EventSummary, StoredGame } from "../../career/career";
import { hash } from "../../career/league";
import type { CareerStore, Slot } from "../../career/store";
import { createRng } from "../../chess/rng";
import type { Result, Session } from "../../game/session";
import { clockText, controlLabel, timeControl } from "../../game/timeControls";
import { afterGame, type Played } from "../../insight/afterGame";
import type { PositionAnalysis } from "../../insight/analyse";
import { scanGame, type Scan } from "../../insight/scan";
import { startMs, type Thinker } from "../../insight/thinker";
import type { Player } from "../../players/pool";
import { captain } from "../../tournament/event";
import { USER, type UserTurn } from "../../tournament/types";
import { engine } from "../engine";
import { scoutUser, type GameRecord } from "../store";
import { Table, type Sitter, type TableSave } from "../Table";
import { OtherBoards } from "./OtherBoards";
import { useCareer, type CareerUI } from "./context";

type GameTurn = Extract<UserTurn, { kind: "game" }>;
/** The game on the board, and which game of the career it is, so a finished one can never be picked up again. */
export interface CareerGameSave extends TableSave { readonly key: string; readonly usedMs?: number }
export const turnKey = (c: Career) => `${c.data.phase}|${c.data.active?.entry.key ?? ""}|${c.data.active?.state.actions.length ?? c.data.placement.length}|${c.data.games[0]?.id ?? 0}`;

/** Analyses from the game just played, so the review need not start again. */
const kept = new Map<number, ReadonlyMap<number, PositionAnalysis>>();
const underway = new Set<string>();
/** Scans still being made, for the review screen to show as they grow. */
const parts = new Map<string, Scan>(), watching = new Set<() => void>();
export const partOf = (seed: number, gameId: number) => parts.get(`${seed}:${gameId}`);
export const onParts = (f: () => void) => { watching.add(f); return () => { watching.delete(f); }; };
/** One game at a time, so that looking through several does not make them all wait. */
let queue: Promise<unknown> = Promise.resolve();
const inTurn = (work: () => Promise<unknown>) => { queue = queue.then(work).catch(console.error); return queue; };
/** Works out how every position of a game stood, for any game that does not have it yet. */
export function startScan(ui: Pick<CareerUI, "career" | "act">, gameId: number): void {
  const { career } = ui, g = career.data.games.find((x) => x.id === gameId), key = `${career.data.seed}:${gameId}`;
  if (!g || g.scan || underway.has(`scan ${key}`)) return;
  underway.add(`scan ${key}`);
  const tell = (s: Scan | null) => { if (s) parts.set(key, s); else parts.delete(key); watching.forEach((f) => f()); };
  void inTurn(async () => { const scan = await scanGame(engine(), g.moves, { onPart: tell }); if (scan) ui.act((c) => c.attachScan(gameId, scan)); }).finally(() => { underway.delete(`scan ${key}`); tell(null); });
}
/** Works out the review of a finished game in the background. Safe to call again: it carries on after a restart, and counts once. */
export function startReview(ui: Pick<CareerUI, "career" | "act">, gameId: number): void {
  const { career } = ui, g = career.data.games.find((x) => x.id === gameId), key = `${career.data.seed}:${gameId}`;
  const how = g?.insight;
  if (!g || !how || underway.has(key)) return;
  underway.add(key);
  // The scan is quick and shows the most, so it goes first.
  startScan(ui, gameId);
  void inTurn(() => afterGame(engine(), { moves: g.moves, color: g.color, times: g.times ?? [], classical: g.speed === "classical", insight: how, from: g.label, today: career.today }, { known: kept.get(gameId), bag: () => career.data.bag, onPart: (r) => ui.act((c) => c.previewReview(gameId, r)) })
    .then((r) => { if (r) ui.act((c) => c.attachReview(gameId, r.review, { ...r, bag: r.bag })); }))
    .finally(() => { underway.delete(key); kept.delete(gameId); });
}

export function CareerGame({ store, slot, onDone }: { store: CareerStore<CareerSave, unknown>; slot: Slot; onDone: (r: { game: StoredGame; summary: EventSummary | null }) => void }) {
  const ui = useCareer(), [saved, setSaved] = useState<CareerGameSave | null | undefined>(undefined);
  // The turn as it was when the board was set up: finishing the game moves the career on.
  const { turn, key } = useMemo(() => ({ turn: ui.career.turn(), key: turnKey(ui.career) }), []);
  useEffect(() => {
    let here = true;
    store.load(slot).then((s) => { const g = s?.game as CareerGameSave | null | undefined; if (here) setSaved(g?.key === key ? g : null); }, () => here && setSaved(null));
    return () => { here = false; };
  }, []);
  if (turn?.kind !== "game") return <div className="app"><p className="pool-none">There is no game to play right now.</p><button className="menu-back" onClick={() => ui.go({ at: "home" })}>← Home</button></div>;
  if (saved === undefined) return <div className="app"><p className="pool-none">Setting up the board…</p></div>;
  return <Playing turn={turn} gameKey={key} saved={saved} store={store} slot={slot} onDone={onDone} />;
}

function Playing({ turn, gameKey, saved, store, slot, onDone }: { turn: GameTurn; gameKey: string; saved: CareerGameSave | null; store: CareerStore<CareerSave, unknown>; slot: Slot; onDone: (r: { game: StoredGame; summary: EventSummary | null }) => void }) {
  const ui = useCareer(), { career } = ui, [placement] = useState(career.data.phase === "placement"); // As the game began: finishing the last placement game moves the career on.
  const [ended, setEnded] = useState<{ result: Result; game: StoredGame; summary: EventSummary | null } | null>(null);
  const game = useMemo(() => {
    const d = career.data, state = d.active?.state ?? null, start = d.active?.start, them = career.person(turn.opponent)!, me = career.me, elo = (id: number, r: Player["ratings"]) => (start?.[id] ?? r)[turn.speed];
    const theirs: Sitter = { name: them.name, country: them.country, main: them.colors.main, accent: them.colors.accent, elo: placement ? them.ratings[turn.speed] : elo(them.id, them.ratings), title: them.title };
    const mine: Sitter = { name: me.name, country: me.country, main: me.colors.main, accent: me.colors.accent, elo: elo(USER, me.ratings), title: me.title };
    const seed = hash(d.seed, d.active?.state.seed ?? 1, d.active?.state.actions.length ?? d.placement.length, d.games[0]?.id ?? 0);
    const past = d.games.map((g) => ({ color: g.color, moves: g.moves, score: g.score })) as unknown as GameRecord[];
    return {
      state, theirs, mine, player: them as unknown as Player, prep: scoutUser(past, turn.color), tc: timeControl(turn.tc),
      rng: createRng(hash(seed, saved?.moves.length ?? 0)),
      extra: {
        botOffersDraws: !placement, botMustWin: !!turn.mustDraw,
        ...(turn.drawFrom ? { drawFrom: turn.drawFrom } : {}), ...(turn.armageddon ? { whiteMs: turn.armageddon.whiteMs, blackMs: turn.armageddon.blackMs, incrementMs: turn.armageddon.incrementMs, drawWinsForBlack: true } : {}),
      },
      think: placement ? undefined : { skills: d.skills.levels, seed, energy: d.energy }, bag: placement ? undefined : d.bag, met: past.some((g) => g.color === turn.color),
    };
  }, []);
  const { state, theirs, mine } = game;

  const end = (result: Result, session: Session, thinker: Thinker | null) => {
    const must = (turn.mustWin && result.score === 1) || (turn.mustDraw && result.score >= 0.5);
    const insight: Played | undefined = thinker ? { ...thinker.setup, startMs: startMs(session), budgetMinutes: thinker.budget, elo: mine.elo, ...(must ? { heldMustResult: true } : {}) } : undefined;
    const spent = session.times.reduce((s, t) => s + t.spentMs, 0);
    const done = ui.act((c) => c.finishGame({ score: result.score, how: result.how, moves: session.history.map((m) => m.san), times: session.times, usedMs: session.usedMs(), ...(thinker ? { budgetMs: thinker.budget * 60_000, timeUsed: Math.min(1, spent / (thinker.budget * 60_000)) } : {}), ...(insight ? { insight } : {}) }));
    if (thinker) { kept.set(done.game.id, thinker.analyses); startReview(ui, done.game.id); }
    void store.saveGame(slot, null).catch(() => undefined);
    setEnded({ result, ...done });
  };
  const aside = (session: Session) => {
    const team = state?.spec.format === "teamSwiss" ? captain(state, Math.min(1, session.history.length / 90)) : null;
    return <>
      {turn.match && <div className="note">Match score {turn.match.mine}–{turn.match.theirs}. Match clock: {clockText(Math.max(0, turn.match.remainingMs - session.usedMs()))}. A new game starts if any time is left.</div>}
      {turn.armageddon && <div className="note">Armageddon: a draw wins for Black, so you need {turn.color === "w" ? "a win" : "a win or a draw"}.</div>}
      {team && <div className="note">Your teammates have finished with {team.score}. {team.need ? `Your captain says: you need a ${team.need}.` : "The match does not depend on your game."}</div>}
      {!team && !turn.armageddon && state?.spec.format !== "teamSwiss" && (turn.mustWin || turn.mustDraw) && <div className="note">{turn.mustWin ? "Only a win keeps you in it." : "A draw is enough."}</div>}
      {state && <OtherBoards state={state} speed={turn.speed} fraction={Math.min(1, session.history.length / 90)} yourMove={session.userToMove && !session.result} />}
    </>;
  };
  const won = ended && (ended.result.armageddon ? ended.result.armageddon === "win" : ended.result.score === 1);
  return <Table player={game.player} them={theirs} me={mine} tc={game.tc} color={turn.color} saved={saved ?? undefined} extra={game.extra} rng={game.rng} prep={game.prep} think={game.think} bag={game.bag} look={ui.look} options={ui.options}
    subtitle={`${placement ? "" : `${state!.spec.name} · `}${turn.label} · ${turn.armageddon ? "Armageddon" : controlLabel(game.tc)}`} notes={theirs.elo >= 1800 && game.met ? [`${theirs.name.split(" ")[0]} has studied your past games as ${turn.color === "w" ? "White" : "Black"}.`] : []}
    onSave={(s) => { void store.saveGame(slot, { ...s, key: gameKey } satisfies CareerGameSave).catch(() => undefined); }} onEnd={end} aside={aside} exitLabel="Continue"
    onExit={() => (ended ? onDone(ended) : ui.go({ at: placement ? "home" : "event" }))}
    card={(hide) => ended && (
      <div className="result menu-fade" role="dialog" aria-label="Result">
        <div className="result-title">{won ? "You win!" : ended.result.armageddon || ended.result.score === 0 ? "You lose" : "Draw"}</div>
        <div className="result-how">by {ended.result.how}{ended.result.armageddon && ended.result.score === 0.5 ? ", which wins for Black" : ""}</div>
        <div className="result-buttons"><button className="btn btn-gold" onClick={() => onDone(ended)}>Continue</button><button className="btn btn-dark" onClick={hide}>Look at the board</button></div>
      </div>)} />;
}
