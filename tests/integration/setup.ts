import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { runMigrations } from "@/db/migrate";
import * as schema from "@/db/schema";
import { seedReferenceData } from "@/db/seed";

export const OWNER_URL = process.env.TEST_DATABASE_OWNER_URL;
export const APP_URL = process.env.TEST_DATABASE_URL;
export const hasDb = Boolean(OWNER_URL && APP_URL);

/** Drops everything in the test database and applies migrations + seed. */
export async function resetDatabase() {
  const pool = new Pool({ connectionString: OWNER_URL, max: 1 });
  await pool.query("drop schema if exists public cascade; drop schema if exists app cascade; drop schema if exists drizzle cascade; create schema public;");
  await pool.end();
  await runMigrations(OWNER_URL!);
  await seedReferenceData(OWNER_URL!);
}

export function connect(url: string) {
  const pool = new Pool({ connectionString: url, max: 4 });
  return { pool, db: drizzle(pool, { schema, casing: "snake_case" }) };
}

/** Creates an account directly (as Better Auth would) and returns its id. */
export async function createUser(owner: Pool, name: string) {
  const id = uuidv7();
  await owner.query("insert into users (id, name, email) values ($1, $2, $3)", [id, name, `${id}@example.test`]);
  return id;
}
