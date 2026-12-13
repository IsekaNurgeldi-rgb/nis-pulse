import { GraduationCap, MapPin } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { cn } from "@/lib/utils";
import { hhmm } from "@/lib/dates";
import { prepareHref, type AssessmentView, type LessonView } from "@/server/schedule";

export async function LessonRow({ lesson, state }: { lesson: LessonView; state?: "now" | "next" | "past" }) {
  const t = await getTranslations("schedule");
  return (
    <li
      className={cn(
        "flex items-center gap-4 rounded-field px-4 py-3 transition-colors",
        state === "now" ? "bg-accent-soft" : "bg-surface-2",
        state === "past" && "opacity-60",
      )}
    >
      <div className="w-14 shrink-0 text-sm tabular-nums">
        <p className="font-bold text-text">{hhmm(lesson.startsAt)}</p>
        <p className="text-muted">{hhmm(lesson.endsAt)}</p>
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold text-text">{lesson.subject}</p>
        <p className="flex items-center gap-1 text-sm text-muted">
          {t("period", { n: lesson.period })}
          {lesson.room && (
            <>
              <span aria-hidden>·</span>
              <MapPin className="size-3.5" aria-hidden />
              {lesson.room}
            </>
          )}
        </p>
      </div>
      {state === "now" && <span className="text-xs font-bold text-accent-ink">{t("now")}</span>}
      {state === "next" && <span className="text-xs font-bold text-muted">{t("next")}</span>}
    </li>
  );
}

export async function AssessmentRow({ item, showDate, dateLabel }: { item: AssessmentView; showDate?: boolean; dateLabel?: string }) {
  const t = await getTranslations("schedule");
  const soch = item.kind === "soch";
  return (
    <li
      className={cn(
        "flex flex-col gap-3 rounded-field border-l-4 px-4 py-3 sm:flex-row sm:items-center",
        soch ? "border-warning bg-warning-soft/60" : "border-accent bg-accent-soft/50",
      )}
    >
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2">
          <span className={cn("rounded-md px-1.5 py-0.5 text-[11px] font-extrabold tracking-wide", soch ? "bg-warning text-white dark:text-black" : "bg-accent text-on-accent")}>
            {t(`kinds.${item.kind}`)}
          </span>
          <span className="font-semibold text-text">{item.subject}</span>
        </p>
        <p className="mt-1 text-sm text-muted">
          {[showDate ? dateLabel : null, item.startsAt ? hhmm(item.startsAt) : null, item.title, item.quarter ? t("quarter", { n: item.quarter }) : null, item.room]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      <Link
        href={prepareHref(item)}
        className="inline-flex h-9 shrink-0 items-center gap-1.5 self-start rounded-control border border-border bg-surface px-3 text-sm font-semibold text-text hover:border-border-strong sm:self-center"
      >
        <GraduationCap className="size-4" aria-hidden />
        {t("prepare")}
      </Link>
    </li>
  );
}
