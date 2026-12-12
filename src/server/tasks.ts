import "server-only";
import { and, asc, eq, isNull } from "drizzle-orm";
import { withUser } from "@/db";
import { homework, homeworkStatus, personalTasks, subjects } from "@/db/schema";
import { pickLocalized } from "@/i18n/localized";

export type TaskView = {
  id: string;
  kind: "class" | "personal";
  title: string;
  description: string | null;
  subjectId: string | null;
  subject: string | null;
  dueDate: string | null;
  links: string[];
  done: boolean;
};

/** Class homework (with the viewer's own done mark) plus the viewer's personal tasks. */
export async function getTasks(userId: string, classId: string | null, locale: string): Promise<TaskView[]> {
  return withUser(userId, async (tx) => {
    const hw = classId
      ? await tx
          .select({
            id: homework.id,
            title: homework.title,
            description: homework.description,
            subjectId: homework.subjectId,
            subjectName: subjects.name,
            dueDate: homework.dueDate,
            links: homework.links,
            doneAt: homeworkStatus.doneAt,
          })
          .from(homework)
          .leftJoin(subjects, eq(subjects.id, homework.subjectId))
          .leftJoin(homeworkStatus, and(eq(homeworkStatus.homeworkId, homework.id), eq(homeworkStatus.userId, userId)))
          .where(and(eq(homework.classId, classId), isNull(homework.deletedAt)))
          .orderBy(asc(homework.dueDate))
      : [];
    const own = await tx
      .select({
        id: personalTasks.id,
        title: personalTasks.title,
        description: personalTasks.description,
        subjectId: personalTasks.subjectId,
        subjectName: subjects.name,
        dueDate: personalTasks.dueDate,
        links: personalTasks.links,
        doneAt: personalTasks.doneAt,
      })
      .from(personalTasks)
      .leftJoin(subjects, eq(subjects.id, personalTasks.subjectId))
      .where(eq(personalTasks.userId, userId))
      .orderBy(asc(personalTasks.dueDate));
    const map = (kind: TaskView["kind"]) => (r: (typeof own)[number]): TaskView => ({
      id: r.id,
      kind,
      title: r.title,
      description: r.description,
      subjectId: r.subjectId,
      subject: r.subjectName ? pickLocalized(r.subjectName, locale) : null,
      dueDate: r.dueDate,
      links: r.links,
      done: Boolean(r.doneAt),
    });
    return [...hw.map(map("class")), ...own.map(map("personal"))].sort((a, b) =>
      (a.dueDate ?? "9999") < (b.dueDate ?? "9999") ? -1 : (a.dueDate ?? "9999") > (b.dueDate ?? "9999") ? 1 : 0,
    );
  });
}
