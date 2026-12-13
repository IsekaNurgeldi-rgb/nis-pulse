/**
 * Applies a student's own schedule changes on top of the class schedule.
 * Pure and deterministic so it can be unit-tested.
 */
export type SlotLesson = { id: string; weekday: number; period: number; startsAt: string };
export type PersonalSlot<L> = { weekday: number; period: number; hidden: boolean; lesson: L | null };

/** Personal rows win per (weekday, period); hidden rows remove the slot. */
export function mergeLessons<L extends SlotLesson>(classLessons: L[], personal: PersonalSlot<L>[]): L[] {
  const key = (x: { weekday: number; period: number }) => `${x.weekday}:${x.period}`;
  const own = new Map(personal.map((p) => [key(p), p]));
  const merged = classLessons.filter((l) => !own.has(key(l)));
  for (const p of own.values()) if (!p.hidden && p.lesson) merged.push(p.lesson);
  return merged.sort((a, b) => a.weekday - b.weekday || a.period - b.period || a.startsAt.localeCompare(b.startsAt));
}

export type DatedItem = { id: string; date: string; startsAt: string | null };
export type PersonalAssessment<A> = { overridesId: string | null; hidden: boolean; item: A };

/** Personal items replace the class item they override; hidden ones remove it. */
export function mergeAssessments<A extends DatedItem>(classItems: A[], personal: PersonalAssessment<A>[]): A[] {
  const overridden = new Set(personal.filter((p) => p.overridesId).map((p) => p.overridesId!));
  const merged = classItems.filter((a) => !overridden.has(a.id));
  for (const p of personal) if (!p.hidden) merged.push(p.item);
  return merged.sort((a, b) => a.date.localeCompare(b.date) || (a.startsAt ?? "").localeCompare(b.startsAt ?? ""));
}
