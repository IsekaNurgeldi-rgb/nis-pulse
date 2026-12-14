import type { Pool } from "pg";
import { publicHolidaysFor } from "@/lib/academic-calendar";

/**
 * Default (all NIS schools) calendar for 2026–2027 from the general Kazakhstan school calendar:
 * order of the Ministry of Education of 29.07.2026 (year 1 Sep 2026 – 25 May 2027; quarters of
 * 8/8/10/8 weeks; holidays below). NIS may differ, so it stays "unconfirmed".
 * Quarter bounds are the days between the official holidays. Added once; never overwrites admin edits.
 */
export const YEAR = 2026;
const SOURCE =
  "Общий календарь школ РК (приказ МП РК от 29.07.2026): https://www.gov.kz/memleket/entities/uspen-bilim/press/news/details/1269082?lang=ru , https://www.zakon.kz/pravo/6527082-novyy-uchebnyy-god-utverzhdeny-sroki-chetvertey-kanikul-i-ekzamenov.html . У НИШ даты могут отличаться.";

export const PERIODS: { kind: "quarter" | "holiday"; quarter: number | null; startsOn: string; endsOn: string; title: string | null }[] = [
  { kind: "quarter", quarter: 1, startsOn: "2026-09-01", endsOn: "2026-10-25", title: null },
  { kind: "holiday", quarter: null, startsOn: "2026-10-26", endsOn: "2026-11-01", title: "Осенние каникулы" },
  { kind: "quarter", quarter: 2, startsOn: "2026-11-02", endsOn: "2026-12-27", title: null },
  { kind: "holiday", quarter: null, startsOn: "2026-12-28", endsOn: "2027-01-10", title: "Зимние каникулы" },
  { kind: "quarter", quarter: 3, startsOn: "2027-01-11", endsOn: "2027-03-21", title: null },
  { kind: "holiday", quarter: null, startsOn: "2027-03-22", endsOn: "2027-03-28", title: "Весенние каникулы" },
  { kind: "quarter", quarter: 4, startsOn: "2027-03-29", endsOn: "2027-05-25", title: null },
];

export async function seedDefaultCalendar(pool: Pool): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const exists = await client.query("SELECT 1 FROM academic_calendars WHERE school_id IS NULL AND academic_year = $1", [YEAR]);
    if (exists.rowCount) {
      await client.query("ROLLBACK");
      return false;
    }
    const { rows } = await client.query<{ id: string }>(
      "INSERT INTO academic_calendars (id, school_id, academic_year, status, source, school_days_per_week) VALUES (gen_random_uuid(), NULL, $1, 'unconfirmed', $2, 5) RETURNING id",
      [YEAR, SOURCE],
    );
    const all = [...PERIODS, ...publicHolidaysFor(YEAR).map((h) => ({ ...h, quarter: null }))];
    for (const p of all) {
      await client.query(
        "INSERT INTO academic_periods (id, calendar_id, kind, quarter, starts_on, ends_on, title) VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6)",
        [rows[0].id, p.kind, p.quarter, p.startsOn, p.endsOn, p.title],
      );
    }
    await client.query("COMMIT");
    return true;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}
