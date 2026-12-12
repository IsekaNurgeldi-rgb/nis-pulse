"use client";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/card";
import type { ConnectSettingsView } from "@/lib/connect/providers";
import { updateConnectSettings, updateSchoolSource } from "./actions";

const SWITCHES = ["enabled", "importEnabled", "demoEnabled", "officialEnabled", "senimEnabled"] as const;

export function ConnectSettingsForm({ settings, senimAllowed }: { settings: ConnectSettingsView; senimAllowed: boolean }) {
  const t = useTranslations("connectAdmin");
  const router = useRouter();
  const [v, setV] = useState(settings);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  function save(next: ConnectSettingsView) {
    start(async () => {
      const res = await updateConnectSettings(next).catch(() => ({ ok: false as const, error: "network" }));
      setMsg(res.ok ? { ok: true, text: t("saved") } : { ok: false, text: t(`errors.${res.error as "generic"}`) });
      if (res.ok) router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-3">
      {SWITCHES.map((k) => {
        const locked = k === "officialEnabled" || (k === "senimEnabled" && !senimAllowed && !v.senimEnabled);
        return (
          <label key={k} className="flex items-start gap-3 text-sm">
            <input type="checkbox" checked={v[k]} disabled={locked} onChange={(e) => setV({ ...v, [k]: e.target.checked })} className="mt-0.5 size-5 accent-[var(--color-accent)]" />
            <span>
              <span className="font-semibold text-text">{t(`switches.${k}`)}</span>
              {locked && <span className="block text-xs text-muted">{t("lockedReal")}</span>}
            </span>
          </label>
        );
      })}
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-semibold text-text">{t("pauseNote")}</span>
        <input value={v.pauseNote ?? ""} onChange={(e) => setV({ ...v, pauseNote: e.target.value })} maxLength={300} className="h-10 rounded-control border border-border bg-surface px-3" />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => save(v)} loading={pending}>{t("save")}</Button>
        {settings.enabled && (
          <Button variant="danger" onClick={() => save({ ...v, enabled: false })} loading={pending} data-testid="connect-kill">
            {t("pauseNow")}
          </Button>
        )}
      </div>
      {msg && <Alert tone={msg.ok ? "accent" : "danger"}>{msg.text}</Alert>}
    </div>
  );
}

export function SchoolSourceRow(props: { schoolId: string; name: string; source: "none" | "official_nis" | "senim"; status: "not_verified" | "awaiting_permission" | "verified" | "disabled"; note: string }) {
  const t = useTranslations("connectAdmin");
  const tc = useTranslations("grades.connect");
  const [source, setSource] = useState(props.source);
  const [status, setStatus] = useState(props.status === "verified" ? "awaiting_permission" : props.status);
  const [note, setNote] = useState(props.note);
  const [state, setState] = useState<"idle" | "saved" | "error">("idle");
  const [pending, start] = useTransition();
  return (
    <tr className="border-t border-border align-top">
      <td className="py-2 pr-3 font-semibold text-text">{props.name}</td>
      <td className="py-2 pr-3">
        <select value={source} onChange={(e) => setSource(e.target.value as typeof source)} aria-label={t("source")} className="h-9 rounded-control border border-border bg-surface px-2">
          <option value="none">{t("sourceNone")}</option>
          <option value="official_nis">{tc("providers.official_nis.name")}</option>
          <option value="senim">{tc("providers.senim.name")}</option>
        </select>
      </td>
      <td className="py-2 pr-3">
        <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label={t("status")} className="h-9 rounded-control border border-border bg-surface px-2">
          {(["not_verified", "awaiting_permission", "disabled"] as const).map((s) => <option key={s} value={s}>{tc(`schoolStatuses.${s}`)}</option>)}
        </select>
      </td>
      <td className="py-2 pr-3">
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} aria-label={t("note")} className="h-9 w-full rounded-control border border-border bg-surface px-2" />
      </td>
      <td className="py-2 text-right">
        <Button
          size="sm"
          variant="secondary"
          loading={pending}
          onClick={() =>
            start(async () => {
              const res = await updateSchoolSource({ schoolId: props.schoolId, source, status, note: note || null }).catch(() => ({ ok: false }));
              setState(res.ok ? "saved" : "error");
            })
          }
        >
          {state === "saved" ? t("savedShort") : state === "error" ? t("errorShort") : t("save")}
        </Button>
      </td>
    </tr>
  );
}
