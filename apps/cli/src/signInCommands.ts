import { apiErrorSchema, tokenResponseSchema, type APIErrorCode, type SignInRequest } from "@drop/protocol/client";
import { printStatus } from "./output";
import { readPassword } from "./readPassword";
import { removeSignIn, saveSignIn, type SignIn } from "./savedSignIn";

const MESSAGES: Partial<Record<APIErrorCode, string>> = {
  busy: "The server is busy. Try again soon.",
  otherSite: "That is not the server's public address. Use the one in its settings.",
  rateLimited: "Too many wrong passwords. Wait 15 minutes, then try again.",
  signInRequired: "This sign-in has already ended. Sign in again with: drop login",
  wrongPassword: "That is the wrong password.",
};

/** What to say when a request fails. The body is whatever the server sent back. */
function messageForFailure(body: unknown, siteURL: string): string {
  const error = apiErrorSchema.safeParse(body).data?.error;
  return (error && MESSAGES[error]) ?? `${siteURL} didn't answer like a Drop server. Check the address.`;
}

/** Posts to the site's API, and gives what it answers. Throws a message for the person when it fails. */
async function post(siteURL: string, path: string, options: { body?: SignInRequest; token?: string }): Promise<unknown> {
  // The server takes changes only from its own address.
  const headers: Record<string, string> = { "content-type": "application/json", origin: siteURL };
  if (options.token) headers.authorization = `Bearer ${options.token}`;

  let response: Response;
  try {
    response = await fetch(`${siteURL}/api${path}`, { method: "POST", headers, body: JSON.stringify(options.body) });
  } catch {
    throw new Error("The server can't be reached. Check its address and your connection.");
  }
  const answer: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(messageForFailure(answer, siteURL));
  return answer;
}

/** Signs in to a site, and remembers it for the next commands. */
export async function runLogin(siteURL: string): Promise<void> {
  const answer = await post(siteURL, "/sign-in", { body: { password: await readPassword(), client: "commandLine" } });
  const result = tokenResponseSchema.safeParse(answer);
  if (!result.success) throw new Error(messageForFailure(answer, siteURL));
  await saveSignIn({ siteURL, token: result.data.token });
  printStatus(`Signed in to ${siteURL}.`);
}

/** Forgets this computer's sign-in. Everywhere means that the server ends all the others too. */
export async function runLogout(signIn: SignIn | null, isEverywhere: boolean): Promise<void> {
  if (isEverywhere) {
    if (!signIn) throw new Error("Sign in first, so that the server knows it's you.");
    // The token stays here until the server has agreed, so this can be tried again.
    await post(signIn.siteURL, "/sign-out-everywhere", { token: signIn.token });
  }
  await removeSignIn();
  printStatus(isEverywhere ? "Signed out everywhere." : "Signed out.");
}
