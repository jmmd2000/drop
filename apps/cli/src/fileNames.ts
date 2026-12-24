import { MAX_FILE_NAME_BYTES } from "@drop/protocol/client";

/** Windows opens a device when a file has one of these names, whatever its extension. */
const WINDOWS_DEVICE_NAME = /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]|conin\$|conout\$)(\..*)?$/i;

function cutToBytes(text: string, maximumBytes: number): string {
  let result = "";
  for (const character of text) {
    if (Buffer.byteLength(result + character) > maximumBytes) break;
    result += character;
  }
  return result;
}

/**
 * Turns a name from the other side into one that is safe to create in a folder. The name can be an attack,
 * so this keeps only what comes after the last slash, and removes what Windows doesn't allow.
 */
export function safeFileName(name: string): string {
  const lastPart = name.split(/[/\\]/).at(-1) ?? "";
  const cleaned = lastPart
    .replace(/[<>:"|?*]/g, "")
    .replace(/^[\s.]+/, "")
    .replace(/[\s.]+$/, "");
  if (cleaned === "") return "file";
  return cutToBytes(WINDOWS_DEVICE_NAME.test(cleaned) ? `_${cleaned}` : cleaned, MAX_FILE_NAME_BYTES);
}

/** Adds a number before the extension: photo.jpg becomes photo (2).jpg. */
export function numberedFileName(name: string, number: number): string {
  const dotIndex = name.lastIndexOf(".");
  const stem = dotIndex > 0 ? name.slice(0, dotIndex) : name;
  const ending = ` (${number})${dotIndex > 0 ? name.slice(dotIndex) : ""}`;
  return cutToBytes(stem, MAX_FILE_NAME_BYTES - Buffer.byteLength(ending)) + ending;
}
