/** RLS for class schedules, homework and personal tasks. */
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runAsUser } from "@/db/rls";
import { diaryEntries, reminders, assessments, materials, prepTopics, aiConversations, aiMemories, aiMessages, gradeEntries, gradeTargets, homework, homeworkStatus, lessons, personalAssessments, personalLessons, personalTasks, schools, subjects, userProfiles } from "@/db/schema";
import { APP_URL, connect, createUser, hasDb, OWNER_URL, resetDatabase } from "./setup";

describe.skipIf(!hasDb)("schedule row-level security", () => {
  let owner: ReturnType<typeof connect>;
  let app: ReturnType<typeof connect>;
  let alice: string; // 10A student
  let bob: string; // 10B student
  let editor: string; // 10A class editor
  let classA: string;
  let classB: string;
  let subjectId: string;

  async function ensureClass(user: string, schoolId: string, letter: string) {
    return runAsUser(app.db, user, async (tx) => {
      const r = await tx.execute<{ id: string }>(
        sql`select app.ensure_class(gen_random_uuid(), ${schoolId}::uuid, 10::smallint, ${letter}, 2026::smallint) as id`,
      );
      return r.rows[0].id;
    });
  }

  beforeAll(async () => {
    await resetDatabase();
    owner = connect(OWNER_URL!);
    app = connect(APP_URL!);
    alice = await createUser(owner.pool, "Alice");
    bob = await createUser(owner.pool, "Bob");
    editor = await createUser(owner.pool, "Editor");
    const [school] = await owner.db.select().from(schools).where(eq(schools.slug, "almaty-phm"));
    classA = await ensureClass(alice, school.id, "А"); // Cyrillic, must match Latin A
    classB = await ensureClass(bob, school.id, "B");
    expect(await ensureClass(editor, school.id, "A")).toBe(classA);
    for (const [u, c] of [[alice, classA], [bob, classB], [editor, classA]] as const) {
      await runAsUser(app.db, u, (tx) => tx.insert(userProfiles).values({ userId: u, classId: c }));
    }
    await owner.pool.query("insert into role_assignments (id, user_id, role, class_id) values (gen_random_uuid(), $1, 'class_editor', $2)", [editor, classA]);
    const [s] = await owner.db.select().from(subjects).limit(1);
    subjectId = s.id;
    await owner.db.insert(lessons).values([
      { classId: classA, subjectId, weekday: 1, period: 1, startsAt: "08:00", endsAt: "08:40" },
      { classId: classB, subjectId, weekday: 1, period: 1, startsAt: "08:00", endsAt: "08:40" },
    ]);
  });

  afterAll(async () => {
    await owner?.pool.end();
    await app?.pool.end();
  });

  it("a student sees only their own class lessons", async () => {
    const rows = await runAsUser(app.db, alice, (tx) => tx.select().from(lessons));
    expect(rows.map((r) => r.classId)).toEqual([classA]);
  });

  it("a student cannot add or change lessons, a class editor can", async () => {
    const add = (u: string) =>
      runAsUser(app.db, u, (tx) => tx.insert(lessons).values({ classId: classA, subjectId, weekday: 2, period: 1, startsAt: "08:00", endsAt: "08:40" }).returning());
    await expect(add(alice)).rejects.toThrow();
    const changed = await runAsUser(app.db, alice, (tx) => tx.update(lessons).set({ room: "x" }).returning());
    expect(changed).toEqual([]);
    expect(await add(editor)).toHaveLength(1);
  });

  it("homework is visible to the class only and created by its editor", async () => {
    await expect(runAsUser(app.db, alice, (tx) => tx.insert(homework).values({ classId: classA, title: "hack" }))).rejects.toThrow();
    const [hw] = await runAsUser(app.db, editor, (tx) => tx.insert(homework).values({ classId: classA, title: "Ex. 5" }).returning());
    expect(await runAsUser(app.db, alice, (tx) => tx.select().from(homework))).toHaveLength(1);
    expect(await runAsUser(app.db, bob, (tx) => tx.select().from(homework))).toHaveLength(0);
    await runAsUser(app.db, alice, (tx) => tx.insert(homeworkStatus).values({ homeworkId: hw.id, userId: alice }));
    await expect(runAsUser(app.db, alice, (tx) => tx.insert(homeworkStatus).values({ homeworkId: hw.id, userId: editor }))).rejects.toThrow();
    expect(await runAsUser(app.db, editor, (tx) => tx.select().from(homeworkStatus))).toHaveLength(0);
  });

  it("a student's own schedule changes are private and cannot be written for someone else", async () => {
    await runAsUser(app.db, alice, (tx) =>
      tx.insert(personalLessons).values({ userId: alice, subjectId, weekday: 3, period: 2, startsAt: "09:00", endsAt: "09:40" }),
    );
    await runAsUser(app.db, alice, (tx) => tx.insert(personalAssessments).values({ userId: alice, subjectId, kind: "sor", date: "2026-12-20" }));
    expect(await runAsUser(app.db, bob, (tx) => tx.select().from(personalLessons))).toHaveLength(0);
    expect(await runAsUser(app.db, bob, (tx) => tx.select().from(personalAssessments))).toHaveLength(0);
    expect(await runAsUser(app.db, bob, (tx) => tx.update(personalLessons).set({ room: "x" }).returning())).toEqual([]);
    await expect(
      runAsUser(app.db, bob, (tx) => tx.insert(personalLessons).values({ userId: alice, subjectId, weekday: 4, period: 1, startsAt: "08:00", endsAt: "08:40" })),
    ).rejects.toThrow();
    expect(await runAsUser(app.db, alice, (tx) => tx.select().from(personalLessons))).toHaveLength(1);
  });

  it("personal tasks are private to their owner", async () => {
    await runAsUser(app.db, alice, (tx) => tx.insert(personalTasks).values({ userId: alice, title: "mine" }));
    expect(await runAsUser(app.db, bob, (tx) => tx.select().from(personalTasks))).toHaveLength(0);
    expect(await runAsUser(app.db, bob, (tx) => tx.delete(personalTasks).returning())).toHaveLength(0);
    await expect(runAsUser(app.db, bob, (tx) => tx.insert(personalTasks).values({ userId: alice, title: "x" }))).rejects.toThrow();
    expect(await runAsUser(app.db, alice, (tx) => tx.select().from(personalTasks))).toHaveLength(1);
  });

  it("grades and targets are private, even from class editors", async () => {
    await runAsUser(app.db, alice, (tx) => tx.insert(gradeEntries).values({ userId: alice, subjectId, academicYear: 2026, quarter: 2, kind: "sor", score: 8, maxScore: 10 }));
    await runAsUser(app.db, alice, (tx) => tx.insert(gradeTargets).values({ userId: alice, subjectId, academicYear: 2026, target: 5 }));
    for (const other of [bob, editor]) {
      expect(await runAsUser(app.db, other, (tx) => tx.select().from(gradeEntries))).toHaveLength(0);
      expect(await runAsUser(app.db, other, (tx) => tx.select().from(gradeTargets))).toHaveLength(0);
      expect(await runAsUser(app.db, other, (tx) => tx.update(gradeEntries).set({ score: 10 }).returning())).toHaveLength(0);
    }
    await expect(runAsUser(app.db, bob, (tx) => tx.insert(gradeEntries).values({ userId: alice, subjectId, academicYear: 2026, quarter: 2, kind: "sor", score: 1, maxScore: 10 }))).rejects.toThrow();
    await expect(runAsUser(app.db, alice, (tx) => tx.insert(gradeEntries).values({ userId: alice, subjectId, academicYear: 2026, quarter: 2, kind: "sor", score: 11, maxScore: 10 }))).rejects.toThrow();
  });

  it("AI chats and memories are private and messages cannot be planted in others' chats", async () => {
    const [conv] = await runAsUser(app.db, alice, (tx) => tx.insert(aiConversations).values({ userId: alice, title: "plan" }).returning());
    await runAsUser(app.db, alice, (tx) => tx.insert(aiMessages).values({ conversationId: conv.id, userId: alice, role: "user", text: "hi" }));
    await runAsUser(app.db, alice, (tx) => tx.insert(aiMemories).values({ userId: alice, fact: "wants a 5 in physics" }));
    for (const table of [aiConversations, aiMessages, aiMemories]) {
      expect(await runAsUser(app.db, bob, (tx) => tx.select().from(table))).toHaveLength(0);
    }
    await expect(runAsUser(app.db, bob, (tx) => tx.insert(aiMessages).values({ conversationId: conv.id, userId: bob, role: "assistant", text: "x" }))).rejects.toThrow();
  });

  it("class materials are shared with the class, personal ones and prep topics stay private", async () => {
    await expect(runAsUser(app.db, alice, (tx) => tx.insert(materials).values({ classId: classA, subjectId, title: "x", type: "theory" }))).rejects.toThrow();
    await runAsUser(app.db, editor, (tx) => tx.insert(materials).values({ classId: classA, subjectId, title: "class notes", type: "notes" }));
    await runAsUser(app.db, alice, (tx) => tx.insert(materials).values({ userId: alice, subjectId, title: "my link", type: "video", url: "https://example.com" }));
    expect((await runAsUser(app.db, alice, (tx) => tx.select().from(materials))).map((m) => m.title).sort()).toEqual(["class notes", "my link"]);
    expect(await runAsUser(app.db, bob, (tx) => tx.select().from(materials))).toHaveLength(0);
    expect(await runAsUser(app.db, editor, (tx) => tx.select().from(materials))).toHaveLength(1);
    expect(await runAsUser(app.db, alice, (tx) => tx.delete(materials).where(eq(materials.title, "class notes")).returning())).toHaveLength(0);
    const [a] = await owner.db.insert(assessments).values({ classId: classA, subjectId, kind: "soch", date: "2026-12-24" }).returning();
    await runAsUser(app.db, alice, (tx) => tx.insert(prepTopics).values({ userId: alice, assessmentId: a.id, title: "Оптика" }));
    expect(await runAsUser(app.db, editor, (tx) => tx.select().from(prepTopics))).toHaveLength(0);
  });

  it("diary and reminders are private; reminders cannot attach to someone else's entry", async () => {
    const [e] = await runAsUser(app.db, alice, (tx) => tx.insert(diaryEntries).values({ userId: alice, kind: "note", title: "secret" }).returning());
    await runAsUser(app.db, alice, (tx) => tx.insert(reminders).values({ userId: alice, entryId: e.id, title: "r", remindAt: new Date(Date.now() + 3600_000) }));
    for (const other of [bob, editor]) {
      expect(await runAsUser(app.db, other, (tx) => tx.select().from(diaryEntries))).toHaveLength(0);
      expect(await runAsUser(app.db, other, (tx) => tx.select().from(reminders))).toHaveLength(0);
    }
    await expect(runAsUser(app.db, bob, (tx) => tx.insert(reminders).values({ userId: bob, entryId: e.id, title: "x", remindAt: new Date() }))).rejects.toThrow();
  });
});
