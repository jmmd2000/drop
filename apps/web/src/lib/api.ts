import { apiErrorSchema, whoAmISchema, type APIErrorCode, type SignInRequest, type WhoAmI } from "@drop/protocol/client";

/** Why a request failed. The server gave a reason, or it couldn't be reached. */
export type APIFailure = APIErrorCode | "serverUnreachable";

/** Posts to the site's own API. Resolves with why it failed, or null when it worked. */
async function post(path: string, body: unknown): Promise<APIFailure | null> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    return "serverUnreachable";
  }
  if (response.ok) return null;
  const result = apiErrorSchema.safeParse(await response.json().catch(() => null));
  return result.success ? result.data.error : "serverUnreachable";
}

/** Who the server takes this browser for. Nobody, if it can't be asked. */
export async function getWhoAmI(): Promise<WhoAmI> {
  try {
    const response = await fetch("/api/me");
    return whoAmISchema.parse(await response.json());
  } catch {
    return { role: "nobody" };
  }
}

export function signIn(password: string): Promise<APIFailure | null> {
  const request: SignInRequest = { password, client: "browser" };
  return post("/sign-in", request);
}
