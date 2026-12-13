import { ArrowRight, BrainCircuit, Sparkles } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Card, CardHeader, linkCardClass, StretchedLink } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { Recommendation } from "@/lib/mentor/recommend";

/** "Your AI mentor" on the home page: advice from real data, each with one clear next step. */
export async function MentorCard({ items, aiAvailable, className }: { items: Recommendation[]; aiAvailable: boolean; className?: string }) {
  // Typed lookup exceeds TS instantiation depth for this large namespace; keys are covered by the i18n test.
  const t = (await getTranslations("mentor" as never)) as unknown as (key: string, values?: Record<string, string | number>) => string;
  const text = (r: Recommendation) => {
    switch (r.kind) {
      case "plan_today":
        return t("rec.plan_today", { ...r.params, kindLabel: t(`kinds.${r.params.kind}`) });
      case "make_plan":
        return t("rec.make_plan", { ...r.params, kindLabel: t(`kinds.${r.params.kind}`) });
      case "add_topics":
        return t("rec.add_topics", { ...r.params, kindLabel: t(`kinds.${r.params.kind}`) });
      case "review_due":
        return t("rec.review_due", r.params);
      case "strong_then":
        return t("rec.strong_then", r.params);
      case "busy_day":
        return t("rec.busy_day", r.params);
      case "diagnostic":
        return t("rec.diagnostic");
      default:
        return t("rec.no_data");
    }
  };
  const cta = (r: Recommendation) => t(`cta.${r.kind}`);
  return (
    <Card className={cn(className, aiAvailable && linkCardClass)}>
      <CardHeader
        title={<span className="flex items-center gap-2"><BrainCircuit className="size-5 text-accent-ink" aria-hidden />{t("title")}</span>}
        action={aiAvailable ? <StretchedLink href="/ai?mode=plan">{t("ask")}</StretchedLink> : undefined}
      />
      <ul className="flex flex-col gap-2">
        {items.map((r, i) => (
          <li key={i}>
            <Link href={r.href} className="group flex items-start gap-3 rounded-field bg-surface-2 px-4 py-3 transition-colors hover:bg-accent-soft/50">
              <Sparkles className="mt-0.5 size-4 shrink-0 text-accent-ink" aria-hidden />
              <span className="min-w-0 flex-1 text-[15px] text-text">{text(r)}</span>
              <span className="mt-0.5 inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-accent-ink">{cta(r)}<ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden /></span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted">{t("basis")}</p>
    </Card>
  );
}
