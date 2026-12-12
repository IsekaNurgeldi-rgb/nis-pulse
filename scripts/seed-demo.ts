/** Rebuilds the demo student locally: pnpm db:demo */
import { Pool } from "pg";
import { seedDemoAccount } from "../src/db/seed-demo";

const url = process.env.DATABASE_OWNER_URL;
if (!url) throw new Error("DATABASE_OWNER_URL is not set");
const pool = new Pool({ connectionString: url, max: 1 });
try {
  console.log(await seedDemoAccount(pool));
} finally {
  await pool.end();
}
