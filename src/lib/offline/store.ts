/**
 * Offline data on the device (IndexedDB). One record per account, keyed by the
 * account id; only the current account's record is kept. Holds no passwords,
 * tokens or secrets. Cleared on sign-out.
 */
import type { OfflineSnapshot } from "./types";

const DB = "nis-pulse-offline";
const STORE = "snapshots";
const META = "meta";
export const LAST_SYNC_KEY = "nis-pulse-last-sync";
export const PENDING_SIGNOUT_KEY = "nis-pulse-pending-signout";
/** Set while signing out so an in-flight sync cannot write the old account back after the wipe. */
export const SIGNED_OUT_KEY = "nis-pulse-signed-out";
export const SYNC_EVENT = "nis-pulse-synced";

export type StoredSnapshot = { userId: string; syncedAt: string; etag: string; data: OfflineSnapshot };

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "userId" });
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(stores: string[], mode: IDBTransactionMode, fn: (t: IDBTransaction) => IDBRequest<T> | void): Promise<T | undefined> {
  return open().then(
    (db) =>
      new Promise<T | undefined>((resolve, reject) => {
        const t = db.transaction(stores, mode);
        const req = fn(t);
        t.oncomplete = () => {
          db.close();
          resolve(req ? req.result : undefined);
        };
        t.onerror = () => {
          db.close();
          reject(t.error);
        };
      }),
  );
}

/** Saves the account's snapshot and removes every other account's data in one transaction. */
export async function saveSnapshot(s: StoredSnapshot) {
  // Checked inside the transaction: a sign-out that started meanwhile wins, whatever the timing.
  const signedOut = () => localStorage.getItem(SIGNED_OUT_KEY) !== null;
  if (signedOut()) return;
  await tx([STORE, META], "readwrite", (t) => {
    const store = t.objectStore(STORE);
    const keys = store.getAllKeys();
    keys.onsuccess = () => {
      const out = signedOut();
      for (const k of keys.result) if (out || k !== s.userId) store.delete(k);
      if (out) t.objectStore(META).delete("current");
      else {
        store.put(s);
        t.objectStore(META).put(s.userId, "current");
      }
    };
  });
  if (signedOut()) return;
  localStorage.setItem(LAST_SYNC_KEY, s.syncedAt);
  window.dispatchEvent(new Event(SYNC_EVENT));
}

export async function touchSnapshot(userId: string, syncedAt: string) {
  const cur = await getSnapshot(userId);
  if (cur) await saveSnapshot({ ...cur, syncedAt });
}

export async function getSnapshot(userId: string): Promise<StoredSnapshot | null> {
  return (await tx<StoredSnapshot>([STORE], "readonly", (t) => t.objectStore(STORE).get(userId))) ?? null;
}

/** The snapshot of the account that last used this device. */
export async function getCurrentSnapshot(): Promise<StoredSnapshot | null> {
  const userId = await tx<string>([META], "readonly", (t) => t.objectStore(META).get("current"));
  return userId ? getSnapshot(userId) : null;
}

/** Deletes all personal offline data (sign-out, account switch). */
export async function clearOfflineData() {
  localStorage.removeItem(LAST_SYNC_KEY);
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase(DB);
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
  });
  window.dispatchEvent(new Event(SYNC_EVENT));
}
