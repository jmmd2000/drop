import { expect, test } from "./test";

const PAGES = [
  { address: "/", heading: "Drop" },
  { address: "/sign-in", heading: "Sign in" },
  { address: "/settings", heading: "Settings" },
  { address: "/no-such-page", heading: "Page not found" },
];

for (const { address, heading } of PAGES) {
  test(`${address} shows its page and breaks no security policy`, async ({ page }) => {
    const problems: string[] = [];
    page.on("console", message => {
      if (message.type() === "error" || message.type() === "warning") problems.push(message.text());
    });
    page.on("pageerror", error => problems.push(error.message));

    await page.goto(address);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
    expect(problems).toEqual([]);
  });
}

test("the policy stops a script and a style that aren't files of the site", async ({ page }) => {
  await page.goto("/");
  const result = await page.evaluate(() => {
    const script = document.createElement("script");
    script.textContent = "window.hasRun = true";
    document.head.append(script);
    document.body.insertAdjacentHTML("beforeend", '<p id="styled" style="color: rgb(1, 2, 3)">Text</p>');
    const styled = document.querySelector("#styled");
    return { hasRun: "hasRun" in window, colour: styled && getComputedStyle(styled).color };
  });
  expect(result.hasRun).toBe(false);
  expect(result.colour).not.toBe("rgb(1, 2, 3)");
});

test("every icon that the page and the installed app name is there", async ({ page, request }) => {
  await page.goto("/");
  const addresses = await page.locator('link[rel~="icon"], link[rel="apple-touch-icon"]').evaluateAll(links => links.map(link => (link as HTMLLinkElement).href));
  const manifest = (await (await request.get("/app.webmanifest")).json()) as { icons: { src: string }[] };
  addresses.push(...manifest.icons.map(icon => icon.src));
  expect(addresses).toHaveLength(6);
  for (const address of addresses) {
    const response = await request.get(address);
    expect(response.headers()["content-type"]).toContain("image/");
  }
});
