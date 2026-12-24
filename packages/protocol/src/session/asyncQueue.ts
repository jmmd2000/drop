interface Reader<Item> {
  resolve: (item: Item) => void;
  reject: (error: Error) => void;
}

/** Turns events into something that can be awaited: `push` adds an item, and `next` waits for one. */
export class AsyncQueue<Item> {
  private readonly items: Item[] = [];
  private readonly readers: Reader<Item>[] = [];
  private failure: Error | null = null;

  push(item: Item): void {
    if (this.failure) return;
    const reader = this.readers.shift();
    if (reader) {
      reader.resolve(item);
    } else {
      this.items.push(item);
    }
  }

  /** Ends the queue. Items already in it can still be read, and then every read fails with this error. */
  fail(error: Error): void {
    if (this.failure) return;
    this.failure = error;
    for (const reader of this.readers.splice(0)) {
      reader.reject(error);
    }
  }

  next(): Promise<Item> {
    const item = this.items.shift();
    if (item !== undefined) return Promise.resolve(item);
    if (this.failure) return Promise.reject(this.failure);
    return new Promise((resolve, reject) => this.readers.push({ resolve, reject }));
  }
}
