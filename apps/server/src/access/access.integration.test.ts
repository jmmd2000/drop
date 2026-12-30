import { PROTOCOL_VERSION } from "@drop/protocol/server";
import { afterEach, describe, expect, test } from "vitest";
import { OWNER_PASSWORD, startTestApp, type TestApp } from "../testing/startTestApp";
import { TestClient } from "../testing/testClient";

const PUBLIC_ORIGIN = "https://drop.example.com";
let app: TestApp;

async function start(settings: Record<string, string> = {}): Promise<void> {
  app = await startTestApp({ PUBLIC_ORIGIN, ...settings });
}

afterEach(() => app.stop());

interface PostOptions {
  body?: unknown;
  headers?: Record<string, string>;
}

function post(path: string, { body, headers }: PostOptions = {}): Promise<Response> {
  return fetch(`http://localhost:${app.port}/api${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: PUBLIC_ORIGIN, ...headers },
    body: JSON.stringify(body),
  });
}

function signIn(password: string, client = "browser", headers: Record<string, string> = {}): Promise<Response> {
  return post("/sign-in", { body: { password, client }, headers });
}

async function whoAmI(cookie: string): Promise<unknown> {
  const response = await fetch(`http://localhost:${app.port}/api/me`, { headers: { cookie } });
  return response.json();
}

describe("signing in from a browser", () => {
  test("gives a cookie that no script can read, for 30 days", async () => {
    await start();
    const response = await signIn(OWNER_PASSWORD);
    expect(response.status).toBe(204);
    const setCookie = response.headers.get("set-cookie") ?? "";
    expect(setCookie).toMatch(/^drop_owner=/);
    for (const attribute of ["HttpOnly", "Secure", "SameSite=Strict", "Path=/", "Max-Age=2592000"]) {
      expect(setCookie).toContain(attribute);
    }

    const [cookie = ""] = setCookie.split(";");
    await expect(whoAmI(cookie)).resolves.toEqual({ role: "owner", isPaused: false });
    await expect(whoAmI("drop_owner=made.up")).resolves.toEqual({ role: "nobody" });
    await expect(whoAmI("")).resolves.toEqual({ role: "nobody" });
  });

  test("works without https on this computer, where the browser would drop a secure cookie", async () => {
    await start({ PUBLIC_ORIGIN: "http://localhost:3000" });
    const response = await signIn(OWNER_PASSWORD, "browser", { origin: "http://localhost:3000" });
    expect(response.headers.get("set-cookie")).not.toContain("Secure");
  });
});

test("signing in from the command line gives a token and no cookie", async () => {
  await start();
  const response = await signIn(OWNER_PASSWORD, "commandLine");
  expect(response.headers.get("set-cookie")).toBeNull();
  const { token } = (await response.json()) as { token: string };
  const [body = ""] = token.split(".");
  const { expiresAt } = JSON.parse(Buffer.from(body, "base64url").toString()) as { expiresAt: number };
  expect((expiresAt - Date.now()) / 86_400_000).toBeCloseTo(365, 1);
});

describe("a claim", () => {
  async function answerTo(claim: (client: TestClient) => void, cookie = ""): Promise<string> {
    const client = await TestClient.connect(app, { headers: { cookie } });
    claim(client);
    await expect.poll(() => client.messages.length).toBe(1);
    const [answer] = client.messages;
    return answer?.type === "error" ? answer.code : (answer?.type ?? "nothing");
  }

  test("needs a sign-in, from a cookie or a token", async () => {
    await start();
    const claimWithNothing = (client: TestClient) => client.sendJSON({ type: "claim", version: PROTOCOL_VERSION });
    const cookie = (await signIn(OWNER_PASSWORD)).headers.get("set-cookie")?.split(";")[0];
    const { token } = (await (await signIn(OWNER_PASSWORD, "commandLine")).json()) as { token: string };

    expect(await answerTo(claimWithNothing, cookie)).toBe("claimed");
    expect(await answerTo(client => client.sendClaim(token))).toBe("claimed");

    expect(await answerTo(claimWithNothing)).toBe("signInRequired");
    expect(await answerTo(client => client.sendClaim(`${token}x`))).toBe("signInRequired");
    expect(await answerTo(client => client.sendClaim(app.access.owner.createToken(-1)))).toBe("signInRequired");
  });

  test("checks the cookie again, so an open socket can't outlive its sign-in", async () => {
    await start();
    const cookie = `drop_owner=${app.access.owner.createToken(100)}`;
    const waitThenClaim = (client: TestClient) => void setTimeout(() => client.sendJSON({ type: "claim", version: PROTOCOL_VERSION }), 150);
    expect(await answerTo(waitThenClaim, cookie)).toBe("signInRequired");
  });

  test("is all that needs one, so a stranger can join", async () => {
    await start();
    const owner = await TestClient.connect(app);
    const stranger = await TestClient.connect(app);
    stranger.join(await owner.claim());
    await expect.poll(() => stranger.messages).toEqual([{ type: "paired" }]);
  });
});

describe("signing out everywhere", () => {
  test("ends every owner sign-in, and closes the owner's open sockets with a reason", async () => {
    await start();
    const token = app.ownerToken;
    const waiting = await TestClient.connect(app);
    await waiting.claim();
    const sender = await TestClient.connect(app);
    const stranger = await TestClient.connect(app);
    stranger.join(await sender.claim());
    const onlyConnected = await TestClient.connect(app, { headers: { cookie: `drop_owner=${token}` } });

    const response = await post("/sign-out-everywhere", { headers: { authorization: `Bearer ${token}` } });
    expect(response.status).toBe(204);
    for (const client of [waiting, sender, onlyConnected]) {
      await expect.poll(() => client.isClosed).toBe(true);
      expect(client.messages.at(-1)).toEqual({ type: "error", code: "signedOut" });
    }
    await expect.poll(() => stranger.messages.at(-1)).toEqual({ type: "peerLeft" });
    await expect(whoAmI(`drop_owner=${token}`)).resolves.toEqual({ role: "nobody" });
  });

  test("leaves a stranger's open socket alone, and a stranger can't do it", async () => {
    await start();
    const stranger = await TestClient.connect(app);
    expect((await post("/sign-out-everywhere")).status).toBe(401);
    expect((await post("/sign-out-everywhere", { headers: { authorization: "Bearer made.up" } })).status).toBe(401);
    expect((await post("/sign-out-everywhere", { headers: { authorization: `Bearer ${app.ownerToken}` } })).status).toBe(204);
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(stranger.isClosed).toBe(false);
  });
});

describe("wrong passwords", () => {
  test("lock out one address after five, even with the right one, and nobody else", async () => {
    await start({ TRUSTED_PROXIES: "1" });
    const attacker = { "x-forwarded-for": "1.1.1.1" };
    const answers = await Promise.all(Array.from({ length: 8 }, () => signIn("wrong", "browser", attacker)));
    expect(answers.map(answer => answer.status).sort()).toEqual([401, 401, 401, 401, 401, 429, 429, 429]);
    expect((await signIn(OWNER_PASSWORD, "browser", attacker)).status).toBe(429);
    expect((await signIn(OWNER_PASSWORD, "browser", { "x-forwarded-for": "2.2.2.2" })).status).toBe(204);
  });

  test("are forgotten after the right one", async () => {
    await start();
    for (let round = 0; round < 2; round++) {
      for (let attempt = 0; attempt < 4; attempt++) {
        expect((await signIn("wrong")).status).toBe(401);
      }
      expect((await signIn(OWNER_PASSWORD)).status).toBe(204);
    }
  });
});

test("a flood of sign-ins from many addresses is refused once enough are waiting", async () => {
  await start({ TRUSTED_PROXIES: "1" });
  const answers = await Promise.all(Array.from({ length: 40 }, (_, index) => signIn("wrong", "browser", { "x-forwarded-for": `1.1.1.${index}` })));
  const refused = answers.filter(answer => answer.status === 503);
  expect(refused.length).toBeGreaterThan(0);
  expect((await signIn(OWNER_PASSWORD, "browser", { "x-forwarded-for": "2.2.2.2" })).status).toBe(204);
});

test.each([[{}], [{ origin: "https://evil.example.com" }]])("a change that doesn't come from the site is refused: %j", async (headers: Record<string, string>) => {
  await start();
  const response = await fetch(`http://localhost:${app.port}/api/sign-in`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify({ password: OWNER_PASSWORD, client: "browser" }),
  });
  expect(response.status).toBe(403);
});
