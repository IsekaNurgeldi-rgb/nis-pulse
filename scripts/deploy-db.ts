/**
 * Build-time database step for hosted deploys (Vercel + Neon):
 * 1. ensures the restricted runtime role nis_app exists (password from NIS_APP_PASSWORD),
 * 2. applies migrations, 3. seeds reference data. Idempotent; runs as the DB owner.
 * Skipped when DATABASE_OWNER_URL is not set (e.g. local builds).
 */
import { Pool } from "pg";
import { copyDatabase } from "./copy-db";
import { runMigrations } from "../src/db/migrate";
import { seedReferenceData } from "../src/db/seed";
import { seedDefaultCalendar } from "../src/db/seed-calendar";
import { seedDemoAccount } from "../src/db/seed-demo";
import { ownerDatabaseUrl } from "../src/db/urls";

const ownerUrl = ownerDatabaseUrl();
const appPassword = process.env.NIS_APP_PASSWORD;

if (!ownerUrl) {
  console.log("deploy-db: no owner database URL, skipping");
  process.exit(0);
}
if (!appPassword || appPassword.length < 16) throw new Error("NIS_APP_PASSWORD must be set (16+ chars)");

const pool = new Pool({ connectionString: ownerUrl, max: 1 });
try {
  const { rows } = await pool.query("SELECT 1 FROM pg_roles WHERE rolname = 'nis_app'");
  const pw = appPassword.replace(/'/g, "''");
  const attrs = "LOGIN NOSUPERUSER NOINHERIT NOCREATEDB NOCREATEROLE NOBYPASSRLS";
  await pool.query(
    rows.length ? `ALTER ROLE nis_app PASSWORD '${pw}'` : `CREATE ROLE nis_app ${attrs} PASSWORD '${pw}'`,
  );
  const db = (await pool.query("SELECT current_database() AS d")).rows[0].d as string;
  await pool.query(`GRANT CONNECT ON DATABASE "${db.replace(/"/g, '""')}" TO nis_app`);
} finally {
  await pool.end();
}
await runMigrations(ownerUrl);
// Region move: with DB_COPY_FROM_OLD=1 and the old database connected under the
// OLD_ prefix, copy all its rows once into this (still empty) database.
if (process.env.DB_COPY_FROM_OLD === "1") {
  const oldUrl = process.env.OLD_DATABASE_URL_UNPOOLED || process.env.OLD_POSTGRES_URL_NON_POOLING;
  if (!oldUrl) throw new Error("DB_COPY_FROM_OLD=1 but the old database URL is not set");
  if (new URL(oldUrl).host === new URL(ownerUrl).host) throw new Error("copy-db: old and new database are the same");
  const copied = await copyDatabase(oldUrl, ownerUrl);
  if (copied) console.log(`deploy-db: copied ${copied.rows} rows from ${copied.tables} tables of the old database`);
}
const schools = await seedReferenceData(ownerUrl);
console.log(`deploy-db: role ok, migrations applied, ${schools} schools seeded`);
// Demo student (public login on the start page). Never blocks a deploy.
const demoPool = new Pool({ connectionString: ownerUrl, max: 1 });
try {
  if (await seedDefaultCalendar(demoPool)) console.log("deploy-db: default 2026-27 calendar added (unconfirmed)");
  await seedDemoAccount(demoPool);
  console.log("deploy-db: demo account refreshed");
} catch (e) {
  console.error("deploy-db: demo account skipped:", e);
} finally {
  await demoPool.end();
}
