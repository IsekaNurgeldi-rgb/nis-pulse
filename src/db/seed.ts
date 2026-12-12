import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";
import { CITY_SEED, SCHOOL_SEED } from "./seed-data";
import { SUBJECT_SEED } from "./seed-subjects";

/** Idempotent: inserts missing cities and schools, never overwrites admin edits. */
export async function seedReferenceData(ownerUrl: string) {
  const pool = new Pool({ connectionString: ownerUrl, max: 1 });
  const db = drizzle(pool, { schema, casing: "snake_case" });
  try {
    await db
      .insert(schema.cities)
      .values(CITY_SEED.map((c, i) => ({ slug: c.slug, name: c.name, sortOrder: i })))
      .onConflictDoNothing({ target: schema.cities.slug });
    const cityRows = await db.select({ id: schema.cities.id, slug: schema.cities.slug }).from(schema.cities);
    const cityId = new Map(cityRows.map((c) => [c.slug, c.id]));
    await db
      .insert(schema.schools)
      .values(
        SCHOOL_SEED.map((s) => {
          const id = cityId.get(s.city);
          if (!id) throw new Error(`Unknown city ${s.city}`);
          return { slug: s.slug, cityId: id, profile: s.profile, name: s.name };
        }),
      )
      .onConflictDoNothing({ target: schema.schools.slug });
    await db
      .insert(schema.subjects)
      .values(SUBJECT_SEED.map((x, i) => ({ ...x, sortOrder: i })))
      .onConflictDoNothing({ target: schema.subjects.code });
    const [{ count }] = await db.execute<{ count: string }>(sql`select count(*)::text as count from schools`).then((r) => r.rows);
    return Number(count);
  } finally {
    await pool.end();
  }
}
