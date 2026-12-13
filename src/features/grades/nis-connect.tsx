"use client";
import { CircleAlert, FileUp, ImageUp, Lightbulb, Lock, PlugZap, RefreshCw, Save, ShieldCheck, Trash2, Unplug, WifiOff } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Alert, Badge, Card } from "@/components/ui/card";
import { recordConnectEvent, saveConnectAsManual } from "@/features/connect/actions";
import { demoGrades } from "@/lib/connect/demo";
import { bookmarkletSource, EXCHANGE_MESSAGE, exchangeToRows, READY_MESSAGE, sanitizeSharedText } from "@/lib/connect/exchange";
import { extractGrades } from "@/features/grades/import-actions";
import { normalizeOcrText } from "@/lib/ocr/normalize";
import { shrinkImage } from "@/lib/shrink-image";
import { connectInsights, crossSourceDuplicates, isAlreadyManual, type ManualEntry } from "@/lib/connect/insights";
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

type Source = "screenshot" | "import" | "demo";
const SOURCES: Source[] = ["screenshot", "import", "demo"];
type Row = ParsedGrade & { uid: number; pick: boolean; source: Source };
type Loaded = { rows: Row[]; fetchedAt: Date };

export type SchoolOption = { id: string; name: string; source: "none" | "official_nis" | "senim"; status: "not_verified" | "awaiting_permission" | "verified" | "disabled" };

/**
 * Mode B — NIS Connect. Several sources can be connected at the same time; each one
 * connects and disconnects on its own. Zero retention: results live only in this
 * component's memory. They are never sent to the server (except an explicit, confirmed
 * copy into manual grades), never written to localStorage / IndexedDB / Cache API, and
 * are dropped on disconnect, leaving the page, reload, sign-out or 30 minutes of inactivity.
 */
export function NisConnect({
  refs,
  subjects,
  availability,
  schools,
  mySchoolId,
  manual,
  defaultQuarter,
  ai,
}: {
  refs: SubjectNames[];
  subjects: { id: string; name: string }[];
  availability: Record<ConnectProviderId, Availability>;
  schools: SchoolOption[];
  mySchoolId: string | null;
  manual: ManualEntry[];
  defaultQuarter: number;
  /** Screenshot recognition: a vision model is configured and the student agreed to AI processing. */
  ai: { ready: boolean; consent: boolean };
}) {
  const t = useTranslations("grades.connect");
  const tg = useTranslations("grades");
  const [schoolId, setSchoolId] = useState(mySchoolId ?? schools[0]?.id ?? "");
  const [states, setStates] = useState<Partial<Record<ConnectProviderId, ConnectState>>>({});
  const [consent, setConsent] = useState(false);
  const [askConsentFor, setAskConsentFor] = useState<ConnectProviderId | null>(null);
  const [text, setText] = useState("");
  const [quarter, setQuarter] = useState(defaultQuarter);
  const [loaded, setLoaded] = useState<Partial<Record<Source, Loaded>>>({});
  const [error, setError] = useState<string | null>(null);
  const [online, setOnline] = useState(true);
  const [expired, setExpired] = useState(false);
  const [showInsights, setShowInsights] = useState(false);
  const [confirmSave, setConfirmSave] = useState(false);
  const [understood, setUnderstood] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);
  const uid = useRef(0);
  const names = useMemo(() => new Map(subjects.map((s) => [s.id, s.name])), [subjects]);
  const school = schools.find((s) => s.id === schoolId);
  // Real-school providers stay hidden until NIS permits them and the flag turns them on.
  const visibleProviders = CONNECT_PROVIDER_IDS.filter((p) => !PROVIDERS[p].realSchoolData || availability[p] === "available");
  const showSchool = visibleProviders.some((p) => PROVIDERS[p].realSchoolData);
  const connected = CONNECT_PROVIDER_IDS.filter((p) => states[p] && states[p] !== "not_connected" && states[p] !== "expired");
  const hasData = Object.keys(loaded).length > 0;
  const connectedImport = connected.includes("import");

  const send = useCallback(
    (p: ConnectProviderId, e: ConnectEvent) => setStates((m) => ({ ...m, [p]: nextState(m[p] ?? "not_connected", availability[p], e, PROVIDERS[p].needsNetwork) })),
    [availability],
  );

  const dropAll = useCallback(() => {
    setLoaded({});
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
      setStates((m) => {
        const next = { ...m };
        for (const p of Object.keys(m) as ConnectProviderId[]) next[p] = nextState(m[p]!, availability[p], { type: on ? "online" : "offline" }, PROVIDERS[p].needsNetwork);
        return next;
      });
    };
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, [availability]);

  // Session expiry: all temporary data disappears after inactivity.
  useEffect(() => {
    if (!hasData) return;
    const sources = Object.keys(loaded) as Source[];
    let timer = window.setTimeout(expire, CONNECT_IDLE_MS);
    function expire() {
      dropAll();
      setExpired(true);
      setStates((m) => {
        const next = { ...m };
        for (const p of [...new Set(sources.map((x) => (x === "screenshot" ? "import" : x)))] as ConnectProviderId[]) next[p] = nextState(m[p] ?? "ready", availability[p], { type: "timeout" }, false);
        return next;
      });
      for (const p of sources) void recordConnectEvent(p === "screenshot" ? "import" : p, "expired");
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
  }, [hasData, loaded, dropAll, availability]);


  // Opened by the journal bookmarklet (or a source's "share" button): receive the student's own grades by postMessage.
  const pendingShare = useRef<string | null>(null);
  const consentRef = useRef(consent);
  consentRef.current = consent;
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has("receive") || !window.opener) return;
    const opener = window.opener as Window;
    const onMessage = (e: MessageEvent) => {
      if (e.source !== opener || !e.data || e.data.type !== EXCHANGE_MESSAGE || e.data.v !== 1) return;
      window.removeEventListener("message", onMessage);
      window.history.replaceState(null, "", "/grades?mode=connect");
      const structured = e.data.grades ? exchangeToRows(e.data.grades, refs) : null;
      const text = typeof e.data.text === "string" ? sanitizeSharedText(e.data.text) : "";
      if (!consentRef.current) {
        pendingShare.current = text;
        setAskConsentFor("import");
        return;
      }
      send("import", { type: "connect" });
      load("import", structured ?? readJournal(text, refs).entries);
    };
    window.addEventListener("message", onMessage);
    // "Ready" carries no data, so any opener may hear it.
    opener.postMessage({ type: READY_MESSAGE }, "*");
    return () => window.removeEventListener("message", onMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const bookmarkRef = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    // React refuses javascript: hrefs in JSX, so the bookmarklet link is set directly.
    bookmarkRef.current?.setAttribute("href", bookmarkletSource(window.location.origin, t("bookmarkletEmpty")));
  });

  function connectProvider(p: ConnectProviderId) {
    setError(null);
    setExpired(false);
    if (availability[p] === "disabled") void recordConnectEvent(p, "disabled");
    if (!consent && availability[p] === "available") {
      setAskConsentFor(p);
      return;
    }
    send(p, { type: "connect" });
  }

  function agree() {
    setConsent(true);
    if (askConsentFor) {
      send(askConsentFor, { type: "connect" });
    }
    if (pendingShare.current) {
      const text = pendingShare.current;
      pendingShare.current = null;
      send("import", { type: "connect" });
      load("import", readJournal(text, refs).entries);
    }
    setAskConsentFor(null);
  }


  function disconnect(p: ConnectProviderId) {
    send(p, { type: "disconnect" });
    if (p === "import" || p === "demo") {
      setLoaded((m) => {
        const next = { ...m };
        delete next[p];
        if (p === "import") delete next.screenshot;
        return next;
      });
      if (p === "import") setText("");
    }
    setConfirmSave(false);
    setSaveMsg(null);
  }

  function disconnectAll() {
    for (const p of connected) send(p, { type: "disconnect" });
    dropAll();
  }

  function load(source: Source, parsed: ParsedGrade[]) {
    // A screenshot is part of the Import provider; it only gets its own label.
    const p: ConnectProviderId = source === "screenshot" ? "import" : source;
    send(p, { type: "fetch" });
    if (parsed.length === 0) {
      send(p, { type: "empty" });
      send(p, { type: "connect" });
      setError(t("nothingFound"));
      void recordConnectEvent(p, "empty");
      return;
    }
    setError(null);
    setLoaded((m) => ({ ...m, [source]: { fetchedAt: new Date(), rows: parsed.map((g) => ({ ...g, uid: ++uid.current, pick: false, source })) } }));
    send(p, { type: "success" });
    void recordConnectEvent(p, "ok");
  }


  /** Screenshot → vision model (through the NIS Pulse server, nothing stored) → rows the student can fix. */
  const shotInput = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [ocrShare, setOcrShare] = useState<number | null>(null);
  async function onShot(f: File | undefined | null) {
    if (shotInput.current) shotInput.current.value = "";
    if (!f || !f.type.startsWith("image/")) return;
    setError(null);
    setReading(true);
    send("import", { type: "fetch" });
    try {
      if (!(ai.ready && ai.consent)) {
        // Free path: Tesseract OCR in this browser. The image never leaves the device.
        setOcrShare(0);
        const { readImageText } = await import("@/lib/ocr/local-ocr");
        const text = await readImageText(f, ["rus", "eng", "kaz"], setOcrShare).catch(() => null);
        const rows = text === null ? [] : readJournal(normalizeOcrText(text), refs).entries;
        if (rows.length === 0) {
          send("import", { type: "empty" });
          send("import", { type: "connect" });
          setError(t(text === null ? "shotFailed" : "shotNothing"));
          void recordConnectEvent("import", text === null ? "error" : "empty");
          return;
        }
        load("screenshot", rows);
        return;
      }
      const form = new FormData();
      form.set("quarter", String(quarter));
      form.set("file", await shrinkImage(f));
      const res = await extractGrades(form).catch(() => ({ ok: false as const, error: "network" }));
      if (!res.ok) {
        send("import", { type: "empty" });
        send("import", { type: "connect" });
        setError(t(res.error === "nothing_found" ? "shotNothing" : res.error === "ai_not_configured" ? "shotAiOff" : res.error === "no_consent" ? "shotNoConsent" : "shotFailed"));
        void recordConnectEvent("import", res.error === "nothing_found" ? "empty" : "error");
        return;
      }
      if (res.rows[0]) setQuarter(res.rows[0].quarter);
      load("screenshot", res.rows.map((r) => ({ subjectId: r.subjectId, subjectText: r.subjectText, kind: r.kind, score: r.score, maxScore: r.maxScore, date: r.date, title: r.title })));
    } finally {
      setReading(false);
      setOcrShare(null);
    }
  }

  // Ctrl+V / ⌘V of a screenshot while Import is connected.
  useEffect(() => {
    if (!connectedImport) return;
    const onPaste = (e: ClipboardEvent) => {
      const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/"));
      if (f) {
        e.preventDefault();
        void onShot(f);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  });

  async function onFile(f: File | undefined) {
    if (!f) return;
    if (fileInput.current) fileInput.current.value = "";
    if (f.size > MAX_JOURNAL_CHARS * 2) return setError(t("tooBig"));
    load("import", readJournal(await f.text(), refs).entries);
  }

  function patch(id: number, p: Partial<Row>) {
    setLoaded((m) => {
      const next = { ...m };
      for (const k of Object.keys(next) as Source[]) next[k] = { ...next[k]!, rows: next[k]!.rows.map((r) => (r.uid === id ? { ...r, ...p } : r)) };
      return next;
    });
  }

  function removeRow(id: number) {
    setLoaded((m) => {
      const next = { ...m };
      for (const k of Object.keys(next) as Source[]) next[k] = { ...next[k]!, rows: next[k]!.rows.filter((r) => r.uid !== id) };
      return next;
    });
  }

  const allRows = useMemo(() => SOURCES.flatMap((s) => loaded[s]?.rows ?? []), [loaded]);
  const dups = useMemo(() => crossSourceDuplicates(allRows), [allRows]);
  const groups = useMemo(() => groupEntries(allRows.filter((r) => !dups.has(r.uid)), names), [allRows, dups, names]);
  const insights = useMemo(() => connectInsights(groups), [groups]);
  const savable = (r: Row) => Boolean(r.subjectId) && r.maxScore !== null && r.maxScore > 0 && r.score >= 0 && r.score <= r.maxScore && !isAlreadyManual(r, quarter, manual);
  const picked = allRows.filter((r) => r.pick && !dups.has(r.uid) && savable(r));
  const sourceLabel = (s: Source) => t(`source.${s}`);

  function saveManual() {
    if (picked.length === 0) return;
    const sources = [...new Set(picked.map((r) => r.source))];
    start(async () => {
      const res = await saveConnectAsManual(
        picked.map((r) => ({ subjectId: r.subjectId!, kind: r.kind, score: r.score, maxScore: r.maxScore!, date: r.date, title: r.title, quarter })),
        understood,
      ).catch(() => ({ ok: false as const, error: "network" }));
      if (res.ok) {
        setSaveMsg(t("saved", { n: res.saved ?? 0, skipped: res.skipped ?? 0 }));
        setConfirmSave(false);
        setUnderstood(false);
        for (const r of picked) patch(r.uid, { pick: false });
        for (const s of sources) void recordConnectEvent(s === "screenshot" ? "import" : s, "saved_manual");
      } else setSaveMsg(t("saveFailed"));
    });
  }

  const headerText = connected.length > 0 ? t("connectedN", { n: connected.length }) : t("state.not_connected");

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
          <Badge tone={connected.length > 0 ? "accent" : "neutral"} data-testid="connect-state">{headerText}</Badge>
        </div>

        {showSchool && (
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-semibold text-text">{t("school")}</span>
          <select value={schoolId} onChange={(e) => setSchoolId(e.target.value)} className="h-10 max-w-full rounded-control border border-border bg-surface px-3">
            {schools.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          {school && <span className="text-xs text-muted">{t("schoolStatus", { status: t(`schoolStatuses.${school.status}`) })}</span>}
          </label>
        )}

        <p className="text-xs text-muted">{t("multiHint")}</p>
        <ul className="grid gap-2 sm:grid-cols-2">
          {visibleProviders.map((p) => {
            const a = availability[p];
            const st = states[p];
            const on = connected.includes(p);
            return (
              <li key={p} className={cn("flex flex-col gap-2 rounded-field border p-3", on ? "border-accent bg-accent-soft/30" : "border-border")} data-testid={`provider-${p}`}>
                <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-text">
                  {t(`providers.${p}.name`)}
                  {on && st ? (
                    <Badge tone={st === "ready" ? "accent" : st === "offline" || st === "unavailable" ? "warning" : "neutral"}>{t(`state.${st}`)}</Badge>
                  ) : (
                    <Badge tone={a === "available" ? "accent" : a === "awaiting_permission" ? "warning" : "neutral"}>{t(`availability.${a}`)}</Badge>
                  )}
                </span>
                <span className="text-xs text-muted">{t(`providers.${p}.note`)}</span>
                {on ? (
                  <Button size="sm" variant="ghost" onClick={() => disconnect(p)} className="self-start" data-testid={`disconnect-${p}`}>
                    <Unplug className="size-4" aria-hidden />
                    {t("disconnect")}
                  </Button>
                ) : (
                  <Button size="sm" variant={a === "available" ? "secondary" : "ghost"} disabled={a !== "available"} onClick={() => connectProvider(p)} className="self-start" data-testid={`connect-${p}`}>
                    {t("connect")}
                  </Button>
                )}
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
        {expired && <Alert tone="warning">{t("expired")}</Alert>}
      </Card>

      {askConsentFor && (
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
            <Button onClick={agree} data-testid="connect-agree">{t("agree")}</Button>
            <Button variant="ghost" onClick={() => setAskConsentFor(null)}>{t("cancel")}</Button>
          </div>
        </Card>
      )}

      {connected.includes("import") && (
        <Card className="flex flex-col gap-3">
          <div
            className="flex flex-col gap-2 rounded-field border-2 border-dashed border-accent/60 bg-accent-soft/20 p-4"
            data-testid="connect-shot"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void onShot(e.dataTransfer.files[0]);
            }}
          >
            <h3 className="flex items-center gap-2 font-semibold text-text">
              <ImageUp className="size-5 text-accent-ink" aria-hidden />
              {t("shotTitle")}
            </h3>
            <p className="text-sm text-muted">{t("shotText")}</p>
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={() => shotInput.current?.click()} loading={reading} data-testid="connect-shot-pick">
                <ImageUp className="size-4" aria-hidden />
                {reading ? (ocrShare !== null ? t("shotReadingLocal", { pct: Math.round(ocrShare * 100) }) : t("shotReading")) : t("shotPick")}
              </Button>
              <input ref={shotInput} type="file" accept="image/*" className="sr-only" aria-label={t("shotPick")} data-testid="connect-shot-file" onChange={(e) => onShot(e.target.files?.[0])} />
              <Badge tone={ai.ready && ai.consent ? "accent" : "neutral"} data-testid="connect-shot-engine">{t(ai.ready && ai.consent ? "shotEngineAi" : "shotEngineLocal")}</Badge>
            </div>
            <p className="text-xs text-muted">{t(ai.ready && ai.consent ? "shotPrivacy" : "shotPrivacyLocal")}</p>
          </div>
          <div className="flex flex-col gap-2 rounded-field border border-accent/40 bg-accent-soft/20 p-3" data-testid="bookmarklet">
            <h3 className="font-semibold text-text">{t("bookmarkletTitle")}</h3>
            <p className="text-sm text-muted">{t("bookmarkletText")}</p>
            <a ref={bookmarkRef} href="#" onClick={(e) => e.preventDefault()} draggable className="self-start rounded-control border border-accent bg-surface px-3 py-2 text-sm font-semibold text-accent-ink" data-testid="bookmarklet-link">
              {t("bookmarkletName")}
            </a>
            <p className="text-xs text-muted">{t("bookmarkletNote")}</p>
          </div>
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
            <Button onClick={() => load("import", readJournal(text, refs).entries)} disabled={!text.trim()} data-testid="connect-read">{loaded.import ? t("refresh") : t("read")}</Button>
            <Button variant="secondary" onClick={() => fileInput.current?.click()}>
              <FileUp className="size-4" aria-hidden />
              {t("file")}
            </Button>
            <input ref={fileInput} type="file" accept=".html,.htm,.txt,text/html,text/plain" className="hidden" aria-label={t("file")} onChange={(e) => onFile(e.target.files?.[0])} />
          </div>
        </Card>
      )}

      {connected.includes("demo") && !loaded.demo && (
        <Card className="flex flex-wrap items-center gap-3">
          <p className="flex-1 text-sm text-muted">{t("demoIntro")}</p>
          <Button onClick={() => load("demo", demoGrades(subjects))} data-testid="connect-demo-load">{t("demoLoad")}</Button>
        </Card>
      )}

      {error && <Alert tone="warning">{error}</Alert>}

      {hasData && (
        <>
          <Card className="flex flex-wrap items-center gap-3">
            {SOURCES.filter((s) => loaded[s]).map((s) => (
              <span key={s} className="inline-flex flex-wrap items-center gap-2 text-sm text-muted">
                <Badge tone={s === "demo" ? "warning" : "accent"}>{sourceLabel(s)}</Badge>
                {t("fetchedAt", { time: loaded[s]!.fetchedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) })}
                {s === "demo" && (
                  <button type="button" onClick={() => load("demo", demoGrades(subjects))} aria-label={t("refresh")} className="rounded-control p-1 hover:text-text">
                    <RefreshCw className="size-4" aria-hidden />
                  </button>
                )}
              </span>
            ))}
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <QuarterSelect value={quarter} onChange={setQuarter} label={tg("fields.quarter")} format={(n) => tg("quarterN", { n })} />
              <Button size="sm" variant="ghost" onClick={disconnectAll} data-testid="connect-disconnect">
                <Unplug className="size-4" aria-hidden />
                {t("disconnectAll")}
              </Button>
            </div>
            <p className="w-full text-xs text-muted">{t("separate")}</p>
            {dups.size > 0 && <p className="w-full text-xs text-muted" data-testid="connect-dups">{t("crossDuplicates", { n: dups.size })}</p>}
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
                    const dup = isAlreadyManual(r, quarter, manual);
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
                        <Badge tone={r.source === "demo" ? "warning" : r.source === "screenshot" ? "accent" : "neutral"}>{t(`sourceShort.${r.source}`)}</Badge>
                        {dup && <Badge tone="neutral">{t("alreadyManual")}</Badge>}
                        <button type="button" onClick={() => removeRow(r.uid)} aria-label={t("removeRow")} className="ml-auto rounded-control p-1 text-muted hover:text-danger">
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
