import { WORDS } from "./wordList";

const KNOWN_WORDS = new Set(WORDS);
export const HIGHEST_ROOM = 999;

export type ParsedCode = { ok: true; code: string; roomNumber: string } | { ok: false; problem: "format" } | { ok: false; problem: "roomNumber" } | { ok: false; problem: "word"; badWord: string };

/** Works out the Luhn check digit for a string of digits. */
export function luhnCheckDigit(digits: string): number {
  let sum = 0;
  let doubleDigit = true;
  for (let index = digits.length - 1; index >= 0; index--) {
    let value = Number(digits[index]);
    if (doubleDigit) {
      value *= 2;
      if (value > 9) {
        value -= 9;
      }
    }
    sum += value;
    doubleDigit = !doubleDigit;
  }
  return (10 - (sum % 10)) % 10;
}

/** Makes the room number for a room from 1 to 999: the room with its check digit on the end. Throws for any other room. */
export function makeRoomNumber(room: number): string {
  if (!Number.isInteger(room) || room < 1 || room > HIGHEST_ROOM) {
    throw new RangeError(`A room must be from 1 to ${HIGHEST_ROOM}, not ${room}`);
  }

  const digits = String(room);
  return digits + luhnCheckDigit(digits);
}

export function isValidRoomNumber(roomNumber: string): boolean {
  if (!/^[1-9]\d{1,3}$/.test(roomNumber)) {
    return false;
  }
  const digits = roomNumber.slice(0, -1);
  const checkDigit = Number(roomNumber.slice(-1));
  return luhnCheckDigit(digits) === checkDigit;
}

export function createCode(roomNumber: string): string {
  const randomNumbers = crypto.getRandomValues(new Uint32Array(2));
  // 2^32 divides evenly by 2,048, so each word has an equal chance.
  const words = Array.from(randomNumbers, randomNumber => wordAt(randomNumber % WORDS.length));
  return [roomNumber, ...words].join("-");
}

function wordAt(index: number): string {
  const word = WORDS[index];
  if (word === undefined) throw new RangeError(`There is no word at index ${index}`);
  return word;
}

export function parseCode(input: string): ParsedCode {
  const parts = input
    .trim()
    .toLowerCase()
    .split(/[\s-]+/);
  const [roomNumber, firstWord, secondWord, ...extraParts] = parts;
  if (roomNumber === undefined || firstWord === undefined || secondWord === undefined || extraParts.length > 0) {
    return { ok: false, problem: "format" };
  }
  if (!isValidRoomNumber(roomNumber)) {
    return { ok: false, problem: "roomNumber" };
  }
  for (const word of [firstWord, secondWord]) {
    if (!KNOWN_WORDS.has(word)) {
      return { ok: false, problem: "word", badWord: word };
    }
  }
  return { ok: true, code: `${roomNumber}-${firstWord}-${secondWord}`, roomNumber };
}
