import { Bell, ChevronLeft, ChevronRight, NotebookPen, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { AutoSubmitForm } from "@/components/ui/auto-submit-form";
import { PageHeader } from "@/components/page-header";
import { Badge, Card, EmptyState } from "@/components/ui/card";
import { DeleteReminder, EntryCard, EntryForm, ReminderForm, type EntryView } from "@/features/diary/diary-ui";
import { addDays, localDate, monthGrid, startOfWeek, weekdayOf } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { getCategories, getDiary, getReminders, searchDiary, type DiaryEntry } from "@/server/diary";
import { getClassSchedule, prepareHref } from "@/server/schedule";
import { requireViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("diary") };
}

type View = "day" | "week" | "month";

export default async function DiaryPage({ searchParams }: { searchParams: Promise<{ view?: string; date?: string; q?: string; category?: string }> }) {
  const viewer = await requireViewer();
  const [t, format, locale, sp] = await Promise.all([getTranslations("diary"), getFormatter(), getLocale(), searchParams]);
  const tz = viewer.profile.cityTimezone ?? "Asia/Almaty";
  const today = localDate(new Date(), tz);
  const view: View = sp.view === "day" || sp.view === "month" ? sp.view : "week";
  const anchor = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : today;
  const grid = monthGrid(anchor);
  const [from, to] = view === "day" ? [anchor, anchor] : view === "week" ? [startOfWeek(anchor), addDays(startOfWeek(anchor), 6)] : [grid[0], grid[grid.length - 1]];
  const searching = Boolean(sp.q?.trim() || sp.category);
  const classId = viewer.profile.classId;

  const [diary, reminders, categories, school, results] = await Promise.all([
    getDiary(viewer.user.id, from, to),
    getReminders(viewer.user.id),
    getCategories(viewer.user.id),
    classId ? getClassSchedule(viewer.user.id, classId, locale, { from, to }) : null,
    searching ? searchDiary(viewer.user.id, (sp.q ?? "").trim().slice(0, 100), sp.category || undefined) : null,
  ]);
  const withReminder = new Set(reminders.map((r) => r.entryId).filter(Boolean));
  const toView = (e: DiaryEntry): EntryView => ({ id: e.id, kind: e.kind, title: e.title, body: e.body, category: e.category, date: e.date, startTime: e.startTime, endTime: e.endTime, recurrence: e.recurrence, repeatUntil: e.repeatUntil, done: Boolean(e.doneAt), aiVisible: e.aiVisible, hasReminder: withReminder.has(e.id) });

  const shift = (n: number) => (view === "day" ? addDays(anchor, n) : view === "week" ? addDays(anchor, 7 * n) : (() => { const [y, m] = anchor.split("-").map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0, 10); })());
  const href = (p: Partial<{ view: View; date: string }>) => `/diary?view=${p.view ?? view}&date=${p.date ?? anchor}`;
  const dayLabel = (d: string, opts: { weekday?: "long" | "short"; day?: "numeric"; month?: "long" | "short"; year?: "numeric" }) => format.dateTime(new Date(`${d}T12:00:00Z`), { ...opts, timeZone: "UTC" });
  const title = view === "month" ? dayLabel(anchor, { month: "long", year: "numeric" }) : view === "week" ? `${dayLabel(from, { day: "numeric", month: "short" })} – ${dayLabel(to, { day: "numeric", month: "short" })}` : dayLabel(anchor, { weekday: "long", day: "numeric", month: "long" });

  const days: string[] = view === "month" ? grid : Array.from({ length: view === "day" ? 1 : 7 }, (_, i) => addDays(from, i));
  const schoolFor = (d: string) => ({
    lessons: (school?.lessons ?? []).filter((l) => l.weekday === weekdayOf(d)),
    assessments: (school?.assessments ?? []).filter((a) => a.date === d),
  });
  const diaryFor = (d: string) => diary.dated.filter((o) => o.date === d);
  const weekdays = t("weekdaysShort").split(",");

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <nav className="inline-flex rounded-card border border-border bg-surface p-1" aria-label={t("views.label")}>
              {(["day", "week", "month"] as const).map((v) => (
                <Link key={v} href={href({ view: v })} aria-current={view === v ? "page" : undefined} className={cn("rounded-control px-4 py-2 text-sm font-semibold", view === v ? "bg-accent-soft text-accent-ink" : "text-muted hover:text-text")}>{t(`views.${v}`)}</Link>
              ))}
            </nav>
            <div className="flex items-center gap-1">
              <Link href={href({ date: shift(-1) })} aria-label={t("prev")} className="rounded-control p-2 text-muted hover:bg-surface-2"><ChevronLeft className="size-5" aria-hidden /></Link>
              <span className="min-w-40 text-center font-bold text-text capitalize-first">{title}</span>
              <Link href={href({ date: shift(1) })} aria-label={t("next")} className="rounded-control p-2 text-muted hover:bg-surface-2"><ChevronRight className="size-5" aria-hidden /></Link>
            </div>
            {anchor !== today && <Link href={href({ date: today })} className="text-sm font-semibold text-accent-ink">{t("today")}</Link>}
          </div>

          <EntryForm defaultDate={view === "day" ? anchor : today} categories={categories} />

          <div className="flex flex-wrap gap-3 text-xs text-muted" aria-hidden>
            <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-accent" />{t("legend.personal")}</span>
            <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-sky-500" />{t("legend.school")}</span>
            <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-warning" />{t("legend.assessment")}</span>
          </div>

          {view === "month" ? (
            <Card className="p-3 sm:p-4">
              <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-muted">{weekdays.map((w) => <div key={w} className="py-1">{w}</div>)}</div>
              <div className="grid grid-cols-7 gap-1">
                {days.map((d) => {
                  const personal = diaryFor(d);
                  const s = schoolFor(d);
                  const inMonth = d.slice(0, 7) === anchor.slice(0, 7);
                  return (
                    <Link key={d} href={href({ view: "day", date: d })} aria-label={dayLabel(d, { day: "numeric", month: "long" })}
                      className={cn("flex min-h-16 flex-col gap-1 rounded-control border p-1.5 text-left text-xs hover:border-accent", d === today ? "border-accent" : "border-transparent", !inMonth && "opacity-40")}>
                      <span className={cn("font-semibold", d === today ? "text-accent-ink" : "text-text")}>{Number(d.slice(8))}</span>
                      <span className="flex flex-wrap gap-0.5">
                        {personal.slice(0, 3).map((o, i) => <span key={i} className="size-1.5 rounded-full bg-accent" />)}
                        {s.assessments.map((a) => <span key={a.id} className="size-1.5 rounded-full bg-warning" />)}
                      </span>
                      {personal[0] && <span className="hidden truncate text-[11px] text-muted sm:block">{personal[0].entry.title}</span>}
                    </Link>
                  );
                })}
              </div>
            </Card>
          ) : (
            <div className="flex flex-col gap-3">
              {days.map((d) => {
                const personal = diaryFor(d);
                const s = schoolFor(d);
                return (
                  <Card key={d} className="flex flex-col gap-2 p-4 sm:p-5">
                    <h2 className={cn("text-sm font-bold capitalize-first", d === today ? "text-accent-ink" : "text-text")}>{dayLabel(d, { weekday: "long", day: "numeric", month: "short" })}</h2>
                    {s.assessments.map((a) => (
                      <Link key={a.id} href={prepareHref(a)} className="flex items-center gap-2 rounded-field border-l-4 border-l-warning bg-warning-soft/50 p-3 text-sm">
                        <Badge tone="warning">{t(`school.${a.kind}`)}</Badge><span className="font-semibold text-text">{a.subject}</span>{a.title && <span className="truncate text-muted">{a.title}</span>}
                      </Link>
                    ))}
                    {s.lessons.length > 0 && (
                      <p className="rounded-field border-l-4 border-l-sky-500 bg-surface-2 px-3 py-2 text-xs text-muted">
                        <span className="font-semibold text-text">{t("school.lessons", { n: s.lessons.length })}</span> · {s.lessons.map((l) => `${l.startsAt.slice(0, 5)} ${l.subject}`).join(" · ")}
                      </p>
                    )}
                    {personal.map((o) => <EntryCard key={`${o.entry.id}-${o.date}`} entry={toView(o.entry)} date={o.date} categories={categories} />)}
                    {personal.length === 0 && s.assessments.length === 0 && s.lessons.length === 0 && <p className="text-sm text-muted">{t("emptyDay")}</p>}
                  </Card>
                );
              })}
            </div>
          )}

          <section className="flex flex-col gap-3">
            <h2 className="flex items-center gap-2 text-lg font-bold text-text"><NotebookPen className="size-5 text-accent-ink" aria-hidden />{t("notesTitle")}</h2>
            <AutoSubmitForm action="/diary" className="flex flex-wrap gap-2">
              <input type="hidden" name="view" value={view} /><input type="hidden" name="date" value={anchor} />
              <div className="relative min-w-48 flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
                <input name="q" defaultValue={sp.q ?? ""} placeholder={t("search")} aria-label={t("search")} className="h-10 w-full rounded-control border border-border bg-surface pr-3 pl-9 text-sm outline-none focus:border-accent" />
              </div>
              <select name="category" defaultValue={sp.category ?? ""} aria-label={t("fields.category")} className="h-10 rounded-control border border-border bg-surface px-3 text-sm">
                <option value="">{t("allCategories")}</option>
                {categories.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <button className="sr-only">{t("apply")}</button>
            </AutoSubmitForm>
            {(results ?? diary.undated).length === 0 ? (
              <Card><EmptyState icon={<NotebookPen className="size-6" aria-hidden />} title={searching ? t("noMatches") : t("noNotes")} description={searching ? undefined : t("noNotesDescription")} /></Card>
            ) : (
              <div className="flex flex-col gap-2">{(results ?? diary.undated).map((e) => <EntryCard key={e.id} entry={toView(e)} categories={categories} />)}</div>
            )}
          </section>
        </div>

        <aside className="flex flex-col gap-4">
          <Card className="flex flex-col gap-3">
            <h2 className="flex items-center gap-2 font-bold text-text"><Bell className="size-5 text-accent-ink" aria-hidden />{t("reminders.title")}</h2>
            {reminders.length === 0 ? <p className="text-sm text-muted">{t("reminders.empty")}</p> : (
              <ul className="flex flex-col divide-y divide-border">
                {reminders.map((r) => (
                  <li key={r.id} className="flex items-center gap-2 py-2 text-sm">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-text">{r.title}</p>
                      <p className="text-xs text-muted">{format.dateTime(r.remindAt, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: tz })}{r.recurrence !== "none" ? ` · ${t(`recurrence.${r.recurrence}`)}` : ""}</p>
                    </div>
                    <DeleteReminder id={r.id} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card className="flex flex-col gap-3">
            <h2 className="font-bold text-text">{t("reminders.new")}</h2>
            <ReminderForm defaultDate={today} />
          </Card>
          <p className="text-xs text-muted">{t("privacy")}</p>
        </aside>
      </div>
    </>
  );
}
