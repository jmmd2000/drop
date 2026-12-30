import { randomInt } from "node:crypto";
import { HIGHEST_ROOM, makeRoomNumber, type TransferRole } from "@drop/protocol/server";
import type { Identity } from "../access/accessControl";
import type { Client } from "./client";

/** One code that nobody has joined yet. This is the only record of it. */
export interface WaitingRoom {
  roomNumber: string;
  owner: Client;
  /** Who the owner is, as it was when the room opened. */
  identity: Identity;
  /** What the owner will do with the files. Whoever joins has to do the other. */
  role: TransferRole;
  expiryTimer: NodeJS.Timeout;
}

/** Every code that is waiting for someone to join. */
export class WaitingRooms {
  private readonly rooms = new Map<string, WaitingRoom>();
  private readonly limit: number;
  private readonly onExpired: (room: WaitingRoom) => void;

  constructor(limit: number, onExpired: (room: WaitingRoom) => void) {
    this.limit = limit;
    this.onExpired = onExpired;
  }

  get count(): number {
    return this.rooms.size;
  }

  /** Opens a room with a random free number, or returns null when there is no space. */
  open(owner: Client, identity: Identity, role: TransferRole, lifetimeMs: number): WaitingRoom | null {
    if (this.rooms.size >= this.limit) return null;
    const roomNumber = this.pickFreeNumber();

    const expiryTimer = setTimeout(() => {
      this.close(room);
      this.onExpired(room);
    }, lifetimeMs);
    const room: WaitingRoom = { roomNumber, owner, identity, role, expiryTimer };
    this.rooms.set(roomNumber, room);
    return room;
  }

  /** Every room, as a copy, so rooms can be closed while going through it. */
  all(): WaitingRoom[] {
    return [...this.rooms.values()];
  }

  find(roomNumber: string): WaitingRoom | null {
    return this.rooms.get(roomNumber) ?? null;
  }

  /** Frees the room's number. Closing a room twice does nothing, even if its number has a new owner by then. */
  close(room: WaitingRoom): void {
    clearTimeout(room.expiryTimer);
    if (this.rooms.get(room.roomNumber) === room) {
      this.rooms.delete(room.roomNumber);
    }
  }

  private pickFreeNumber(): string {
    const everyNumber = Array.from({ length: HIGHEST_ROOM }, (_, index) => makeRoomNumber(index + 1));
    const freeNumbers = everyNumber.filter(roomNumber => !this.rooms.has(roomNumber));
    const picked = freeNumbers[randomInt(freeNumbers.length)];
    if (picked === undefined) throw new Error("Every room number is taken");
    return picked;
  }
}
