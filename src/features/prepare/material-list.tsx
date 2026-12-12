import { BookOpen } from "lucide-react";
import type { getTranslations } from "next-intl/server";
import { Badge, Card, EmptyState } from "@/components/ui/card";
import { translateDynamic } from "@/i18n/dynamic";
import type { getMaterials } from "@/server/prepare";
import { DeleteMaterial, ExternalLinkIcon } from "./prepare-ui";

export function MaterialList({ materials, t, emptyTitle }: { materials: Awaited<ReturnType<typeof getMaterials>>; t: Awaited<ReturnType<typeof getTranslations<"prepare">>>; emptyTitle: string }) {
  if (materials.length === 0) return <Card><EmptyState icon={<BookOpen className="size-6" aria-hidden />} title={emptyTitle} description={t("materials.emptyDescription")} /></Card>;
  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {materials.map((m) => (
        <li key={m.id} className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              {m.url ? (
                <a href={m.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 font-semibold text-text hover:text-accent-ink">{m.title}<ExternalLinkIcon /></a>
              ) : <p className="font-semibold text-text">{m.title}</p>}
              <p className="text-xs text-muted">{m.subject}{m.topic ? ` · ${m.topic}` : ""}</p>
            </div>
            <DeleteMaterial id={m.id} />
          </div>
          {m.description && <p className="text-sm text-muted">{m.description}</p>}
          <div className="flex flex-wrap gap-1.5">
            <Badge>{translateDynamic(t, `materials.types.${m.type}`, "materials.types.theory")}</Badge>
            <Badge tone={m.scope === "class" ? "accent" : "neutral"}>{t(`materials.scopes.${m.scope}`)}</Badge>
            <Badge>{m.language.toUpperCase()}</Badge>
            {m.level && <Badge>{translateDynamic(t, `materials.levels.${m.level}`, "materials.levels.medium")}</Badge>}
            {m.minutes && <Badge>{t("materials.minutes", { n: m.minutes })}</Badge>}
            {m.source && <Badge>{m.source}</Badge>}
          </div>
        </li>
      ))}
    </ul>
  );
}
