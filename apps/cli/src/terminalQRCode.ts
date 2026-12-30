import { encode } from "uqr";

/** Scanners need a clear border. Two squares are enough for a phone, and keep the code small. */
const BORDER_SQUARES = 2;

/** Black on bright white in every terminal theme, because some scanners can't read the opposite. */
const BLACK_ON_WHITE = "\x1b[30;107m";
const RESET = "\x1b[0m";

/** Draws a QR code with characters that each hold two squares, one above the other. */
export function drawQRCode(text: string): string[] {
  const { data } = encode(text, { ecc: "L", border: BORDER_SQUARES });
  const lines: string[] = [];
  for (let y = 0; y < data.length; y += 2) {
    const upper = data[y] ?? [];
    const lower = data[y + 1] ?? [];
    lines.push(upper.map((isDark, x) => pickCharacter(isDark, lower[x] ?? false)).join(""));
  }
  return lines;
}

function pickCharacter(isUpperDark: boolean, isLowerDark: boolean): string {
  if (isUpperDark) return isLowerDark ? "█" : "▀";
  return isLowerDark ? "▄" : " ";
}

/** Shows a QR code on standard error. It shows only in a terminal that is wide enough. */
export function printQRCode(text: string): void {
  const lines = drawQRCode(text);
  if (!process.stderr.isTTY || process.stderr.columns < (lines[0]?.length ?? 0)) return;
  for (const line of lines) process.stderr.write(`${BLACK_ON_WHITE}${line}${RESET}\n`);
}
