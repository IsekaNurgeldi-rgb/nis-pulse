/**
 * RLS for the mentor, feedback, calendar and knowledge tables (scenario 20):
 * students see only their own plans, mastery, cache and reports; admin-only
 * tables cannot be written by students.
 */
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runAsUser } from "@/db/rls";
import { APP_URL, connect, createUser, hasDb, OWNER_URL, resetDatabase } from "./setup";

async function fails(p: Promise<unknown>) {
  const error = await p.then(() => null, (e: Error & { cause?: Error }) => `${e.message} ${e.cause?.message ?? ""}`);
  expect(error, "expected the query to fail").toMatch(/row-level security|violates|permission denied/);
}

describe.skipIf(!hasDb)("mentor and feedback RLS", () => {
  let owner: ReturnType<typeof connect>;
  let app: ReturnType<typeof connect>;
  let alice: string;
  let bob: string;
  let admin: string;
  let subjectId: string;

  const rows = async (user: string, query: ReturnType<typeof sql>) =>
    runAsUser(app.db, user, async (tx) => (await tx.execute(query)).rows as Record<string, unknown>[]);

  beforeAll(async () => {
    await resetDatabase();
    owner = connect(OWNER_URL!);
    app = connect(APP_URL!);
    alice = await createUser(owner.pool, "Alice");
    bob = await createUser(owner.pool, "Bob");
    admin = await createUser(owner.pool, "Admin");
    await owner.pool.query("insert into role_assignments (id, user_id, role) values (gen_random_uuid(), $1, 'platform_admin')", [admin]);
    subjectId = (await owner.pool.query("select id from subjects limit 1")).rows[0].id;
    for (const u of [alice, bob]) {
      await runAsUser(app.db, u, async (tx) => {
        await tx.execute(sql`insert into topic_mastery (id, user_id, subject_id, topic) values (gen_random_uuid(), ${u}, ${subjectId}, ${"Тема " + u})`);
        await tx.execute(sql`insert into mentor_cache (user_id, kind, inputs_hash, payload) values (${u}, 'home', 'h', '[]'::jsonb)`);
        await tx.execute(sql`insert into feedback_reports (id, public_id, user_id, category, description) values (gen_random_uuid(), ${"NP-" + u.slice(-6)}, ${u}, 'schedule', 'Не открывается расписание')`);
      });
    }
  });

  afterAll(async () => {
    await owner?.pool.end();
    await app?.pool.end();
  });

  it("students see only their own mastery, cache and reports", async () => {
    for (const table of ["topic_mastery", "mentor_cache", "feedback_reports"]) {
      const r = await rows(alice, sql.raw(`select user_id from ${table}`));
      expect(r.map((x) => x.user_id), table).toEqual([alice]);
    }
  });

  it("a student cannot write rows for someone else", async () => {
    await fails(rows(alice, sql`insert into topic_mastery (id, user_id, subject_id, topic) values (gen_random_uuid(), ${bob}, ${subjectId}, 'x')`));
    await fails(rows(alice, sql`insert into feedback_reports (id, public_id, user_id, category, description) values (gen_random_uuid(), 'NP-ZZZZZZ', ${bob}, 'other', 'чужой отчёт тут')`));
    const updated = await rows(alice, sql`update topic_mastery set self_rating = 5 where user_id = ${bob} returning id`);
    expect(updated).toEqual([]);
  });

  it("a student cannot set status or priority of their report", async () => {
    await fails(rows(alice, sql`insert into feedback_reports (id, public_id, user_id, category, description, status) values (gen_random_uuid(), 'NP-YYYYYY', ${alice}, 'other', 'сразу исправлено', 'fixed')`));
    const changed = await rows(alice, sql`update feedback_reports set status = 'closed' where user_id = ${alice} returning id`);
    expect(changed).toEqual([]);
  });

  it("internal comments and admin tables are closed to students", async () => {
    expect(await rows(alice, sql`select * from feedback_comments`)).toEqual([]);
    await fails(rows(alice, sql`insert into academic_calendars (id, academic_year) values (gen_random_uuid(), 2026)`));
    await fails(rows(alice, sql`insert into kb_sources (id, title, license) values (gen_random_uuid(), 'x', 'CC-BY')`));
  });

  it("the platform admin sees all reports and can triage and comment", async () => {
    const all = await rows(admin, sql`select user_id from feedback_reports`);
    expect(all).toHaveLength(2);
    const changed = await rows(admin, sql`update feedback_reports set status = 'reviewing', priority = 'high' returning id`);
    expect(changed).toHaveLength(2);
    const id = (await rows(admin, sql`select id from feedback_reports limit 1`))[0].id as string;
    await rows(admin, sql`insert into feedback_comments (id, report_id, author_id, text) values (gen_random_uuid(), ${id}, ${admin}, 'дубль')`);
    expect(await rows(alice, sql`select * from feedback_comments`)).toEqual([]);
    await rows(admin, sql`insert into academic_calendars (id, academic_year) values (gen_random_uuid(), 2026)`);
    expect(await rows(alice, sql`select academic_year from academic_calendars`)).toEqual([{ academic_year: 2026 }]);
  });
});
