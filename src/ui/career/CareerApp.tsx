/** Career mode from the save slots to retirement: holds the career, saves it after every change, and shows one screen at a time. */
import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Career, type CareerSave, type EventSummary, type Person, type StoredGame } from "../../career/career";
import { CareerStore, type Slot } from "../../career/store";
import type { Options } from "../store";
import { Sheet, useMedia } from "../phone";
import type { Look } from "../themes";
import { Calendar } from "./Calendar";
import { Coach } from "./Coach";
import { CareerExtra } from "./career-parts";
import { CareerContext, useCareer, type CareerUI, type CareerView } from "./context";
import { EventPage } from "./EventPage";
import { Games } from "./Games";
import { Guide } from "./Guide";
import { Hall } from "./Hall";
import { Home } from "./Home";
import { MyPage } from "./MyPage";
import { News } from "./News";
import { PlayerPage } from "./PlayerPage";
import { Rankings } from "./Rankings";
import { Retire } from "./Retire";
import { NewCareer, Slots, type Store } from "./Slots";
import { Summary } from "./Summary";
import "./career.css";

const CareerGame = lazy(() => import("./CareerGame").then((m) => ({ default: m.CareerGame })));
const Training = lazy(() => import("./Training").then((m) => ({ default: m.Training })));
const ReviewScreen = lazy(() => import("./ReviewScreen").then((m) => ({ default: m.ReviewScreen })));
const StatsPage = lazy(() => import("../stats/StatsPage").then((m) => ({ default: m.StatsPage })));
const BookBrowser = lazy(() => import("./BookBrowser").then((m) => ({ default: m.BookBrowser })));
const newSeed = () => Math.floor(Math.random() * 2 ** 31), HOME: CareerView = { at: "home" };
/** One store for the page, so reads wait for earlier writes. The careers opened since then: a review still being worked out may finish after you have left, and must never save over a newer career. */
const store: Store = new CareerStore<CareerSave, unknown>(), live = new Map<Slot, Career>();
/** What a retired career can still look at. */
const AFTER: readonly CareerView["at"][] = ["hall", "rankings", "player", "news", "games", "stats", "review", "retire", "guide"];

/** A screen that fails must not take the career with it: everything is saved. */
class Guard extends Component<{ children: ReactNode; onHome: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <section className="c-page"><p className="note bad" role="alert">This screen could not be shown. Your career is saved.</p><button className="pill" onClick={() => { this.setState({ failed: false }); this.props.onHome(); }}>Home</button></section> : this.props.children; }
}
const ICON: Partial<Record<CareerView["at"], string>> = { home: "♔", event: "♞", calendar: "♞", training: "♜", me: "♙", rankings: "♛", news: "♝", games: "♟", guide: "?", retire: "♔", hall: "♛", stats: "♜" };
/** Below this width the pages are a bar along the bottom, where a thumb reaches, and the rest are behind "More". */
const NARROW = "(max-width: 760px)";
export function CareerNav() {
  const narrow = useMedia(NARROW), [more, setMore] = useState(false);
  const { career, view, go, exit } = useCareer(), { phase } = career.data, busy = phase === "event";
  const items: (readonly [CareerView & { at: string }, string])[] = phase === "retired" ? [[{ at: "retire" }, "Your career"], [{ at: "hall" }, "Hall of Fame"], [{ at: "stats" }, "Stats"], [{ at: "rankings" }, "Rankings"], [{ at: "news" }, "News"], [{ at: "games" }, "Games"]]
    : [[HOME, "Home"], ...(phase === "placement" ? [] : [...(busy ? [[{ at: "event" }, "Event"] as const] : []), [{ at: "calendar" }, "Calendar"] as const, [{ at: "training" }, "Training"] as const]), [{ at: "rankings" }, "Rankings"], [{ at: "news" }, "News"], [{ at: "me" }, "You"], [{ at: "games" }, "Games"], [{ at: "guide" }, "Guide"]];
  if (narrow) {
    // In an event the calendar can wait: it is the event you go back to.
    const first = items.filter(([v]) => (phase === "retired" ? true : ["home", busy ? "event" : "calendar", "training", "me"].includes(v.at))).slice(0, 4), rest = items.filter((x) => !first.includes(x)), here = rest.find(([v]) => v.at === view.at);
    return <>
      <nav className="c-tabs" aria-label="Career">
        {first.map(([v, name]) => <button key={v.at} className={view.at === v.at ? "on" : ""} aria-current={view.at === v.at ? "page" : undefined} onClick={() => go(v)}><span aria-hidden="true">{ICON[v.at]}</span>{name}</button>)}
        <button className={here ? "on" : ""} aria-haspopup="dialog" onClick={() => setMore(true)}><span aria-hidden="true">☰</span>{here?.[1] ?? "More"}</button>
      </nav>
      {more && <Sheet title="More" onClose={() => setMore(false)}><div className="c-more">
        {rest.map(([v, name]) => <button key={v.at} className={view.at === v.at ? "on" : ""} onClick={() => { setMore(false); go(v); }}><span aria-hidden="true">{ICON[v.at]}</span>{name}</button>)}
        <button onClick={exit}><span aria-hidden="true">←</span>Main menu</button>
      </div></Sheet>}
    </>;
  }
  return <nav className="c-nav" aria-label="Career">{items.map(([v, name]) => <button key={v.at} className={view.at === v.at ? "on" : ""} aria-current={view.at === v.at ? "page" : undefined} onClick={() => go(v)}>{name}</button>)}<button className="c-exit" onClick={exit}>Main menu</button></nav>;
}

export function CareerApp({ look, options, onExit }: { look: Look; options: Options; onExit: () => void }) {
  const [open, setOpen] = useState<{ readonly career: Career; readonly slot: Slot } | null>(null), [starting, setStarting] = useState<Slot | null>(null);
  const [version, setVersion] = useState(0), [views, setViews] = useState<readonly CareerView[]>([HOME]), [unfinished, setUnfinished] = useState(false), [unsaved, setUnsaved] = useState<string | null>(null);
  const main = useRef<HTMLElement>(null), frame = useRef<HTMLDivElement>(null), before = useRef<number | undefined>(undefined), view = views.at(-1)!;

  const wrote = useCallback((job: Promise<unknown>) => { job.then(() => setUnsaved(null), (e) => setUnsaved(e instanceof Error ? e.message : String(e))); }, []);
  const begin = (career: Career, slot: Slot, game: boolean) => { live.set(slot, career); setOpen({ career, slot }); setStarting(null); setUnfinished(game); setViews([HOME]); setUnsaved(null); };
  const create = (career: Career, slot: Slot) => { begin(career, slot, false); wrote(store.saveBoth(slot, career.pack(), null)); };
  // Only a newer career in the same slot may stop a save, never a missing note of which one is open.
  const save = useCallback(() => { if (open && (live.get(open.slot) ?? open.career) === open.career) wrote(store.save(open.slot, open.career.pack())); }, [open, wrote]);
  // A finished game is left behind, never gone back to.
  const settled = (vs: readonly CareerView[]) => vs.filter((v) => v.at !== "play");
  // Leaving the board without a new result means the game is still going.
  const left = useCallback(() => setUnfinished(open?.career.data.games[0]?.id === before.current), [open]);
  const go = useCallback((v: CareerView) => { if (v.at !== "play" && view.at === "play") left(); if (v.at === "play" && view.at !== "play") before.current = open?.career.data.games[0]?.id; setViews((vs) => (v.at === "home" ? [HOME] : [...settled(vs).filter((x) => x.at !== v.at || v.at === "player").slice(-20), v])); }, [view, open, left]);
  const back = useCallback(() => { if (view.at === "play") left(); setViews((vs) => (vs.length > 1 ? vs.slice(0, -1) : [HOME])); }, [view, left]);
  const done = ({ game, summary }: { game: StoredGame; summary: EventSummary | null }) => {
    setUnfinished(false); setVersion((n) => n + 1); save();
    // Leaving the review leads to the end of the event, its page, or home.
    setViews([HOME, ...(summary ? [{ at: "summary", summary } as const] : open!.career.data.phase === "event" ? [{ at: "event" } as const] : []), { at: "review", gameId: game.id }]);
  };
  const ui = useMemo<CareerUI | null>(() => open && {
    career: open.career, view, go, back, look, options, exit: onExit,
    act: (change) => { const out = change(open.career); setVersion((n) => n + 1); save(); return out; },
  }, [open, view, go, back, look, options, onExit, save, version]);
  // A new screen starts at the top, and the keyboard starts there too.
  const shown = useRef(view);
  useEffect(() => { if (shown.current === view) return; shown.current = view; frame.current?.scrollTo(0, 0); main.current?.focus({ preventScroll: true }); }, [view]);

  if (!open || !ui) return (
    <div className="menu career"><div className="menu-stage" aria-hidden="true" />{starting === null
      ? <Slots store={store} onNew={setStarting} onRemove={(slot) => live.delete(slot)} onBack={onExit} onOpen={async (slot) => { const s = await store.load(slot); if (!s) throw new Error("This slot is empty."); const career = live.get(slot) ?? Career.unpack(s.career); career.completeBag(); begin(career, slot, s.game !== null); }} />
      : <NewCareer onBack={() => setStarting(null)} onStart={(p: Person) => create(Career.create(p, newSeed()), starting)} />}</div>
  );
  const warning = unsaved && <p className="note bad c-unsaved" role="alert">Your career could not be saved: {unsaved} <button className="pill" onClick={save}>Try again</button></p>;
  const provide = (body: ReactNode) => <CareerContext.Provider value={ui}><CareerExtra.Provider value={{ unfinished }}>{body}</CareerExtra.Provider></CareerContext.Provider>, wait = <p className="c-muted c-wait">Loading…</p>;
  if (view.at === "play") return provide(<>{warning}<Guard onHome={() => go(HOME)}><Suspense fallback={wait}><CareerGame store={store} slot={open.slot} onDone={done} /></Suspense></Guard></>);
  const screen = () => {
    if (open.career.data.phase === "retired" && !AFTER.includes(view.at)) return <Retire onSuccessor={(p) => create(open.career.successor(p, newSeed()), open.slot)} />;
    switch (view.at) {
      case "home": return <Home />;
      case "calendar": return <Calendar />;
      case "event": return <EventPage />;
      case "summary": return <Summary summary={view.summary} />;
      case "training": return <Training />;
      case "review": return <ReviewScreen key={view.gameId} gameId={view.gameId} />;
      case "guide": return <Guide />;
      case "book": return <BookBrowser onBack={back} />;
      case "rankings": return <Rankings />;
      case "player": return <PlayerPage key={view.id} id={view.id} />;
      case "me": return <MyPage />;
      case "stats": return <StatsPage />;
      case "news": return <News />;
      case "games": return <Games />;
      case "hall": return <Hall />;
      case "retire": return <Retire onSuccessor={(p) => create(open.career.successor(p, newSeed()), open.slot)} />;
    }
  };
  return provide(
    <div className={`menu career inside at-${view.at}`} ref={frame}><div className="menu-stage" aria-hidden="true" />
      <div className="c-shell"><CareerNav />{warning}<main ref={main} tabIndex={-1}><Guard key={views.length + view.at} onHome={() => go(HOME)}><Suspense fallback={wait}>{screen()}</Suspense></Guard></main></div>
      <Coach />
    </div>,
  );
}
