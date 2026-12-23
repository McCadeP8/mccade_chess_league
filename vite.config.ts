import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Built for GitHub Pages, which serves the game under the repository's name.
// The poker game uses 5173, so the league gets its own port and both can run at once.
export default defineConfig(({ command, isPreview }) => ({
  base: command === "build" || isPreview ? "/mccade_chess_league/" : "/",
  plugins: [react()],
  server: { port: 5180, strictPort: true },
}));
