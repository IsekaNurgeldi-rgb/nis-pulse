import { z } from "zod";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const rec = z.enum(["none", "daily", "weekly", "monthly"]);

export const entrySchema = z
  .object({
    id: z.uuid().nullable().optional(),
    kind: z.enum(["note", "todo", "event"]),
    title: z.string().trim().min(1).max(200),
    body: z.string().max(20000).optional().default(""),
    category: z.string().trim().max(50).optional().default(""),
    date: z.iso.date().nullable().optional(),
    startTime: time.nullable().optional(),
    endTime: time.nullable().optional(),
    recurrence: rec.default("none"),
    repeatUntil: z.iso.date().nullable().optional(),
    aiVisible: z.boolean().default(false),
    /** Minutes before the event (or at a due date's 18:00 for todos) to remind; null = no reminder. */
    remindBefore: z.number().int().min(0).max(10080).nullable().optional(),
  })
  .refine((v) => v.kind !== "event" || Boolean(v.date), { path: ["date"], message: "date_required" })
  .refine((v) => !v.repeatUntil || !v.date || v.repeatUntil >= v.date, { path: ["repeatUntil"], message: "repeat_before_date" })
  .refine((v) => !v.startTime || !v.endTime || v.endTime > v.startTime, { path: ["endTime"], message: "end_before_start" });
export type EntryInput = z.input<typeof entrySchema>;

export const reminderSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(1000).optional().default(""),
  date: z.iso.date(),
  time,
  recurrence: rec.default("none"),
  sound: z.boolean().default(true),
});
export type ReminderInput = z.input<typeof reminderSchema>;

