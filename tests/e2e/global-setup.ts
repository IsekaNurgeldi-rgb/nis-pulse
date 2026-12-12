import { Pool } from "pg";

/**
 * Sign-up is rate limited per IP. Every e2e run comes from the same address,
 * so clear the counters first to keep reruns deterministic.
 */
export default async function globalSetup() {
  const url = process.env.DATABASE_OWNER_URL;
  if (!url) return;
  const pool = new Pool({ connectionString: url, max: 1 });
  try {
    await pool.query("delete from rate_limits");
  } finally {
    await pool.end();
  }
}
