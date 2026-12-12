import type { CalendarData } from "@/lib/academic-calendar";

export type OfflineUpcoming = { key: string; href: string; subject: string; kind: "sor" | "soch"; title: string | null; date: string; startsAt: string | null; topics: string[]; prep: { done: number; total: number } | null };

export type OfflineSnapshot = {
  version: string;
  generatedAt: string;
  locale: string;
  timeZone: string;
  classLabel: string | null;
  lessons: { id: string; weekday: number; period: number; startsAt: string; endsAt: string; subject: string; room: string | null }[];
  upcoming: OfflineUpcoming[];
  calendar: CalendarData | null;
  plans: { key: string; subject: string; targetDate: string; items: { id: string; day: string; topic: string; format: string; minutes: number; status: string }[] }[];
  tasks: { id: string; title: string; subject: string | null; dueDate: string | null; kind: "class" | "personal" }[];
};
