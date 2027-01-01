/** What every career screen shares: the career, a way to change it, and where to go next. */
import { createContext, useContext } from "react";
import type { Career, EventSummary } from "../../career/career";
import type { Options } from "../store";
import type { Look } from "../themes";

export type CareerView =
  | { readonly at: "home" } | { readonly at: "calendar" } | { readonly at: "event" } | { readonly at: "training" } | { readonly at: "rankings" } | { readonly at: "news" }
  | { readonly at: "me" } | { readonly at: "stats" } | { readonly at: "player"; readonly id: number } | { readonly at: "games" } | { readonly at: "review"; readonly gameId: number }
  | { readonly at: "play" } | { readonly at: "summary"; readonly summary: EventSummary } | { readonly at: "hall" } | { readonly at: "retire" } | { readonly at: "book" } | { readonly at: "guide" };
export interface CareerUI {
  readonly career: Career;
  /** Does something to the career, saves it and redraws. Errors are thrown on to the caller. */
  act<T>(change: (c: Career) => T): T;
  readonly view: CareerView;
  go(view: CareerView): void;
  back(): void;
  readonly look: Look; readonly options: Options;
  /** Back to the main menu. Everything is already saved. */
  exit(): void;
}
export const CareerContext = createContext<CareerUI | null>(null);
export function useCareer(): CareerUI {
  const c = useContext(CareerContext);
  if (!c) throw new Error("Not inside a career");
  return c;
}
