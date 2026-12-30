import {
  apiErrorSchema,
  buildSchema,
  createdInviteSchema,
  inviteListSchema,
  statsSchema,
  transferStatusSchema,
  whoAmISchema,
  type APIErrorCode,
  type Build,
  type InviteSummary,
  type NewInviteRequest,
  type SignInRequest,
  type Stats,
  type StatsRange,
  type TransferLimits,
  type TransferStatus,
  type WhoAmI,
} from "@drop/protocol/client";

/** Why a request failed. The server gave a reason, or it didn't answer like it should. */
export type APIFailure = APIErrorCode | "serverUnreachable";

export type APIResult<Data> = { ok: true; data: Data } | { ok: false; failure: APIFailure };

/** Anything with a Zod schema's `parse`. */
interface Parser<Data> {
  parse(value: unknown): Data;
}

const nothing: Parser<void> = { parse: () => undefined };

/** Calls the site's own API, and checks what comes back. */
async function callAPI<Data>(method: string, path: string, parser: Parser<Data>, body?: unknown): Promise<APIResult<Data>> {
  try {
    const response = await fetch(`/api${path}`, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const answer: unknown = response.status === 204 ? null : await response.json();
    if (!response.ok) return { ok: false, failure: apiErrorSchema.parse(answer).error };
    return { ok: true, data: parser.parse(answer) };
  } catch {
    return { ok: false, failure: "serverUnreachable" };
  }
}

/** Who the server takes this browser for. Nobody, if it can't be asked. */
export async function getWhoAmI(): Promise<WhoAmI> {
  const result = await callAPI("GET", "/me", whoAmISchema);
  return result.ok ? result.data : { role: "nobody" };
}

export function signIn(password: string): Promise<APIResult<void>> {
  const request: SignInRequest = { password, client: "browser" };
  return callAPI("POST", "/sign-in", nothing, request);
}

export function signOut(): Promise<APIResult<void>> {
  return callAPI("POST", "/sign-out", nothing);
}

/** Ends every sign-in of the owner, on every device. */
export function signOutEverywhere(): Promise<APIResult<void>> {
  return callAPI("POST", "/sign-out-everywhere", nothing);
}

/** What the server runs. */
export function getBuild(): Promise<APIResult<Build>> {
  return callAPI("GET", "/health", buildSchema);
}

/** How much the server was used over the last days. */
export function getStats(range: StatsRange): Promise<APIResult<Stats>> {
  return callAPI("GET", `/stats?days=${range}`, statsSchema);
}

/** Whether transfers are paused, their limits, and how much has moved today. */
export function getTransferStatus(): Promise<APIResult<TransferStatus>> {
  return callAPI("GET", "/transfers/status", transferStatusSchema);
}

export function setTransfersPaused(isPaused: boolean): Promise<APIResult<TransferStatus>> {
  return callAPI("PUT", "/transfers/paused", transferStatusSchema, { isPaused });
}

export function setTransferLimits(limits: TransferLimits): Promise<APIResult<TransferStatus>> {
  return callAPI("PUT", "/transfers/limits", transferStatusSchema, limits);
}

/** Signs this browser in as the guest of an invite. The secret comes from the invite's link. */
export function openInvite(secret: string): Promise<APIResult<void>> {
  return callAPI("POST", "/invites/open", nothing, { secret });
}

export async function listInvites(): Promise<APIResult<InviteSummary[]>> {
  const result = await callAPI("GET", "/invites", inviteListSchema);
  return result.ok ? { ok: true, data: result.data.invites } : result;
}

/** Makes an invite and gives its link, which can't be had again. */
export async function createInvite(request: NewInviteRequest): Promise<APIResult<string>> {
  const result = await callAPI("POST", "/invites", createdInviteSchema, request);
  return result.ok ? { ok: true, data: result.data.link } : result;
}

export function revokeInvite(id: string): Promise<APIResult<void>> {
  return callAPI("DELETE", `/invites/${id}`, nothing);
}
