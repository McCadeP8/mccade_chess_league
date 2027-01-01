/** The review of a quick game: the career's review screen, fed from the quick games. */
import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { Player } from "../players/pool";
import { GameViewer } from "./career/ReviewScreen";
import { asStored, lookAt, onLooks, reviewQuick, scanOf } from "./quickLook";
import type { GameRecord, Options } from "./store";
import type { Look } from "./themes";
import "./career/career.css";

export function QuickReview({ game, player, look, options, onBack }: { game: GameRecord; player?: Player; look: Look; options: Options; onBack: () => void }) {
  const found = useSyncExternalStore(onLooks, () => lookAt(game.date), () => undefined), growing = useSyncExternalStore(onLooks, () => scanOf(game.date), () => undefined);
  useEffect(() => reviewQuick(game), [game]);
  const shown = useMemo(() => asStored(game, found, player), [game, found, player]);
  return <div className="menu career"><div className="menu-stage" aria-hidden="true" /><GameViewer game={shown} growing={growing} waiting={!found?.review} look={look} options={options} back={onBack} /></div>;
}
