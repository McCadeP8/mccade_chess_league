import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The poker game uses 5173, so the league gets its own port and both can run at once.
export default defineConfig({ plugins: [react()], server: { port: 5180, strictPort: true } });
