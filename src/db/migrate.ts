import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

/** Applies migrations with the owner connection. Used by scripts and tests. */
export async function runMigrations(ownerUrl: string) {
  const pool = new Pool({ connectionString: ownerUrl, max: 1 });
  try {
    await migrate(drizzle(pool), { migrationsFolder: new URL("./migrations", import.meta.url).pathname });
  } finally {
    await pool.end();
  }
}
