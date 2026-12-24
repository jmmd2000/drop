import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite";

const SERVER_URL = "http://localhost:3000";

/** The server only takes changes from its own address, and in development the page is on another port. */
const proxyToServer = { target: SERVER_URL, ws: true, headers: { origin: SERVER_URL } };

export default defineConfig({
  plugins: [svelte()],
  build: {
    // Small files would otherwise become data: URLs, which the content security policy blocks.
    assetsInlineLimit: 0,
  },
  server: {
    proxy: { "/api": proxyToServer, "/ws": proxyToServer },
  },
});
