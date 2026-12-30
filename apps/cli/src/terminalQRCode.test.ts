import jsQR from "jsqr";
import { expect, test } from "vitest";
import { drawQRCode } from "./terminalQRCode";

const PIXELS_PER_SQUARE = 4;

/** Reads the drawn characters the way a camera would. */
function scan(lines: string[]): string | undefined {
  const rows = lines.flatMap(line => [Array.from(line, character => "█▀".includes(character)), Array.from(line, character => "█▄".includes(character))]);
  const width = (rows[0]?.length ?? 0) * PIXELS_PER_SQUARE;
  const height = rows.length * PIXELS_PER_SQUARE;
  const pixels = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const isDark = rows[Math.floor(y / PIXELS_PER_SQUARE)]?.[Math.floor(x / PIXELS_PER_SQUARE)];
      if (isDark) pixels.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 3);
    }
  }
  return jsQR(pixels, width, height)?.data;
}

test.each(["http://localhost:3000/#1-a-b", "https://drop.a-rather-long-subdomain.example.com/#9985-mountain-umbrella"])("a camera can read %s, and it fits in 80 columns", link => {
  const lines = drawQRCode(link);
  expect(scan(lines)).toBe(link);
  expect(lines[0]?.length).toBeLessThanOrEqual(80);
});
