import "server-only";
import { db } from "./client";
import { runAsUser, type Tx } from "./rls";

export { db };
export type { Tx };

/** Shorthand for runAsUser on the app connection. */
export function withUser<T>(userId: string, fn: (tx: Tx) => Promise<T>) {
  return runAsUser(db, userId, fn);
}
