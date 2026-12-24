import { describe, expect, test } from "vitest";
import { limitKeyFor, readClientAddress } from "./clientAddress";

describe("readClientAddress", () => {
  test("takes the last forwarded entry behind a proxy, so a made-up one changes nothing", () => {
    expect(readClientAddress("6.6.6.6, 1.2.3.4", "172.18.0.2", 1)).toBe("1.2.3.4");
  });

  test("ignores the header when there is no proxy", () => {
    expect(readClientAddress("6.6.6.6", "1.2.3.4", 0)).toBe("1.2.3.4");
  });

  test.each([undefined, "", "1.2.3.4, ", "unknown"])("finds no address behind a proxy when the header is %j", header => {
    expect(readClientAddress(header, "172.18.0.2", 1)).toBeNull();
  });
});

describe("limitKeyFor", () => {
  test.each([
    ["1.2.3.4", "1.2.3.4"],
    ["::ffff:1.2.3.4", "1.2.3.4"],
    ["2a0a:4cc0:c1:9f76:84d3:c9ff:fe41:7f1e", "2a0a:4cc0:c1:9f76"],
    ["2A0A:4CC0:00C1:9F76::1", "2a0a:4cc0:c1:9f76"],
    ["2a0a::1", "2a0a:0:0:0"],
    ["fe80::1%eth0", "fe80:0:0:0"],
    ["::1", "0:0:0:0"],
  ])("%s counts as %s", (address, key) => {
    expect(limitKeyFor(address)).toBe(key);
  });
});
