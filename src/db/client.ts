import "server-only";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";
import { runtimeDatabaseUrl } from "./urls";

export type Database = NodePgDatabase<typeof schema>;

const globalForDb = globalThis as unknown as { nisPool?: Pool };

function createPool() {
  const connectionString = runtimeDatabaseUrl();
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  return new Pool({ connectionString, max: Number(process.env.DATABASE_POOL_MAX ?? 10) });
}

let instance: Database | undefined;

/** Created on first use, so `next build` works without DATABASE_URL. */
function getDb(): Database {
  if (!instance) {
    const pool = globalForDb.nisPool ?? createPool();
    if (process.env.NODE_ENV !== "production") globalForDb.nisPool = pool;
    instance = drizzle(pool, { schema, casing: "snake_case" });
  }
  return instance;
}

/**
 * Connection as the restricted nis_app role. Personal tables return nothing
 * through it unless you go through withUser().
 */
export const db: Database = new Proxy({} as Database, {
  get(_target, prop) {
    const real = getDb();
    const value = Reflect.get(real, prop, real);
    return typeof value === "function" ? value.bind(real) : value;
  },
});
