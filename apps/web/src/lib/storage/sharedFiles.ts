/**
 * Files that another app shared with Drop. The service worker keeps them on the device until the page takes them.
 * A database can hold a file with its name and type, and it writes a large one to the disk.
 */

const DATABASE_NAME = "shared";
const STORE_NAME = "files";
/** There is one share at a time, and a new one takes the place of the last. */
const KEY = "latest";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("The database didn't open"));
  });
}

/** Runs one change, and resolves with its result once that is safely saved. */
async function change<Result>(run: (store: IDBObjectStore) => IDBRequest<Result>): Promise<Result> {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      const request = run(transaction.objectStore(STORE_NAME));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error ?? new Error("The change wasn't saved"));
    });
  } finally {
    database.close();
  }
}

/** Fails when there is no space for them. */
export async function keepSharedFiles(files: File[]): Promise<void> {
  await change(store => store.put(files, KEY));
}

export async function removeSharedFiles(): Promise<void> {
  await change(store => store.delete(KEY));
}

/** Takes the files out. The page can still read them, and they are gone for good once it closes. */
export async function takeSharedFiles(): Promise<File[]> {
  const files = await change<File[] | undefined>(store => store.get(KEY));
  await removeSharedFiles();
  return files ?? [];
}
