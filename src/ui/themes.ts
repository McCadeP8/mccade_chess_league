import type { CSSProperties } from "react";
import type { PieceSet } from "./pieces";

export interface BoardTheme { readonly id: string; readonly name: string; readonly light: string; readonly dark: string; readonly frame: string; readonly coord: string; readonly texture?: "wood" | "marble" | "glow"; readonly room: string }
export const BOARDS: readonly BoardTheme[] = [
  { id: "league", name: "League Blue", light: "#dce7f7", dark: "#3f6fb5", frame: "#050a1a", coord: "#9fc0f0", room: "#14254f" },
  { id: "walnut", name: "Walnut", light: "#ecd0a2", dark: "#9a6237", frame: "#3a1f10", coord: "#e8c898", texture: "wood", room: "#38241a" },
  { id: "tournament", name: "Tournament", light: "#eeeed5", dark: "#5f8f4e", frame: "#1c2d19", coord: "#cfe0bd", room: "#17351f" },
  { id: "marble", name: "Marble Hall", light: "#f1efec", dark: "#8c9299", frame: "#2c3036", coord: "#d9dde2", texture: "marble", room: "#2a3040" },
  { id: "rosewood", name: "Rosewood", light: "#f0d9c4", dark: "#8c3b38", frame: "#2e0f12", coord: "#f0c4b4", texture: "wood", room: "#3a151d" },
  { id: "sunset", name: "Sunset", light: "#ffe3c2", dark: "#e07a5f", frame: "#4a1f36", coord: "#ffd2b0", room: "#5a2745" },
  { id: "glacier", name: "Glacier", light: "#e9f7fb", dark: "#63a9bd", frame: "#0d2c3a", coord: "#c5eaf3", texture: "marble", room: "#12404f" },
  { id: "neon", name: "Neon Night", light: "#3b3363", dark: "#1a1533", frame: "#0a0716", coord: "#c69bff", texture: "glow", room: "#3a1466" },
];

export interface Side { readonly fill: string; readonly shade: string; readonly edge: string }
export interface PieceColors { readonly id: string; readonly name: string; readonly w: Side; readonly b: Side }
export const PIECE_COLORS: readonly PieceColors[] = [
  { id: "ivory", name: "Ivory & Ebony", w: { fill: "#fffaf0", shade: "#d9ccb4", edge: "#3b3126" }, b: { fill: "#4a4a52", shade: "#1c1c21", edge: "#08080a" } },
  { id: "wood", name: "Boxwood & Walnut", w: { fill: "#f6d9a0", shade: "#d1a25a", edge: "#5a3814" }, b: { fill: "#5f311a", shade: "#33180a", edge: "#1d0c04" } },
  { id: "royal", name: "Gold & Navy", w: { fill: "#ffe9a3", shade: "#d9a521", edge: "#4d3400" }, b: { fill: "#31539c", shade: "#14264f", edge: "#060c1c" } },
  { id: "crimson", name: "Pearl & Crimson", w: { fill: "#ffffff", shade: "#cdd3e0", edge: "#333a4a" }, b: { fill: "#c0343c", shade: "#701319", edge: "#2b0407" } },
  { id: "jade", name: "Cream & Jade", w: { fill: "#fbf5df", shade: "#d3c79a", edge: "#3e3a22" }, b: { fill: "#1f8a68", shade: "#0b4433", edge: "#031a13" } },
  { id: "arcade", name: "Cyan & Magenta", w: { fill: "#9ff6ff", shade: "#2fb5d0", edge: "#062a38" }, b: { fill: "#ff5fc0", shade: "#a01f7d", edge: "#2c0326" } },
];

export interface Look { readonly board: string; readonly set: PieceSet; readonly colors: string }
export const DEFAULT_LOOK: Look = { board: "league", set: "staunton", colors: "ivory" };
/** Boards, shapes and colours that go well together. */
export const PRESETS: readonly { readonly name: string; readonly look: Look }[] = [
  { name: "League Night", look: DEFAULT_LOOK },
  { name: "The Study", look: { board: "walnut", set: "staunton", colors: "wood" } },
  { name: "Grandmaster Hall", look: { board: "tournament", set: "staunton", colors: "ivory" } },
  { name: "High Roller", look: { board: "marble", set: "token", colors: "royal" } },
  { name: "Arcade", look: { board: "neon", set: "pixel", colors: "arcade" } },
  { name: "Miami", look: { board: "sunset", set: "modern", colors: "crimson" } },
];

export const boardOf = (id: string) => BOARDS.find((b) => b.id === id) ?? BOARDS[0]!;
export function lookStyle(look: Look): CSSProperties {
  const b = boardOf(look.board), c = PIECE_COLORS.find((x) => x.id === look.colors) ?? PIECE_COLORS[0]!;
  return {
    "--light": b.light, "--dark": b.dark, "--frame": b.frame, "--coord": b.coord, "--room": b.room,
    "--w-fill": c.w.fill, "--w-shade": c.w.shade, "--w-edge": c.w.edge, "--b-fill": c.b.fill, "--b-shade": c.b.shade, "--b-edge": c.b.edge,
  } as CSSProperties;
}
