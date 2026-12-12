/**
 * Row-Level Security: one student must never read or change another student's
 * personal rows, whatever the application code does. Runs against a real
 * PostgreSQL with the restricted nis_app role.
 */
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runAsUser } from "@/db/rls";
import { auditLogs, classes, consents, roleAssignments, schools, userProfiles, userSettings } from "@/db/schema";
import { APP_URL, connect, createUser, hasDb, OWNER_URL, resetDatabase } from "./setup";

/** Drizzle wraps driver errors; the PostgreSQL message is on the cause. */
async function expectDbError(promise: Promise<unknown>, pattern: RegExp) {
  const error = await promise.then(
    () => null,
    (e: Error & { cause?: Error }) => e,
  );
  expect(error, "expected the query to fail").not.toBeNull();
  expect(`${error!.message} ${error!.cause?.message ?? ""}`).toMatch(pattern);
}

describe.skipIf(!hasDb)("row-level security", () => {
  let owner: ReturnType<typeof connect>;
  let app: ReturnType<typeof connect>;
  let alice: string;
  let bob: string;
  let admin: string;
  let schoolId: string;

  beforeAll(async () => {
    await resetDatabase();
    owner = connect(OWNER_URL!);
    app = connect(APP_URL!);
    alice = await createUser(owner.pool, "Alice");
    bob = await createUser(owner.pool, "Bob");
    admin = await createUser(owner.pool, "Admin");
    await owner.pool.query("insert into role_assignments (id, user_id, role) values (gen_random_uuid(), $1, 'platform_admin')", [admin]);
    const [school] = await owner.db.select().from(schools).where(eq(schools.slug, "almaty-phm"));
    schoolId = school.id;
    for (const id of [alice, bob]) {
      await runAsUser(app.db, id, async (tx) => {
        await tx.insert(userProfiles).values({ userId: id, goals: [`goal of ${id}`] });
        await tx.insert(userSettings).values({ userId: id });
        await tx.insert(consents).values({ userId: id, kind: "terms", version: "test" });
      });
    }
  });

  afterAll(async () => {
    await owner?.pool.end();
    await app?.pool.end();
  });

  it("app role is not a superuser and cannot bypass RLS", async () => {
    const { rows } = await app.pool.query("select rolsuper, rolbypassrls from pg_roles where rolname = current_user");
    expect(rows[0]).toEqual({ rolsuper: false, rolbypassrls: false });
  });

  it("every table with a user_id column has RLS enabled", async () => {
    const { rows } = await owner.pool.query<{ table_name: string; rls: boolean }>(`
      select c.table_name, cls.relrowsecurity as rls
      from information_schema.columns c
      join pg_class cls on cls.relname = c.table_name
      join pg_namespace n on n.oid = cls.relnamespace and n.nspname = c.table_schema
      where c.table_schema = 'public' and c.column_name = 'user_id'
        and c.table_name not in ('sessions', 'accounts')`);
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(r.rls, r.table_name).toBe(true);
  });

  it("without a user context personal tables are empty", async () => {
    expect(await app.db.select().from(userProfiles)).toEqual([]);
    expect(await app.db.select().from(consents)).toEqual([]);
  });

  it("a student sees only their own profile, settings and consents", async () => {
    await runAsUser(app.db, alice, async (tx) => {
      const profiles = await tx.select().from(userProfiles);
      expect(profiles.map((p) => p.userId)).toEqual([alice]);
      expect((await tx.select().from(userSettings)).map((s) => s.userId)).toEqual([alice]);
      expect((await tx.select().from(consents)).every((c) => c.userId === alice)).toBe(true);
    });
  });

  it("a student cannot change or delete another student's rows", async () => {
    await runAsUser(app.db, alice, async (tx) => {
      const updated = await tx.update(userProfiles).set({ goals: ["hacked"] }).where(eq(userProfiles.userId, bob)).returning();
      expect(updated).toEqual([]);
      const deleted = await tx.delete(userSettings).where(eq(userSettings.userId, bob)).returning();
      expect(deleted).toEqual([]);
    });
    const [bobProfile] = await owner.db.select().from(userProfiles).where(eq(userProfiles.userId, bob));
    expect(bobProfile.goals).toEqual([`goal of ${bob}`]);
  });

  it("a student cannot insert rows on behalf of someone else", async () => {
    await expectDbError(runAsUser(app.db, alice, (tx) => tx.insert(consents).values({ userId: bob, kind: "ai_processing", version: "x" })), /row-level security/);
  });

  it("even a platform admin cannot read students' personal rows", async () => {
    await runAsUser(app.db, admin, async (tx) => {
      expect(await tx.select().from(userProfiles)).toEqual([]);
      expect(await tx.select().from(consents)).toEqual([]);
    });
  });

  it("students cannot grant themselves roles", async () => {
    await expectDbError(runAsUser(app.db, alice, (tx) => tx.insert(roleAssignments).values({ userId: alice, role: "platform_admin", grantedBy: alice })), /row-level security/);
  });

  it("platform admins can grant roles, recorded with themselves as grantor", async () => {
    await runAsUser(app.db, admin, (tx) =>
      tx.insert(roleAssignments).values({ userId: bob, role: "school_admin", schoolId, grantedBy: admin }),
    );
    await expectDbError(runAsUser(app.db, admin, (tx) =>
        tx.insert(roleAssignments).values({ userId: alice, role: "school_admin", schoolId, grantedBy: bob }),
      ), /row-level security/);
  });

  it("students see only their own role assignments", async () => {
    const rows = await runAsUser(app.db, alice, (tx) => tx.select().from(roleAssignments));
    expect(rows).toEqual([]);
    const bobRows = await runAsUser(app.db, bob, (tx) => tx.select().from(roleAssignments));
    expect(bobRows.map((r) => r.role)).toEqual(["school_admin"]);
  });

  it("students cannot create classes directly, only via ensure_class", async () => {
    await expectDbError(runAsUser(app.db, alice, (tx) => tx.insert(classes).values({ schoolId, grade: 10, letter: "A", academicYear: 2026 })), /row-level security/);
    const id = await runAsUser(app.db, alice, async (tx) => {
      const r = await tx.execute<{ id: string }>(
        sql`select app.ensure_class(gen_random_uuid(), ${schoolId}::uuid, 10::smallint, 'a', 2026::smallint) as id`,
      );
      return r.rows[0].id;
    });
    const again = await runAsUser(app.db, bob, async (tx) => {
      const r = await tx.execute<{ id: string }>(
        sql`select app.ensure_class(gen_random_uuid(), ${schoolId}::uuid, 10::smallint, 'A', 2026::smallint) as id`,
      );
      return r.rows[0].id;
    });
    expect(again).toBe(id);
    const [cls] = await owner.db.select().from(classes).where(eq(classes.id, id));
    expect(cls).toMatchObject({ letter: "A", status: "unverified", createdBy: alice });
  });

  it("ensure_class rejects grades outside the school range and anonymous callers", async () => {
    await expectDbError(runAsUser(app.db, alice, (tx) =>
        tx.execute(sql`select app.ensure_class(gen_random_uuid(), ${schoolId}::uuid, 3::smallint, 'A', 2026::smallint)`),
      ), /grade out of range/);
    await expectDbError(app.db.execute(sql`select app.ensure_class(gen_random_uuid(), ${schoolId}::uuid, 10::smallint, 'A', 2026::smallint)`), /not authenticated/);
  });

  it("only platform admins edit schools", async () => {
    const changed = await runAsUser(app.db, alice, (tx) =>
      tx.update(schools).set({ isActive: false }).where(eq(schools.id, schoolId)).returning(),
    );
    expect(changed).toEqual([]);
    const byAdmin = await runAsUser(app.db, admin, (tx) =>
      tx.update(schools).set({ maxGrade: 12 }).where(eq(schools.id, schoolId)).returning(),
    );
    expect(byAdmin).toHaveLength(1);
  });

  it("audit log is append-only and readable only by platform admins", async () => {
    await runAsUser(app.db, alice, (tx) => tx.insert(auditLogs).values({ actorId: alice, action: "test.event" }));
    await expectDbError(runAsUser(app.db, alice, (tx) => tx.insert(auditLogs).values({ actorId: bob, action: "forged" })), /row-level security/);
    expect(await runAsUser(app.db, alice, (tx) => tx.select().from(auditLogs))).toEqual([]);
    const seen = await runAsUser(app.db, admin, (tx) => tx.select().from(auditLogs));
    expect(seen.map((a) => a.action)).toContain("test.event");
    await expect(app.pool.query("delete from audit_logs")).rejects.toThrow(/permission denied/);
    await expect(app.pool.query("update audit_logs set action = 'x'")).rejects.toThrow(/permission denied/);
  });

  it("deleting an account removes every personal row by cascade", async () => {
    const carol = await createUser(owner.pool, "Carol");
    await runAsUser(app.db, carol, async (tx) => {
      await tx.insert(userProfiles).values({ userId: carol });
      await tx.insert(userSettings).values({ userId: carol });
      await tx.insert(consents).values({ userId: carol, kind: "terms", version: "t" });
    });
    await owner.pool.query("delete from users where id = $1", [carol]);
    for (const table of ["user_profiles", "user_settings", "consents", "role_assignments", "sessions", "accounts"]) {
      const { rows } = await owner.pool.query(`select count(*)::int as n from ${table} where user_id = $1`, [carol]);
      expect(rows[0].n, table).toBe(0);
    }
  });

  it("rejects a malformed user id before touching the database", async () => {
    await expectDbError(runAsUser(app.db, "1' or '1'='1", async () => 1), /invalid user id/);
  });
});
