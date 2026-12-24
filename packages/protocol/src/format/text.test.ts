import { expect, test } from "vitest";
import { formatBytes, formatDuration } from "./text";

test.each([
  [0, "0 B"],
  [999, "999 B"],
  [1000, "1.0 KB"],
  [999_960, "1.0 MB"],
  [1_073_741_824, "1.1 GB"],
])("%i bytes is %s", (bytes, text) => {
  expect(formatBytes(bytes)).toBe(text);
});

test.each([
  [0.2, "1 s"],
  [59.4, "59 s"],
  [59.6, "1 min"],
  [3570, "1 h"],
  [4800, "1 h 20 min"],
])("%d seconds is %s", (seconds, text) => {
  expect(formatDuration(seconds)).toBe(text);
});
