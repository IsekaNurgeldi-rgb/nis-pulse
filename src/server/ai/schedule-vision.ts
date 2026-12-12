import "server-only";
import { z } from "zod";
import { readStructured, type VisionInput } from "./vision";

const Lesson = z.object({
  weekday: z.number().int(),
  period: z.number().int().nullable(),
  start: z.string().nullable(),
  end: z.string().nullable(),
  subject: z.string(),
  subject_match: z.string().nullable(),
  room: z.string().nullable(),
});
const Result = z.object({ lessons: z.array(Lesson), note: z.string().nullable() });
export type VisionLesson = z.infer<typeof Lesson>;

function prompt(subjectNames: string[]) {
  return `You read a weekly school timetable for NIS Pulse, an app for students of Nazarbayev Intellectual Schools (Kazakhstan).
The input is a screenshot, photo, PDF or text of a timetable (often a grid: weekdays × lesson numbers). If it shows several classes, use only the one the student most likely means; if unclear, use the first and say so in note.
Return every lesson:
- weekday: 1 = Monday … 7 = Sunday. period: the lesson number if shown, else its order in that day (1, 2, 3 …).
- start / end: "HH:MM" if shown, else null.
- subject: the name as written. subject_match: the exact matching name from this list, or null if none fits: ${subjectNames.join("; ")}.
- room: the room/cabinet if shown, else null. Skip breaks, lunch, class hour (классный час) only if it has no subject.
- Never invent lessons you cannot read. If it is not a timetable, return an empty list and say why in note (in Russian, one sentence).`;
}

export async function readSchedule(input: VisionInput, subjectNames: string[]) {
  const r = await readStructured(input, prompt(subjectNames), Result, '{"lessons":[{"weekday","period","start","end","subject","subject_match","room"}],"note":null}');
  return r.ok ? { ok: true as const, lessons: r.data.lessons.slice(0, 80), note: r.data.note } : r;
}
