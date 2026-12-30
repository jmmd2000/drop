import { DEFAULT_LIMITS } from "@drop/protocol/client";
import { request } from "@playwright/test";
import { OWNER_PASSWORD, SLOW_SITE_URL } from "./site";

/** Gives each transfer on the slow site one megabyte a second, the way an owner does in the settings. */
export default async function slowDownSite(): Promise<void> {
  const owner = await request.newContext({ baseURL: SLOW_SITE_URL, extraHTTPHeaders: { origin: SLOW_SITE_URL } });
  await owner.post("/api/sign-in", { data: { password: OWNER_PASSWORD, client: "browser" }, failOnStatusCode: true });
  await owner.put("/api/transfers/limits", { data: { ...DEFAULT_LIMITS, maxMBPerSecond: 1 }, failOnStatusCode: true });
  await owner.dispose();
}
