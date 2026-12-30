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
    rolldownOptions: {
      input: ["index.html", "src/serviceWorker.ts"],
      output: {
        // A browser finds a new service worker by its address, so that one can't have a hash in it.
        entryFileNames: ({ name }) => (name === "serviceWorker" ? "serviceWorker.js" : "assets/[name]-[hash].js"),
      },
    },
  },
  server: {
    proxy: { "/api": proxyToServer, "/ws": proxyToServer },
  },
});
