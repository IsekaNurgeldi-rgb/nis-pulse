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

const pool = globalForDb.nisPool ?? createPool();
if (process.env.NODE_ENV !== "production") globalForDb.nisPool = pool;

/**
 * Connection as the restricted nis_app role. Personal tables return nothing
 * through it unless you go through withUser().
 */
export const db: Database = drizzle(pool, { schema, casing: "snake_case" });
