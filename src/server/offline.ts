import "server-only";
import { createHash } from "node:crypto";
import { and, asc, eq, inArray } from "drizzle-orm";
import { withUser } from "@/db";
import { studyPlanItems, studyPlans, subjects } from "@/db/schema";
import { pickLocalized } from "@/i18n/localized";
import { academicYearStart } from "@/lib/academic-year";
import { localDate } from "@/lib/dates";
import type { OfflineSnapshot } from "@/lib/offline/types";
import { getCalendar } from "./calendar";
import { getClassSchedule } from "./schedule";
import type { Viewer } from "./session";
import { getTasks } from "./tasks";
import { getUpcomingItems } from "./upcoming";

/**
 * What the student can see offline: schedule, СОР/СОЧ with countdown data,
 * the academic calendar, saved preparation plans and tasks. No name, e-mail,
 * tokens, grades or AI history.
 */
export async function buildSnapshot(viewer: Viewer & { profile: NonNullable<Viewer["profile"]> }, locale: string): Promise<{ snapshot: OfflineSnapshot; etag: string }> {
  const userId = viewer.user.id;
  const tz = viewer.profile.cityTimezone ?? "Asia/Almaty";
  const now = new Date();
  const today = localDate(now, tz);
  const [schedule, upcoming, calendar, tasks, plans] = await Promise.all([
    getClassSchedule(userId, viewer.profile.classId, locale, { from: today, to: today }),
    getUpcomingItems(userId, viewer.profile.classId, locale, today),
    getCalendar(userId, viewer.profile.schoolId, academicYearStart(now, tz)),
    getTasks(userId, viewer.profile.classId, locale),
    withUser(userId, async (tx) => {
      const ps = await tx.select({ id: studyPlans.id, targetDate: studyPlans.targetDate, subjectName: subjects.name, a: studyPlans.assessmentId, p: studyPlans.personalAssessmentId }).from(studyPlans).innerJoin(subjects, eq(subjects.id, studyPlans.subjectId)).where(and(eq(studyPlans.userId, userId), eq(studyPlans.status, "active")));
      const items = ps.length ? await tx.select().from(studyPlanItems).where(inArray(studyPlanItems.planId, ps.map((p) => p.id))).orderBy(asc(studyPlanItems.day), asc(studyPlanItems.sortOrder)) : [];
      return ps.map((p) => ({
        key: (p.a ?? p.p)!,
        subject: pickLocalized(p.subjectName, locale),
        targetDate: p.targetDate,
        items: items.filter((i) => i.planId === p.id).map((i) => ({ id: i.id, day: i.day, topic: i.topic, format: i.format, minutes: i.minutes, status: i.status })),
      }));
    }),
  ]);
  const data = {
    locale,
    timeZone: tz,
    classLabel: viewer.profile.classGrade ? `${viewer.profile.classGrade}${viewer.profile.classLetter ?? ""}` : null,
    lessons: schedule.lessons.map((l) => ({ id: l.id, weekday: l.weekday, period: l.period, startsAt: l.startsAt, endsAt: l.endsAt, subject: l.subject, room: l.room })),
    upcoming,
    calendar: calendar ? { academicYear: calendar.academicYear, status: calendar.status, source: calendar.source, schoolDaysPerWeek: calendar.schoolDaysPerWeek, periods: calendar.periods } : null,
    plans,
    tasks: tasks.filter((x) => !x.done).slice(0, 60).map((x) => ({ id: `${x.kind}-${x.id}`, title: x.title, subject: x.subject ?? null, dueDate: x.dueDate, kind: x.kind })),
  };
  // Content hash: unchanged data → 304, nothing rewritten on the device.
  const etag = `"${createHash("sha256").update(JSON.stringify(data)).digest("base64url").slice(0, 32)}"`;
  return { snapshot: { ...data, version: etag, generatedAt: now.toISOString() }, etag };
}
