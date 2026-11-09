import { describe, expect, test } from "vitest";
import { createCode, isValidRoomNumber, luhnCheckDigit, makeRoomNumber, parseCode } from "./code";

describe("room numbers", () => {
  test("the check digit matches a published Luhn example", () => {
    expect(luhnCheckDigit("7992739871")).toBe(3);
  });

  test("the check digit catches any single wrong digit in every room number", () => {
    const missed: string[] = [];
    for (let room = 1; room <= 999; room++) {
      const roomNumber = makeRoomNumber(room);
      for (let position = 0; position < roomNumber.length; position++) {
        for (let digit = 0; digit <= 9; digit++) {
          const mistyped = roomNumber.slice(0, position) + digit + roomNumber.slice(position + 1);
          if (mistyped !== roomNumber && isValidRoomNumber(mistyped)) {
            missed.push(`${mistyped} for ${roomNumber}`);
          }
        }
      }
    }
    expect(missed).toEqual([]);
  });

  test("refuses things that are not room numbers", () => {
    for (const text of ["", "7", "abc", "075", "12345"]) {
      expect(isValidRoomNumber(text)).toBe(false);
    }
  });

  test("refuses rooms outside 1 to 999", () => {
    expect(() => makeRoomNumber(0)).toThrow(RangeError);
    expect(() => makeRoomNumber(1000)).toThrow(RangeError);
  });
});

describe("codes", () => {
  const roomNumber = makeRoomNumber(7);

  test("a new code parses back to itself", () => {
    const code = createCode(roomNumber);
    expect(parseCode(code)).toEqual({ ok: true, code, roomNumber });
  });

  test("accepts capitals, spaces and hyphens, and gives back the normal form", () => {
    expect(parseCode(`  ${roomNumber} Zebra -  ZOO `)).toEqual({ ok: true, code: `${roomNumber}-zebra-zoo`, roomNumber });
  });

  test("refuses a word that isn't in the list", () => {
    expect(parseCode(`${roomNumber}-zebra-zoom`)).toEqual({ ok: false, problem: "word", badWord: "zoom" });
  });

  test("refuses a room number with a wrong check digit", () => {
    expect(parseCode("76-zebra-zoo")).toEqual({ ok: false, problem: "roomNumber" });
  });

  test("refuses the wrong number of parts", () => {
    expect(parseCode(`${roomNumber}-zebra`)).toEqual({ ok: false, problem: "format" });
    expect(parseCode(`${roomNumber}-zebra-zoo-extra`)).toEqual({ ok: false, problem: "format" });
  });
});
