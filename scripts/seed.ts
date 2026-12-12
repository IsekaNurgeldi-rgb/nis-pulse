import { seedReferenceData } from "../src/db/seed";

const url = process.env.DATABASE_OWNER_URL;
if (!url) throw new Error("DATABASE_OWNER_URL is not set");
const schools = await seedReferenceData(url);
console.log(`Seed done: ${schools} schools`);
