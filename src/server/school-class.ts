import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import type { Tx } from "@/db";
import { schools } from "@/db/schema";
import { academicYearStart } from "@/lib/academic-year";

export class SchoolClassError extends Error {}

/**
 * Validates city/school/grade and returns the class id for the current
 * academic year, creating an unverified class if nobody from it signed up yet.
 */
export async function resolveClass(tx: Tx, input: { cityId: string; schoolId: string; grade: number; letter: string }) {
  const [school] = await tx
    .select({ id: schools.id, minGrade: schools.minGrade, maxGrade: schools.maxGrade })
    .from(schools)
    .where(and(eq(schools.id, input.schoolId), eq(schools.cityId, input.cityId), eq(schools.isActive, true)));
  if (!school) throw new SchoolClassError("school_not_found");
  if (input.grade < school.minGrade || input.grade > school.maxGrade) throw new SchoolClassError("grade_out_of_range");
  const year = academicYearStart(new Date());
  const result = await tx.execute<{ id: string }>(
    sql`select app.ensure_class(${uuidv7()}::uuid, ${input.schoolId}::uuid, ${input.grade}::smallint, ${input.letter}, ${year}::smallint) as id`,
  );
  const id = result.rows[0]?.id;
  if (!id) throw new SchoolClassError("class_not_created");
  return id;
}
