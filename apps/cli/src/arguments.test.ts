import { describe, expect, test } from "vitest";
import { parseCommand, parseSiteURL } from "./arguments";

describe("parseSiteURL", () => {
  test.each([
    ["drop.example.com", "https://drop.example.com"],
    ["https://drop.example.com/some/page", "https://drop.example.com"],
    ["localhost:3000", "http://localhost:3000"],
    ["http://127.0.0.1:3000", "http://127.0.0.1:3000"],
  ])("%s is %s", (site, expected) => {
    expect(parseSiteURL(site)).toBe(expected);
  });

  test.each(["http://drop.example.com", "http://localhost.example.com", "not a site"])("refuses %s", site => {
    expect(() => parseSiteURL(site)).toThrow();
  });
});

describe("parseCommand", () => {
  test("takes the server from the option, then the environment, then the sign-in", () => {
    const signedInSite = "https://one.example.com";
    const environmentSite = "two.example.com";
    expect(parseCommand(["send", "a.txt"], { signedInSite })).toEqual({ name: "send", siteURL: "https://one.example.com", filePaths: ["a.txt"], showsQRCode: true });
    expect(parseCommand(["send", "a.txt"], { signedInSite, environmentSite })).toMatchObject({ siteURL: "https://two.example.com" });
    expect(parseCommand(["send", "a.txt", "-s", "three.example.com"], { signedInSite, environmentSite })).toMatchObject({ siteURL: "https://three.example.com" });
  });

  test("takes the server and the code from a link", () => {
    const command = parseCommand(["receive", "https://drop.example.com/#75-rib-security"], { environmentSite: "other.example.com" });
    expect(command).toEqual({ name: "receive", siteURL: "https://drop.example.com", code: "75-rib-security", acceptWithoutAsking: false });
  });

  test("joins a code that was typed with spaces", () => {
    expect(parseCommand(["receive", "75", "rib", "security", "-s", "localhost"], {})).toMatchObject({ code: "75 rib security" });
  });

  test("asks for a server when there is none", () => {
    expect(() => parseCommand(["send", "a.txt"], {})).toThrow(/Which server/);
  });

  test("shows the usage for a command that is not complete", () => {
    expect(() => parseCommand(["send"], {})).toThrow(/Usage/);
  });
});
