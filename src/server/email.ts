import "server-only";
import { LOCALE_COOKIE, isLocale, type Locale } from "@/i18n/config";

// Transactional email through Resend's HTTP API (no SDK dependency).
// Only active when RESEND_API_KEY and EMAIL_FROM are set; otherwise the UI says honestly that email is not connected.
export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}

const RESET_TEXT: Record<Locale, { subject: string; body: (url: string) => string }> = {
  ru: {
    subject: "NIS Pulse: восстановление пароля",
    body: (url) =>
      `Кто-то (возможно, ты) запросил сброс пароля в NIS Pulse.\n\nЧтобы задать новый пароль, открой ссылку в течение часа:\n${url}\n\nЕсли это был не ты, просто проигнорируй письмо. Пароль не изменится.`,
  },
  kk: {
    subject: "NIS Pulse: құпиясөзді қалпына келтіру",
    body: (url) =>
      `Біреу (мүмкін, сен) NIS Pulse-та құпиясөзді қалпына келтіруді сұрады.\n\nЖаңа құпиясөз орнату үшін сілтемені бір сағат ішінде аш:\n${url}\n\nЕгер бұл сен болмасаң, хатты елеме. Құпиясөз өзгермейді.`,
  },
  en: {
    subject: "NIS Pulse: reset your password",
    body: (url) =>
      `Someone (probably you) asked to reset the password for NIS Pulse.\n\nTo set a new password, open this link within an hour:\n${url}\n\nIf it wasn't you, ignore this email. Your password won't change.`,
  },
};

export function localeFromRequest(request?: Request): Locale {
  const cookie = request?.headers.get("cookie") ?? "";
  const match = cookie.match(new RegExp(`(?:^|;\\s*)${LOCALE_COOKIE}=([^;]+)`));
  const value = match?.[1];
  return isLocale(value) ? value : "ru";
}

export async function sendResetEmail(to: string, url: string, locale: Locale): Promise<void> {
  if (!emailConfigured()) return;
  const text = RESET_TEXT[locale];
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject: text.subject, text: text.body(url) }),
    signal: AbortSignal.timeout(10_000),
  });
  // Never leak delivery details to the requester (avoids account enumeration); log status only.
  if (!res.ok) console.error("reset email failed", res.status);
}
