import { PROTOCOL_VERSION, type InviteSummary, type NewInviteRequest } from "@drop/protocol/server";
import { afterEach, describe, expect, test } from "vitest";
import { startTestApp, type TestApp } from "../testing/startTestApp";
import { TestClient } from "../testing/testClient";

const PUBLIC_ORIGIN = "https://drop.example.com";
const newInvite: NewInviteRequest = { label: "Sam", maxSends: 3, days: 7, maxGBPerSend: 5 };
let app: TestApp;

async function start(settings: Record<string, string> = {}): Promise<void> {
  app = await startTestApp({ PUBLIC_ORIGIN, ...settings });
}

afterEach(() => app.stop());

function callAPI(method: string, path: string, { body, headers }: { body?: unknown; headers?: Record<string, string> } = {}): Promise<Response> {
  return fetch(`http://localhost:${app.port}/api${path}`, {
    method,
    headers: { "content-type": "application/json", origin: PUBLIC_ORIGIN, ...headers },
    body: JSON.stringify(body),
  });
}

function asOwner(): Record<string, string> {
  return { authorization: `Bearer ${app.ownerToken}` };
}

async function makeInvite(): Promise<string> {
  const response = await callAPI("POST", "/invites", { body: newInvite, headers: asOwner() });
  const { link } = (await response.json()) as { link: string };
  const [address, secret = ""] = link.split("#");
  expect(address).toBe(`${PUBLIC_ORIGIN}/invite`);
  return secret;
}

async function openInvite(secret: string, headers: Record<string, string> = {}): Promise<Response> {
  return callAPI("POST", "/invites/open", { body: { secret }, headers });
}

test("a guest who opens an invite is signed in for its life, and can start a transfer", async () => {
  await start();
  const response = await openInvite(await makeInvite());
  expect(response.status).toBe(204);
  const setCookie = response.headers.get("set-cookie") ?? "";
  expect(setCookie).toMatch(/^drop_guest=.*HttpOnly/);
  const expires = Date.parse(/Expires=([^;]+)/.exec(setCookie)?.[1] ?? "");
  expect((expires - Date.now()) / 86_400_000).toBeCloseTo(7, 1);

  const [cookie = ""] = setCookie.split(";");
  const whoAmI = await (await callAPI("GET", "/me", { headers: { cookie } })).json();
  expect(whoAmI).toMatchObject({ role: "guest", invite: { state: "active", sendsLeft: 3, maxBytesPerSend: 5_000_000_000 } });

  const client = await TestClient.connect(app, { headers: { cookie } });
  client.sendJSON({ type: "claim", version: PROTOCOL_VERSION });
  await expect.poll(() => client.messages.map(message => message.type)).toEqual(["claimed"]);
});

describe("the owner", () => {
  test("sees each invite with its sends, its end and its state", async () => {
    await start();
    await makeInvite();
    const response = await callAPI("GET", "/invites", { headers: asOwner() });
    const { invites } = (await response.json()) as { invites: InviteSummary[] };
    expect(invites).toMatchObject([{ label: "Sam", maxSends: 3, usedSends: 0, state: "active" }]);
  });

  test("stays the owner after opening an invite in the same browser", async () => {
    await start();
    const setCookie = (await openInvite(await makeInvite())).headers.get("set-cookie") ?? "";
    const [guestCookie = ""] = setCookie.split(";");
    const response = await callAPI("GET", "/me", { headers: { cookie: `${guestCookie}; drop_owner=${app.ownerToken}` } });
    expect(await response.json()).toEqual({ role: "owner", isPaused: false });
  });

  test.each([{ maxSends: 0 }, { maxSends: 101 }, { days: 91 }, { maxGBPerSend: 21 }, { label: "  " }])("can't make an invite outside the limits: %j", async change => {
    await start();
    const response = await callAPI("POST", "/invites", { body: { ...newInvite, ...change }, headers: asOwner() });
    expect(response.status).toBe(400);
  });
});

test("guests and strangers can't make or list invites", async () => {
  await start();
  const setCookie = (await openInvite(await makeInvite())).headers.get("set-cookie") ?? "";
  const [guestCookie = ""] = setCookie.split(";");
  for (const cookie of ["", guestCookie]) {
    expect((await callAPI("GET", "/invites", { headers: { cookie } })).status).toBe(401);
    expect((await callAPI("POST", "/invites", { body: newInvite, headers: { cookie } })).status).toBe(401);
  }
});

test("a guest stays signed in when the owner signs out everywhere", async () => {
  await start();
  const setCookie = (await openInvite(await makeInvite())).headers.get("set-cookie") ?? "";
  const [cookie = ""] = setCookie.split(";");
  const client = await TestClient.connect(app, { headers: { cookie } });
  expect((await callAPI("POST", "/sign-out-everywhere", { headers: asOwner() })).status).toBe(204);
  expect(await (await callAPI("GET", "/me", { headers: { cookie } })).json()).toMatchObject({ role: "guest" });
  client.sendJSON({ type: "claim", version: PROTOCOL_VERSION });
  await expect.poll(() => client.messages.map(message => message.type)).toEqual(["claimed"]);
});

test("wrong secrets lock out an address, but not for the owner's password", async () => {
  await start({ TRUSTED_PROXIES: "1" });
  const secret = await makeInvite();
  const address = { "x-forwarded-for": "1.1.1.1" };
  for (let attempt = 0; attempt < 10; attempt++) {
    expect((await openInvite("wrong", address)).status).toBe(404);
  }
  expect((await openInvite(secret, address)).status).toBe(429);
  expect((await openInvite(secret, { "x-forwarded-for": "2.2.2.2" })).status).toBe(204);
  const signIn = await callAPI("POST", "/sign-in", { body: { password: "wrong", client: "browser" }, headers: address });
  expect(signIn.status).toBe(401);
});
