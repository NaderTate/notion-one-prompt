import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Frontend runs on Vite's default port (5173 = APP_URL). /api and /ws are
// proxied to the backend so the app is single-origin (no CORS, no hardcoded
// backend host baked into the client — survives a port change).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": { target: "http://localhost:4000", changeOrigin: true },
      "/ws": { target: "ws://localhost:4000", ws: true },
    },
  },
});
