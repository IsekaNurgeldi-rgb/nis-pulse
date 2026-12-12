/**
 * NIS Connect configuration: students read switches but can't change them,
 * stats are anonymous counters visible to platform admins only, and the
 * database itself refuses to mark a school "verified".
 */
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runAsUser } from "@/db/rls";
import { connectSchoolSources, connectSettings, connectStats, schools } from "@/db/schema";
import { APP_URL, connect, createUser, hasDb, OWNER_URL, resetDatabase } from "./setup";

describe.skipIf(!hasDb)("NIS Connect tables", () => {
  let owner: ReturnType<typeof connect>;
  let app: ReturnType<typeof connect>;
  let student: string;
  let admin: string;
  let schoolId: string;

  beforeAll(async () => {
    await resetDatabase();
    owner = connect(OWNER_URL!);
    app = connect(APP_URL!);
    student = await createUser(owner.pool, "Student");
    admin = await createUser(owner.pool, "Admin");
    await owner.pool.query("insert into role_assignments (id, user_id, role) values (gen_random_uuid(), $1, 'platform_admin')", [admin]);
    [{ id: schoolId }] = await owner.db.select({ id: schools.id }).from(schools).limit(1);
  });

  afterAll(async () => {
    await owner?.pool.end();
    await app?.pool.end();
  });

  it("ships with real sources off and import/demo on", async () => {
    const [s] = await runAsUser(app.db, student, (tx) => tx.select().from(connectSettings));
    expect(s).toMatchObject({ enabled: true, importEnabled: true, demoEnabled: true, officialEnabled: false, senimEnabled: false });
  });

  it("lets only platform admins change settings", async () => {
    const changed = await runAsUser(app.db, student, (tx) => tx.update(connectSettings).set({ enabled: false }).where(eq(connectSettings.id, 1)).returning());
    expect(changed).toHaveLength(0);
    const byAdmin = await runAsUser(app.db, admin, (tx) => tx.update(connectSettings).set({ demoEnabled: false }).where(eq(connectSettings.id, 1)).returning());
    expect(byAdmin).toHaveLength(1);
    await runAsUser(app.db, admin, (tx) => tx.update(connectSettings).set({ demoEnabled: true }).where(eq(connectSettings.id, 1)));
  });

  it("refuses 'verified' and student writes on school sources", async () => {
    await expect(runAsUser(app.db, student, (tx) => tx.insert(connectSchoolSources).values({ schoolId, status: "awaiting_permission" }))).rejects.toThrow();
    await expect(runAsUser(app.db, admin, (tx) => tx.insert(connectSchoolSources).values({ schoolId, source: "official_nis", status: "verified" }))).rejects.toThrow();
    await runAsUser(app.db, admin, (tx) => tx.insert(connectSchoolSources).values({ schoolId, source: "official_nis", status: "awaiting_permission" }));
    const rows = await runAsUser(app.db, student, (tx) => tx.select().from(connectSchoolSources));
    expect(rows[0]).toMatchObject({ status: "awaiting_permission" });
  });

  it("counts anonymous events, ignores unknown codes, hides stats from students", async () => {
    await runAsUser(app.db, student, async (tx) => {
      await tx.execute(sql`select app.connect_bump('import', 'ok')`);
      await tx.execute(sql`select app.connect_bump('import', 'ok')`);
      await tx.execute(sql`select app.connect_bump('import', '17/20 Математика')`);
    });
    expect(await runAsUser(app.db, student, (tx) => tx.select().from(connectStats))).toHaveLength(0);
    const rows = await runAsUser(app.db, admin, (tx) => tx.select().from(connectStats));
    expect(rows).toEqual([expect.objectContaining({ provider: "import", outcome: "ok", count: 2 })]);
    const cols = Object.keys(rows[0]);
    expect(cols).toEqual(["day", "provider", "outcome", "count"]);
    await expect(runAsUser(app.db, student, (tx) => tx.insert(connectStats).values({ day: "2026-01-01", provider: "import", outcome: "ok", count: 99 }))).rejects.toThrow();
  });
});
