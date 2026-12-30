import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";

const ONE_YEAR_SECONDS = 31_536_000;

/**
 * Tells the browser to run only what the site ships as a file, and to talk only to this server. A script or a
 * style that someone manages to slip into a page then does nothing.
 */
export const siteHeaders = secureHeaders({
  contentSecurityPolicy: {
    defaultSrc: ["'none'"],
    scriptSrc: ["'self'"],
    styleSrc: ["'self'"],
    fontSrc: ["'self'"],
    imgSrc: ["'self'"],
    connectSrc: ["'self'"],
    workerSrc: ["'self'"],
    manifestSrc: ["'self'"],
    baseUri: ["'none'"],
    formAction: ["'none'"],
    frameAncestors: ["'none'"],
  },
  permissionsPolicy: { camera: false, microphone: false, geolocation: false },
  strictTransportSecurity: `max-age=${ONE_YEAR_SECONDS}`,
});

/** Serves the built site from a folder. */
export function createSite(sitePath: string): Hono {
  const site = new Hono();

  // A file in here has a hash of its content in its name, so it never changes.
  site.use("/assets/*", serveStatic({ root: sitePath, onFound: (_path, context) => context.header("Cache-Control", `public, max-age=${ONE_YEAR_SECONDS}, immutable`) }));
  site.all("/assets/*", context => context.notFound());

  site.use("*", async (context, next) => {
    await next();
    context.header("Cache-Control", "no-cache");
    context.header("X-Robots-Tag", "noindex");
  });
  // Where the invites were before the settings page.
  site.get("/invites", context => context.redirect("/settings"));
  // Shared files belong with the service worker, on the device. If a browser has lost it, nothing of what comes is read.
  site.post("/share", context => {
    context.header("Connection", "close");
    return context.redirect("/share", 303);
  });
  site.use("*", serveStatic({ root: sitePath }));
  // Every page is the same file, which picks what to show from the address.
  site.get("*", serveStatic({ root: sitePath, path: "index.html" }));
  return site;
}
