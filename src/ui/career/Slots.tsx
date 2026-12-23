/** The three careers on this device, and the form that starts a new one. */
import { useCallback, useEffect, useRef, useState } from "react";
import type { CareerSave, Person } from "../../career/career";
import { SLOTS, type CareerStore, type Slot } from "../../career/store";
import { COUNTRIES } from "../../players/names";
import type { Title } from "../../players/pool";
import { USER } from "../../tournament/types";
import { Plate } from "../Plate";
import { loadProfile } from "../store";
import { Confirm, dateText } from "./career-parts";

export type Store = CareerStore<CareerSave, unknown>;
type Found = { readonly career: CareerSave; readonly game: boolean } | { readonly error: string } | null;
const COLOURS: readonly (readonly [string, string])[] = [["#2a62b4", "#8fbcf5"], ["#8f1f19", "#ffb4a8"], ["#1b6340", "#7fe0a8"], ["#5a34a6", "#c9a7ff"], ["#7a5a0c", "#ffe08a"], ["#111317", "#c9ccd3"], ["#0c646d", "#7fe5ee"], ["#8a1f5c", "#ff9fd4"]];
// Only countries with players in the league: a rival, a team and a national championship all come from yours.
const HOMES = COUNTRIES.map((c) => c.country).sort();
const say = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function Slots({ store, onOpen, onNew, onRemove, onBack }: { store: Store; onOpen: (slot: Slot) => Promise<void>; onNew: (slot: Slot) => void; onRemove: (slot: Slot) => void; onBack: () => void }) {
  const [found, setFound] = useState<readonly Found[] | null>(null), [problem, setProblem] = useState<string | null>(null), [busy, setBusy] = useState(false), picker = useRef<HTMLInputElement>(null), into = useRef<Slot>(1);
  const look = useCallback(async () => setFound(await Promise.all(SLOTS.map(async (s): Promise<Found> => { try { const x = await store.load(s); return x && { career: x.career, game: x.game !== null }; } catch (e) { return { error: say(e) }; } }))), [store]);
  useEffect(() => { void look(); }, [look]);
  const work = async (job: () => Promise<void>) => { setBusy(true); setProblem(null); try { await job(); } catch (e) { setProblem(say(e)); } setBusy(false); };
  const save = (slot: Slot, name: string) => work(async () => {
    const url = URL.createObjectURL(new Blob([await store.exportText(slot)], { type: "application/json" })), a = document.createElement("a");
    a.href = url; a.download = `chess-career-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  });
  return (
    <div className="menu-panel narrow menu-fade">
      <div className="setup-head"><button className="menu-back" onClick={onBack}>← Back</button><h2 className="menu-heading">Career</h2><span className="menu-back ghost">← Back</span></div>
      {problem && <p className="note bad" role="alert">{problem}</p>}
      <input ref={picker} type="file" accept=".json,application/json" hidden onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void work(async () => { await store.importText(into.current, await file.text()); await look(); }); }} />
      {!found ? <p className="c-muted">Looking for your careers…</p> : SLOTS.map((slot, i) => {
        const at = found[i]!;
        const remove = <Confirm label="Delete" disabled={busy} ask="Delete this career for good? It cannot be brought back." yes="Delete" onYes={() => void work(async () => { onRemove(slot); await store.remove(slot); await look(); })} />;
        if (!at) return <section key={slot} className="c-card c-slot"><h3>Slot {slot}: empty</h3><div className="wrap"><button className="btn btn-gold" disabled={busy} onClick={() => onNew(slot)}>New career</button><button className="pill" disabled={busy} onClick={() => { into.current = slot; picker.current?.click(); }}>Import from a file</button></div></section>;
        if ("error" in at) return <section key={slot} className="c-card c-slot"><h3>Slot {slot}</h3><p className="c-no">This career cannot be opened. {at.error}</p><div className="wrap">{remove}</div></section>;
        const { person, phase, world, summary } = at.career, me = world.league.whole.find((p) => p.id === USER);
        return <section key={slot} className="c-card c-slot">
          <Plate name={person.name} country={person.country} main={person.main} accent={person.accent} title={(me?.title ?? summary?.title ?? "") as Title} elo={me?.ratings.classical ?? summary?.finalElo ?? 0} line={phase === "retired" ? "retired" : phase === "placement" ? "placement games" : dateText(world)} />
          <div className="wrap"><button className="btn btn-gold" disabled={busy} onClick={() => void work(() => onOpen(slot))}>{at.game ? "Continue your game" : phase === "retired" ? "Look back" : "Continue"}</button><button className="pill" disabled={busy} onClick={() => void save(slot, person.name)}>Export to a file</button>{remove}</div>
        </section>;
      })}
    </div>
  );
}

export function NewCareer({ onStart, onBack, note }: { onStart: (p: Person) => void; onBack: () => void; note?: string }) {
  const [old] = useState(loadProfile), [name, setName] = useState(note ? "" : old?.name ?? ""), [country, setCountry] = useState(old && HOMES.includes(old.country) ? old.country : "United States"), [age, setAge] = useState("16"), [colours, setColours] = useState<readonly [string, string]>(COLOURS[0]!), [quick, setQuick] = useState(false);
  const years = Number(age), ready = name.trim() !== "" && Number.isInteger(years) && years >= 12 && years <= 40;
  return (
    <form className="menu-panel narrow menu-fade" onSubmit={(e) => { e.preventDefault(); if (ready) onStart({ name: name.trim(), country, age: years, main: colours[0], accent: colours[1], quick }); }}>
      <h2 className="menu-heading">New career</h2>
      {note && <p className="c-muted">{note}</p>}
      <Plate name={name} country={country} main={colours[0]} accent={colours[1]} elo={1200} line="rating to be found" />
      <label className="field"><span>Name</span><input autoFocus maxLength={24} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="field"><span>Country</span><select value={country} onChange={(e) => setCountry(e.target.value)}>{HOMES.map((c) => <option key={c}>{c}</option>)}</select></label>
      <label className="field"><span>Age, 12 to 40</span><input type="number" inputMode="numeric" min={12} max={40} value={age} onChange={(e) => setAge(e.target.value)} /></label>
      <div className="field"><span>Plate colours</span><div className="wrap">{COLOURS.map((s, i) => <button type="button" key={s[0]} aria-label={`Colour ${i + 1}`} aria-pressed={colours === s} className={`round${colours === s ? " on" : ""}`} style={{ background: s[0], borderColor: s[1] }} onClick={() => setColours(s)} />)}</div></div>
      <div className="field"><span>Game length</span><div className="menu-toggle"><button type="button" className={quick ? "" : "on"} aria-pressed={!quick} onClick={() => setQuick(false)}>Real</button><button type="button" className={quick ? "on" : ""} aria-pressed={quick} onClick={() => setQuick(true)}>Quick</button></div>
        <small className="c-muted">{quick ? "Classical games and Speed Chess matches get a quarter of their usual time. Rapid and blitz stay as they are." : "Every event uses its real time control. The biggest classical games give each side two hours or more."} You cannot change this later.</small></div>
      <p className="c-muted">You start with five placement games of 15 minutes each, to find your rating.</p>
      <div className="wrap"><button type="button" className="menu-back" onClick={onBack}>← Back</button><button className="menu-big-button small" disabled={!ready}>Start</button></div>
    </form>
  );
}
