import "server-only";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { cities, schools } from "@/db/schema";
import { pickLocalized } from "@/i18n/localized";

/** Cities and active schools, names already in the requested language. */
export async function getSchoolDirectory(locale: string) {
  const [cityRows, schoolRows] = await Promise.all([
    db.select().from(cities).orderBy(asc(cities.sortOrder)),
    db.select().from(schools).orderBy(asc(schools.slug)),
  ]);
  return {
    cities: cityRows.map((c) => ({ id: c.id, name: pickLocalized(c.name, locale) })),
    schools: schoolRows
      .filter((s) => s.isActive)
      .map((s) => ({
        id: s.id,
        cityId: s.cityId,
        name: pickLocalized(s.name, locale),
        minGrade: s.minGrade,
        maxGrade: s.maxGrade,
      })),
  };
}
