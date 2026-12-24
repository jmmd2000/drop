import { DropError } from "../format/errors";

interface Reader<Item> {
  resolve: (item: Item) => void;
  reject: (error: Error) => void;
}

/** Turns events into something that can be awaited: `push` adds an item, and `next` waits for one. */
export class AsyncQueue<Item> {
  private readonly items: Item[] = [];
  private readonly readers: Reader<Item>[] = [];
  private readonly limit: number;
  private endedBy: Error | null = null;

  /** The queue fails when more than `limit` items are waiting to be read. */
  constructor(limit = Infinity) {
    this.limit = limit;
  }

  /** Why the queue ended, or null while it's open. */
  get failure(): Error | null {
    return this.endedBy;
  }

  push(item: Item): void {
    if (this.endedBy) return;
    const reader = this.readers.shift();
    if (reader) {
      reader.resolve(item);
    } else if (this.items.length < this.limit) {
      this.items.push(item);
    } else {
      this.fail(new DropError("corrupt", "The other side sent more than it's allowed to before an answer"));
    }
  }

  /** Ends the queue. Items already in it can still be read, and then every read fails with this error. */
  fail(error: Error): void {
    if (this.endedBy) return;
    this.endedBy = error;
    for (const reader of this.readers.splice(0)) {
      reader.reject(error);
    }
  }

  /** Ends the queue like `fail`, and drops the items that haven't been read. */
  failNow(error: Error): void {
    this.items.length = 0;
    this.fail(error);
  }

  next(): Promise<Item> {
    const item = this.items.shift();
    if (item !== undefined) return Promise.resolve(item);
    if (this.endedBy) return Promise.reject(this.endedBy);
    return new Promise((resolve, reject) => this.readers.push({ resolve, reject }));
  }
}
