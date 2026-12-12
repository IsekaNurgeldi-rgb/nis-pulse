"use client";
import { CircleAlert, FileUp, Lightbulb, Lock, PlugZap, RefreshCw, Save, ShieldCheck, Trash2, Unplug, WifiOff } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Alert, Badge, Card } from "@/components/ui/card";
import { recordConnectEvent, saveConnectAsManual } from "@/features/connect/actions";
import { demoGrades } from "@/lib/connect/demo";
import { connectInsights, isAlreadyManual, type ManualEntry } from "@/lib/connect/insights";
import { groupEntries, MAX_JOURNAL_CHARS, readJournal } from "@/lib/connect/journal";
import { CONNECT_IDLE_MS, CONNECT_PROVIDER_IDS, nextState, PROVIDERS, type Availability, type ConnectEvent, type ConnectProviderId, type ConnectState } from "@/lib/connect/providers";
import type { Mark } from "@/lib/grades/nis";
import type { ParsedGrade, SubjectNames } from "@/lib/grades/parse";
import { cn } from "@/lib/utils";
import { SochCalculator } from "./grades-ui";

const MARK_TONE: Record<number, string> = {
  5: "bg-accent text-on-accent",
  4: "bg-accent-soft text-accent-ink",
  3: "bg-warning-soft text-warning",
  2: "bg-danger-soft text-danger",
};

type Row = ParsedGrade & { uid: number; pick: boolean };
type Session = { provider: "import" | "demo"; quarter: number; rows: Row[]; fetchedAt: Date };

export type SchoolOption = { id: string; name: string; source: "none" | "official_nis" | "senim"; status: "not_verified" | "awaiting_permission" | "verified" | "disabled" };

/**
 * Mode B — NIS Connect. Zero retention: results live only in this component's memory.
 * They are never sent to the server (except an explicit, confirmed copy into manual grades),
 * never written to localStorage / IndexedDB / Cache API, and are dropped on disconnect,
 * leaving the page, reload, sign-out or 30 minutes of inactivity.
 */
export function NisConnect({
  refs,
  subjects,
  availability,
  schools,
  mySchoolId,
  manual,
  defaultQuarter,
}: {
  refs: SubjectNames[];
  subjects: { id: string; name: string }[];
  availability: Record<ConnectProviderId, Availability>;
  schools: SchoolOption[];
  mySchoolId: string | null;
  manual: ManualEntry[];
  defaultQuarter: number;
}) {
  const t = useTranslations("grades.connect");
  const tg = useTranslations("grades");
  const [schoolId, setSchoolId] = useState(mySchoolId ?? schools[0]?.id ?? "");
  const [provider, setProvider] = useState<ConnectProviderId | null>(null);
  const [state, setState] = useState<ConnectState>("not_connected");
  const [consent, setConsent] = useState(false);
  const [text, setText] = useState("");
  const [quarter, setQuarter] = useState(defaultQuarter);
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [online, setOnline] = useState(true);
  const [showInsights, setShowInsights] = useState(false);
  const [confirmSave, setConfirmSave] = useState(false);
  const [understood, setUnderstood] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);
  const uid = useRef(0);
  const names = useMemo(() => new Map(subjects.map((s) => [s.id, s.name])), [subjects]);
  const school = schools.find((s) => s.id === schoolId);

  const send = useCallback(
    (e: ConnectEvent, p: ConnectProviderId | null = provider) => {
      if (!p) return;
      setState((s) => nextState(s, availability[p], e, PROVIDERS[p].needsNetwork));
    },
    [availability, provider],
  );

  const drop = useCallback(() => {
    setSession(null);
    setText("");
    setShowInsights(false);
    setConfirmSave(false);
    setUnderstood(false);
    setSaveMsg(null);
  }, []);

  // Online / offline.
  useEffect(() => {
    const update = () => {
      const on = navigator.onLine;
      setOnline(on);
      send({ type: on ? "online" : "offline" });
    };
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, [send]);

  // Session expiry: transient data disappears after inactivity.
  useEffect(() => {
    if (!session) return;
    let timer = window.setTimeout(expire, CONNECT_IDLE_MS);
    function expire() {
      drop();
      send({ type: "timeout" });
      void recordConnectEvent(session!.provider, "expired");
    }
    const bump = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(expire, CONNECT_IDLE_MS);
    };
    window.addEventListener("pointerdown", bump);
    window.addEventListener("keydown", bump);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointerdown", bump);
      window.removeEventListener("keydown", bump);
    };
  }, [session, drop, send]);

  function choose(p: ConnectProviderId) {
    drop();
    setError(null);
    setProvider(p);
    setState(nextState("not_connected", availability[p], { type: "connect" }, PROVIDERS[p].needsNetwork));
    if (availability[p] === "disabled") void recordConnectEvent(p, "disabled");
  }

  function disconnect() {
    if (provider) send({ type: "disconnect" });
    drop();
    setProvider(null);
    setState("not_connected");
  }

  function load(p: "import" | "demo", parsed: ParsedGrade[]) {
    send({ type: "fetch" }, p);
    if (parsed.length === 0) {
      send({ type: "empty" }, p);
      setError(t("nothingFound"));
      void recordConnectEvent(p, "empty");
      return;
    }
    setError(null);
    setSession({ provider: p, quarter, fetchedAt: new Date(), rows: parsed.map((g) => ({ ...g, uid: ++uid.current, pick: false })) });
    send({ type: "success" }, p);
    void recordConnectEvent(p, "ok");
  }

  async function onFile(f: File | undefined) {
    if (!f) return;
    if (fileInput.current) fileInput.current.value = "";
    if (f.size > MAX_JOURNAL_CHARS * 2) return setError(t("tooBig"));
    load("import", readJournal(await f.text(), refs).entries);
  }

  function patch(id: number, p: Partial<Row>) {
    setSession((s) => (s ? { ...s, rows: s.rows.map((r) => (r.uid === id ? { ...r, ...p } : r)) } : s));
  }

  const groups = useMemo(() => (session ? groupEntries(session.rows, names) : []), [session, names]);
  const insights = useMemo(() => connectInsights(groups), [groups]);
  const savable = (r: Row) => Boolean(r.subjectId) && r.maxScore !== null && r.maxScore > 0 && r.score >= 0 && r.score <= r.maxScore && !isAlreadyManual(r, session?.quarter ?? quarter, manual);
  const picked = session?.rows.filter((r) => r.pick && savable(r)) ?? [];
  const sourceLabel = session?.provider === "demo" ? t("source.demo") : t("source.import");

  function saveManual() {
    if (!session || picked.length === 0) return;
    start(async () => {
      const res = await saveConnectAsManual(
        picked.map((r) => ({ subjectId: r.subjectId!, kind: r.kind, score: r.score, maxScore: r.maxScore!, date: r.date, title: r.title, quarter: session.quarter })),
        understood,
      ).catch(() => ({ ok: false as const, error: "network" }));
      if (res.ok) {
        setSaveMsg(t("saved", { n: res.saved ?? 0, skipped: res.skipped ?? 0 }));
        setConfirmSave(false);
        setUnderstood(false);
        setSession((s) => (s ? { ...s, rows: s.rows.map((r) => ({ ...r, pick: false })) } : s));
        void recordConnectEvent(session.provider, "saved_manual");
      } else setSaveMsg(t("saveFailed"));
    });
  }

  const stateTone = state === "ready" ? "accent" : state === "awaiting_permission" || state === "expired" || state === "offline" ? "warning" : "neutral";

  return (
    <div className="flex flex-col gap-4" data-testid="nis-connect">
      <Card className="flex flex-col gap-4">
        <div className="flex items-start gap-3">
          <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-ink">
            <PlugZap className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-bold text-text">{t("title")}</h2>
            <p className="text-sm text-muted">{t("description")}</p>
          </div>
          <Badge tone={stateTone} data-testid="connect-state">{t(`state.${state}`)}</Badge>
        </div>

        <label className="flex flex-col gap-1 text-sm">
          <span className="font-semibold text-text">{t("school")}</span>
          <select value={schoolId} onChange={(e) => setSchoolId(e.target.value)} className="h-10 max-w-full rounded-control border border-border bg-surface px-3">
            {schools.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          {school && (
            <span className="text-xs text-muted">
              {t("schoolStatus", { status: t(`schoolStatuses.${school.status}`) })}
            </span>
          )}
        </label>

        <ul className="grid gap-2 sm:grid-cols-2">
          {CONNECT_PROVIDER_IDS.map((p) => {
            const a = availability[p];
            return (
              <li key={p} className={cn("flex flex-col gap-2 rounded-field border p-3", provider === p ? "border-accent bg-accent-soft/30" : "border-border")}>
                <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-text">
                  {t(`providers.${p}.name`)}
                  <Badge tone={a === "available" ? "accent" : a === "awaiting_permission" ? "warning" : "neutral"}>{t(`availability.${a}`)}</Badge>
                </span>
                <span className="text-xs text-muted">{t(`providers.${p}.note`)}</span>
                <Button size="sm" variant={a === "available" ? "secondary" : "ghost"} disabled={a !== "available"} onClick={() => choose(p)} className="self-start" data-testid={`connect-${p}`}>
                  {t("connect")}
                </Button>
              </li>
            );
          })}
        </ul>
        <p className="flex items-start gap-2 text-xs text-muted">
          <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {t("noPasswords")}
        </p>
        {!online && (
          <Alert tone="warning">
            <span className="inline-flex items-center gap-2"><WifiOff className="size-4" aria-hidden />{t("offline")}</span>
          </Alert>
        )}
        {state === "expired" && <Alert tone="warning">{t("expired")}</Alert>}
      </Card>

      {provider && availability[provider] === "available" && !consent && (
        <Card className="flex flex-col gap-3">
          <h3 className="flex items-center gap-2 font-semibold text-text">
            <ShieldCheck className="size-5 text-accent-ink" aria-hidden />
            {t("consentTitle")}
          </h3>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
            <li>{t("consent1")}</li>
            <li>{t("consent2")}</li>
            <li>{t("consent3")}</li>
            <li>{t("consent4")}</li>
          </ul>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setConsent(true)} data-testid="connect-agree">{t("agree")}</Button>
            <Button variant="ghost" onClick={disconnect}>{t("cancel")}</Button>
          </div>
        </Card>
      )}

      {provider === "import" && consent && (
        <Card className="flex flex-col gap-3">
          <h3 className="font-semibold text-text">{t("howTitle")}</h3>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
            <li>{t("how1")}</li>
            <li>{t("how2")}</li>
            <li>{t("how3")}</li>
          </ol>
          <p className="text-xs text-muted">
            {t("screenshotHint")} <Link href="/grades" className="font-semibold text-accent-ink underline">{t("toManual")}</Link>
          </p>
          <label className="flex flex-col gap-2">
            <span className="text-sm font-semibold text-text">{t("pasteLabel")}</span>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={5}
              maxLength={MAX_JOURNAL_CHARS}
              autoComplete="off"
              spellCheck={false}
              data-private="true"
              placeholder={t("pastePlaceholder")}
              className="rounded-field border border-border bg-surface px-4 py-3 text-[15px] outline-none focus:border-accent focus:ring-4 focus:ring-ring/40"
            />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <QuarterSelect value={quarter} onChange={setQuarter} label={tg("fields.quarter")} format={(n) => tg("quarterShort", { n })} />
            <Button onClick={() => load("import", readJournal(text, refs).entries)} disabled={!text.trim()} data-testid="connect-read">{t("read")}</Button>
            <Button variant="secondary" onClick={() => fileInput.current?.click()}>
              <FileUp className="size-4" aria-hidden />
              {t("file")}
            </Button>
            <input ref={fileInput} type="file" accept=".html,.htm,.txt,text/html,text/plain" className="hidden" aria-label={t("file")} onChange={(e) => onFile(e.target.files?.[0])} />
          </div>
        </Card>
      )}

      {provider === "demo" && consent && !session && (
        <Card className="flex flex-wrap items-center gap-3">
          <p className="flex-1 text-sm text-muted">{t("demoIntro")}</p>
          <Button onClick={() => load("demo", demoGrades(subjects))} data-testid="connect-demo-load">{t("demoLoad")}</Button>
        </Card>
      )}

      {error && <Alert tone="warning">{error}</Alert>}

      {session && (
        <>
          <Card className="flex flex-wrap items-center gap-3">
            <Badge tone={session.provider === "demo" ? "warning" : "accent"}>{sourceLabel}</Badge>
            <span className="text-sm text-muted">
              {t("fetchedAt", { time: session.fetchedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) })} · {tg("quarterN", { n: session.quarter })}
            </span>
            <div className="ml-auto flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => (session.provider === "demo" ? load("demo", demoGrades(subjects)) : text.trim() ? load("import", readJournal(text, refs).entries) : fileInput.current?.click())}>
                <RefreshCw className="size-4" aria-hidden />
                {t("refresh")}
              </Button>
              <Button size="sm" variant="ghost" onClick={disconnect} data-testid="connect-disconnect">
                <Unplug className="size-4" aria-hidden />
                {t("disconnect")}
              </Button>
            </div>
            <p className="w-full text-xs text-muted">{t("separate")}</p>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2" data-testid="connect-result">
            {groups.map((g) => (
              <Card key={g.key} className="flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h4 className="font-bold text-text">{g.name}</h4>
                    <p className="text-sm text-muted">
                      {g.result ? `${t("forecast")}: ${tg("percent", { percent: g.result.percent })}` : tg("noEntries")}
                    </p>
                    <p className="text-xs text-muted">{t("officialUnavailable")}</p>
                  </div>
                  <span aria-label={t("forecast")} className={cn("inline-flex size-10 items-center justify-center rounded-full text-lg font-extrabold", g.result ? MARK_TONE[g.result.mark] : "bg-surface-2 text-muted")}>
                    {g.result?.mark ?? "–"}
                  </span>
                </div>
                <ul className="flex flex-col gap-2 text-sm">
                  {g.entries.map((r) => {
                    const dup = isAlreadyManual(r, session.quarter, manual);
                    return (
                      <li key={r.uid} className="flex flex-wrap items-center gap-2 rounded-field border border-border p-2">
                        <input type="checkbox" checked={r.pick && savable(r)} disabled={!savable(r)} onChange={(e) => patch(r.uid, { pick: e.target.checked })} aria-label={t("pick")} className="size-5 accent-[var(--color-accent)]" />
                        {!r.subjectId && (
                          <select value="" onChange={(e) => patch(r.uid, { subjectId: e.target.value || null })} aria-label={tg("fields.subject")} className="h-9 min-w-0 flex-1 rounded-control border border-warning bg-surface px-2 text-sm">
                            <option value="">{t("pickSubject")}</option>
                            {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                          </select>
                        )}
                        <select value={r.kind} onChange={(e) => patch(r.uid, { kind: e.target.value as "sor" | "soch" })} aria-label={tg("fields.kind")} className="h-9 rounded-control border border-border bg-surface px-2 text-sm font-semibold">
                          <option value="sor">{tg("kinds.sor")}</option>
                          <option value="soch">{tg("kinds.soch")}</option>
                        </select>
                        <NumInput value={r.score} onChange={(v) => patch(r.uid, { score: v ?? 0 })} label={tg("fields.score")} />
                        <span className="text-muted">/</span>
                        <NumInput value={r.maxScore} onChange={(v) => patch(r.uid, { maxScore: v })} label={tg("fields.maxScore")} />
                        {r.title && <span className="text-xs text-muted">{r.title}</span>}
                        {dup && <Badge tone="neutral">{t("alreadyManual")}</Badge>}
                        <button type="button" onClick={() => setSession((s) => (s ? { ...s, rows: s.rows.filter((x) => x.uid !== r.uid) } : s))} aria-label={t("removeRow")} className="ml-auto rounded-control p-1 text-muted hover:text-danger">
                          <Trash2 className="size-4" aria-hidden />
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {g.incomplete > 0 && <p className="text-xs text-warning">{t("incomplete", { n: g.incomplete })}</p>}
                {g.subjectId && !g.entries.some((e) => e.kind === "soch") && (
                  <SochCalculator
                    subjectId={g.subjectId}
                    entries={g.entries.filter((e) => e.maxScore !== null).map((e) => ({ kind: e.kind, score: e.score, maxScore: e.maxScore! }))}
                    target={null as Mark | null}
                    persist={false}
                  />
                )}
              </Card>
            ))}
          </div>

          <Card className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" onClick={() => setShowInsights((v) => !v)}>
                <Lightbulb className="size-4" aria-hidden />
                {t("insightsButton")}
              </Button>
              <Button variant="secondary" disabled={picked.length === 0} onClick={() => setConfirmSave(true)} data-testid="connect-save-open">
                <Save className="size-4" aria-hidden />
                {t("saveN", { n: picked.length })}
              </Button>
            </div>
            {showInsights && (
              <div className="flex flex-col gap-2" data-testid="connect-insights">
                <p className="text-xs text-muted">{t("insightsNote")}</p>
                {insights.length === 0 ? (
                  <p className="text-sm text-text">{t("insightsNone")}</p>
                ) : (
                  <ul className="flex flex-col gap-1 text-sm text-text">
                    {insights.map((i, n) => (
                      <li key={n} className="flex items-start gap-2">
                        <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                        {t(`insight.${i.kind}`, { name: i.name, percent: i.percent, mark: i.mark, next: i.next ?? 0, gap: i.gap ?? 0 })}
                      </li>
                    ))}
                  </ul>
                )}
                <p className="text-xs text-muted">
                  {t("insightsPrep")} <Link href="/prepare" className="font-semibold text-accent-ink underline">{t("toPrepare")}</Link> · <Link href="/focus" className="font-semibold text-accent-ink underline">{t("toFocus")}</Link>
                </p>
              </div>
            )}
            {confirmSave && (
              <div className="flex flex-col gap-2 rounded-field border border-warning/60 bg-warning-soft/30 p-3" data-testid="connect-save-confirm">
                <p className="text-sm text-text">{t("saveExplain", { n: picked.length })}</p>
                <label className="flex items-center gap-2 text-sm text-text">
                  <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} className="size-5 accent-[var(--color-accent)]" />
                  {t("saveUnderstand")}
                </label>
                <div className="flex flex-wrap gap-2">
                  <Button onClick={saveManual} disabled={!understood} loading={pending} data-testid="connect-save">{t("saveConfirm")}</Button>
                  <Button variant="ghost" onClick={() => setConfirmSave(false)}>{t("cancel")}</Button>
                </div>
              </div>
            )}
            {saveMsg && <Alert tone="accent">{saveMsg}</Alert>}
          </Card>
        </>
      )}
    </div>
  );
}

function QuarterSelect({ value, onChange, label, format }: { value: number; onChange: (n: number) => void; label: string; format: (n: number) => string }) {
  return (
    <select value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={label} className="h-10 rounded-control border border-border bg-surface px-3 text-sm">
      {[1, 2, 3, 4].map((q) => <option key={q} value={q}>{format(q)}</option>)}
    </select>
  );
}

function NumInput({ value, onChange, label }: { value: number | null; onChange: (v: number | null) => void; label: string }) {
  const [text, setText] = useState(value === null ? "" : String(value));
  return (
    <input
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const n = Number(e.target.value.replace(",", "."));
        onChange(e.target.value.trim() === "" || !Number.isFinite(n) ? null : n);
      }}
      inputMode="decimal"
      aria-label={label}
      placeholder="?"
      className={cn("h-9 w-16 rounded-control border bg-surface px-2 text-center text-sm font-bold tabular-nums", value === null ? "border-warning" : "border-border")}
    />
  );
}
