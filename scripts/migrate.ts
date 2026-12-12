import { runMigrations } from "../src/db/migrate";

const url = process.env.DATABASE_OWNER_URL;
if (!url) throw new Error("DATABASE_OWNER_URL is not set");
await runMigrations(url);
console.log("Migrations applied");
