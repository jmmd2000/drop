import { apiErrorSchema, tokenResponseSchema, type APIErrorCode, type SignInRequest } from "@drop/protocol/client";
import { printStatus } from "./output";
import { readPassword } from "./readPassword";
import { removeSignIn, saveSignIn } from "./savedSignIn";

const MESSAGES: Partial<Record<APIErrorCode, string>> = {
  busy: "The server is busy. Try again soon.",
  otherSite: "That is not the server's public address. Use the one in its settings.",
  rateLimited: "Too many wrong passwords. Wait 15 minutes, then try again.",
  wrongPassword: "That is the wrong password.",
};

/** What to say when a request fails. The body is whatever the server sent back. */
function messageForFailure(body: unknown, siteURL: string): string {
  const error = apiErrorSchema.safeParse(body).data?.error;
  return (error && MESSAGES[error]) ?? `${siteURL} didn't answer like a Drop server. Check the address.`;
}

async function requestToken(siteURL: string, password: string): Promise<string> {
  const request: SignInRequest = { password, client: "commandLine" };
  let response: Response;
  try {
    response = await fetch(`${siteURL}/api/sign-in`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: siteURL },
      body: JSON.stringify(request),
    });
  } catch {
    throw new Error("The server can't be reached. Check its address and your connection.");
  }
  const body: unknown = await response.json().catch(() => null);
  const result = tokenResponseSchema.safeParse(body);
  if (!response.ok || !result.success) throw new Error(messageForFailure(body, siteURL));
  return result.data.token;
}

/** Signs in to a site, and remembers it for the next commands. */
export async function runLogin(siteURL: string): Promise<void> {
  const token = await requestToken(siteURL, await readPassword());
  await saveSignIn({ siteURL, token });
  printStatus(`Signed in to ${siteURL}.`);
}

export async function runLogout(): Promise<void> {
  await removeSignIn();
  printStatus("Signed out.");
}
