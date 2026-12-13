"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Alert, Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import { authClient } from "@/lib/auth-client";

function BackToSignIn() {
  const t = useTranslations("auth");
  return (
    <p className="mt-6 text-center text-sm text-muted">
      <Link href="/sign-in" className="font-semibold text-accent-ink hover:underline">
        {t("forgot.back")}
      </Link>
    </p>
  );
}

export function ForgotPasswordForm({ emailEnabled }: { emailEnabled: boolean }) {
  const t = useTranslations("auth");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const email = String(new FormData(e.currentTarget).get("email") ?? "").trim();
    setLoading(true);
    try {
      const result = await authClient.requestPasswordReset({ email, redirectTo: "/reset-password" });
      if (result.error) {
        setError(result.error.status === 429 ? t("errors.TOO_MANY_REQUESTS") : t("errors.generic"));
        return;
      }
      setSent(true);
    } catch {
      setError(t("errors.network"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="animate-fade-up">
      <h1 className="text-[28px] font-extrabold tracking-tight text-text">{t("forgot.title")}</h1>
      <p className="mt-2 text-muted">{t("forgot.subtitle")}</p>
      <Card className="mt-7">
        {!emailEnabled ? (
          <Alert tone="warning">{t("forgot.unavailable")}</Alert>
        ) : sent ? (
          <p role="status" className="text-sm text-text">
            {t("forgot.sent")}
          </p>
        ) : (
          <form onSubmit={onSubmit} className="flex flex-col gap-5">
            <Field label={t("email")}>
              {(p) => <Input {...p} name="email" type="email" autoComplete="email" inputMode="email" required maxLength={254} />}
            </Field>
            {error && <Alert>{error}</Alert>}
            <Button type="submit" size="lg" loading={loading} className="w-full">
              {t("forgot.submit")}
            </Button>
          </form>
        )}
      </Card>
      <BackToSignIn />
    </div>
  );
}

export function ResetPasswordForm({ token }: { token: string | null }) {
  const t = useTranslations("auth");
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token) return;
    setError(null);
    const form = new FormData(e.currentTarget);
    const password = String(form.get("password") ?? "");
    if (password !== String(form.get("confirm") ?? "")) {
      setError(t("reset.mismatch"));
      return;
    }
    setLoading(true);
    try {
      const result = await authClient.resetPassword({ newPassword: password, token });
      if (result.error) {
        const code = result.error.code;
        setError(
          result.error.status === 429
            ? t("errors.TOO_MANY_REQUESTS")
            : code === "PASSWORD_TOO_SHORT"
              ? t("errors.PASSWORD_TOO_SHORT")
              : code === "PASSWORD_TOO_LONG"
                ? t("errors.PASSWORD_TOO_LONG")
                : t("reset.invalid"),
        );
        return;
      }
      setDone(true);
      setTimeout(() => router.push("/sign-in"), 1500);
    } catch {
      setError(t("errors.network"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="animate-fade-up">
      <h1 className="text-[28px] font-extrabold tracking-tight text-text">{t("reset.title")}</h1>
      <p className="mt-2 text-muted">{t("reset.subtitle")}</p>
      <Card className="mt-7">
        {!token ? (
          <div className="flex flex-col gap-4">
            <Alert>{t("reset.invalid")}</Alert>
            <Link href="/forgot-password" className="text-sm font-semibold text-accent-ink hover:underline">
              {t("reset.again")}
            </Link>
          </div>
        ) : done ? (
          <p role="status" className="text-sm text-text">
            {t("reset.done")}
          </p>
        ) : (
          <form onSubmit={onSubmit} className="flex flex-col gap-5">
            <Field label={t("reset.newPassword")} hint={t("passwordHint")}>
              {(p) => <Input {...p} name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={128} />}
            </Field>
            <Field label={t("reset.confirm")}>
              {(p) => <Input {...p} name="confirm" type="password" autoComplete="new-password" required minLength={8} maxLength={128} />}
            </Field>
            {error && <Alert>{error}</Alert>}
            <Button type="submit" size="lg" loading={loading} className="w-full">
              {t("reset.submit")}
            </Button>
          </form>
        )}
      </Card>
      <BackToSignIn />
    </div>
  );
}
