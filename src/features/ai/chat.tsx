"use client";
import { Brain, Loader2, SendHorizontal, Sparkles, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { Alert } from "@/components/ui/card";
import { translateDynamic } from "@/i18n/dynamic";
import { cn } from "@/lib/utils";
import { addMemory, deleteConversation, deleteMemory, sendMessage } from "./actions";

export type ChatMessage = { id: string; role: "user" | "assistant"; text: string; toolsUsed: string[] };

// Advice and actions only: no "explain a topic" / quiz modes (owner's decision).
const MODES = ["chat", "plan", "prep_sor", "prep_soch"] as const;
type Mode = (typeof MODES)[number];

export function Chat({ conversationId, initial, disabled, initialMode = "chat" }: { conversationId: string | null; initial: ChatMessage[]; disabled: boolean; initialMode?: Mode }) {
  const t = useTranslations("ai");
  const [mode, setMode] = useState<Mode>(initialMode);
  const router = useRouter();
  const [messages, setMessages] = useState(initial);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages.length, pending]);

  function send(value: string) {
    const body = value.trim();
    if (!body || pending) return;
    setError(null);
    setText("");
    setMessages((m) => [...m, { id: `local-${Date.now()}`, role: "user", text: body, toolsUsed: [] }]);
    start(async () => {
      const res = await sendMessage(conversationId, body, mode).catch(() => ({ ok: false as const, error: "unavailable" as const, conversationId: undefined }));
      if (res.ok) {
        setMessages((m) => [...m, { id: `local-a-${Date.now()}`, role: "assistant", text: res.reply.text, toolsUsed: res.reply.toolsUsed }]);
        if (!conversationId) router.replace(`/ai?c=${res.conversationId}`);
        else router.refresh();
      } else {
        setError(translateDynamic(t, `errors.${res.error}`, "errors.unavailable"));
        if (!conversationId && res.conversationId) router.replace(`/ai?c=${res.conversationId}`);
      }
    });
  }

  const suggestions = [t("suggestions.week"), t("suggestions.grades"), t("suggestions.plan")];

  return (
    <div className="flex min-h-[60dvh] flex-col rounded-card border border-border bg-surface shadow-card">
      <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6" aria-live="polite">
        {messages.length === 0 && (
          <div className="flex flex-col items-center gap-4 py-10 text-center">
            <span className="flex size-12 items-center justify-center rounded-full bg-accent-soft text-accent-ink"><Sparkles className="size-6" aria-hidden /></span>
            <p className="max-w-sm text-sm text-muted">{t("intro")}</p>
            {!disabled && (
              <div className="flex flex-wrap justify-center gap-2">
                {suggestions.map((s) => (
                  <button key={s} type="button" onClick={() => send(s)} className="rounded-full border border-border px-3 py-1.5 text-sm text-text hover:border-accent hover:bg-accent-soft">{s}</button>
                ))}
              </div>
            )}
          </div>
        )}
        {messages.map((m) => (
          <div key={m.id} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
            <div className={cn("max-w-[85%] rounded-2xl px-4 py-3 text-[15px] leading-relaxed whitespace-pre-wrap", m.role === "user" ? "bg-accent text-on-accent" : "bg-surface-2 text-text")}>
              {m.text}
              {m.toolsUsed.length > 0 && (
                <p className="mt-2 text-xs text-muted">{t("usedData", { list: m.toolsUsed.map((x) => translateDynamic(t, `tools.${x}`, "tools.other")).join(", ") })}</p>
              )}
            </div>
          </div>
        ))}
        {pending && (
          <div className="flex items-center gap-2 text-sm text-muted"><Loader2 className="size-4 animate-spin" aria-hidden />{t("thinking")}</div>
        )}
        <div ref={end} />
      </div>
      {error && <div className="px-4"><Alert>{error}</Alert></div>}
      <div className="flex gap-1.5 overflow-x-auto border-t border-border px-3 pt-3 pb-1" role="radiogroup" aria-label={t("modes.label")}>
        {MODES.map((m) => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} disabled={disabled} onClick={() => setMode(m)}
            className={cn("shrink-0 rounded-full border px-3 py-1 text-xs font-semibold transition-colors", mode === m ? "border-accent bg-accent-soft text-accent-ink" : "border-border text-muted hover:text-text")}>
            {t(`modes.${m}`)}
          </button>
        ))}
      </div>
      <form
        className="flex items-end gap-2 p-3 pt-2"
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
      >
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send(text);
            }
          }}
          rows={1}
          maxLength={4000}
          disabled={disabled}
          placeholder={disabled ? t("disabledPlaceholder") : t("placeholder")}
          aria-label={t("placeholder")}
          className="max-h-40 min-h-11 flex-1 resize-none rounded-field border border-border bg-surface px-4 py-2.5 text-[15px] outline-none focus:border-accent disabled:opacity-60"
        />
        <button type="submit" disabled={disabled || pending || !text.trim()} aria-label={t("send")} className="flex size-11 items-center justify-center rounded-full bg-accent text-on-accent disabled:opacity-40">
          <SendHorizontal className="size-5" aria-hidden />
        </button>
      </form>
    </div>
  );
}

export function DeleteConversationButton({ id, label }: { id: string; label: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" aria-label={label} disabled={pending} className="rounded-control p-1.5 text-muted hover:text-danger"
      onClick={() => start(async () => { await deleteConversation(id); router.replace("/ai"); })}>
      <Trash2 className="size-4" aria-hidden />
    </button>
  );
}

export function MemoryList({ memories }: { memories: { id: string; fact: string }[] }) {
  const t = useTranslations("ai");
  const router = useRouter();
  const [value, setValue] = useState("");
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col gap-3">
      <p className="flex items-center gap-2 font-bold text-text"><Brain className="size-4 text-accent-ink" aria-hidden />{t("memory.title")}</p>
      <p className="text-xs text-muted">{t("memory.description")}</p>
      {memories.length === 0 ? <p className="text-sm text-muted">{t("memory.empty")}</p> : (
        <ul className="flex flex-col gap-1">
          {memories.map((m) => (
            <li key={m.id} className="flex items-start gap-2 rounded-control bg-surface-2 px-3 py-2 text-sm">
              <span className="flex-1">{m.fact}</span>
              <button type="button" aria-label={t("memory.delete")} className="text-muted hover:text-danger"
                onClick={() => start(async () => { await deleteMemory(m.id); router.refresh(); })}>
                <Trash2 className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const v = value; start(async () => { const r = await addMemory(v); if (r.ok) setValue(""); router.refresh(); }); }}>
        <input value={value} onChange={(e) => setValue(e.target.value)} maxLength={300} placeholder={t("memory.add")} aria-label={t("memory.add")} className="h-10 min-w-0 flex-1 rounded-control border border-border bg-surface px-3 text-sm outline-none focus:border-accent" />
        <button type="submit" disabled={pending || value.trim().length < 3} className="rounded-control bg-accent-soft px-3 text-sm font-semibold text-accent-ink disabled:opacity-50">{t("memory.save")}</button>
      </form>
    </div>
  );
}
