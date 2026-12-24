import { HIGHEST_ROOM } from "@drop/protocol/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Client } from "./client";
import { WaitingRooms, type WaitingRoom } from "./waitingRooms";

const LIFETIME_MS = 1000;
const owner = {} as Client;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function openRoom(rooms: WaitingRooms): WaitingRoom {
  const room = rooms.open(owner, { kind: "owner" });
  if (!room) throw new Error("No room was free");
  return room;
}

test("a room number that is given out again can't be closed by its old owner", () => {
  const rooms = new WaitingRooms(HIGHEST_ROOM, LIFETIME_MS, () => undefined);
  const opened = Array.from({ length: HIGHEST_ROOM }, () => openRoom(rooms));
  expect(new Set(opened.map(room => room.roomNumber)).size).toBe(HIGHEST_ROOM);

  const [oldRoom] = opened as [WaitingRoom];
  rooms.close(oldRoom);
  const newRoom = openRoom(rooms);
  expect(newRoom.roomNumber).toBe(oldRoom.roomNumber);

  rooms.close(oldRoom);
  expect(rooms.find(newRoom.roomNumber)).toBe(newRoom);
});

test("a room that closes never expires", () => {
  const expired: WaitingRoom[] = [];
  const rooms = new WaitingRooms(2, LIFETIME_MS, room => expired.push(room));
  const closedEarly = openRoom(rooms);
  const leftOpen = openRoom(rooms);
  rooms.close(closedEarly);

  vi.advanceTimersByTime(LIFETIME_MS);
  expect(expired).toEqual([leftOpen]);
  expect(rooms.count).toBe(0);
});
