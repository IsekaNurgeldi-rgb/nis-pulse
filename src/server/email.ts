import "server-only";
import { LOCALE_COOKIE, isLocale, type Locale } from "@/i18n/config";

import nodemailer from "nodemailer";

// Transactional email. Free options, first configured wins:
// 1) SMTP (e.g. Gmail: SMTP_USER=you@gmail.com, SMTP_PASS=16-char app password; host defaults to smtp.gmail.com)
// 2) Resend HTTP API (RESEND_API_KEY + EMAIL_FROM, needs a verified domain to mail other people)
// Without either the UI says honestly that email is not connected.
const smtpConfigured = () => Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
const resendConfigured = () => Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);

export function emailConfigured(): boolean {
  return smtpConfigured() || resendConfigured();
}

async function sendViaSmtp(to: string, subject: string, text: string): Promise<void> {
  const port = Number(process.env.SMTP_PORT ?? 465);
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST ?? "smtp.gmail.com",
    port,
    secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS?.replace(/\s+/g, "") },
    connectionTimeout: 10_000,
  });
  const from = process.env.EMAIL_FROM ?? `NIS Pulse <${process.env.SMTP_USER}>`;
  await transport.sendMail({ from, to, subject, text });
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
  if (smtpConfigured()) {
    try {
      await sendViaSmtp(to, text.subject, text.body(url));
    } catch (err) {
      console.error("reset email (smtp) failed", (err as Error).message);
    }
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject: text.subject, text: text.body(url) }),
    signal: AbortSignal.timeout(10_000),
  });
  // Never leak delivery details to the requester (avoids account enumeration); log status only.
  if (!res.ok) console.error("reset email failed", res.status);
}
