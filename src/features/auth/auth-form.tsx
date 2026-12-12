"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Alert, Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import { translateDynamic } from "@/i18n/dynamic";
import { authClient } from "@/lib/auth-client";
import { clearOfflineData, PENDING_SIGNOUT_KEY } from "@/lib/offline/store";

type Mode = "sign-in" | "sign-up";

const KNOWN_ERRORS = new Set([
  "USER_ALREADY_EXISTS",
  "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL",
  "INVALID_EMAIL_OR_PASSWORD",
  "INVALID_EMAIL",
  "PASSWORD_TOO_SHORT",
  "PASSWORD_TOO_LONG",
]);

export function AuthForm({ mode, google }: { mode: Mode; google: boolean }) {
  const t = useTranslations("auth");
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  function describe(err: { code?: string; status?: number } | null | undefined) {
    if (!err) return t("errors.generic");
    if (err.status === 429) return t("errors.TOO_MANY_REQUESTS");
    if (err.code && KNOWN_ERRORS.has(err.code)) {
      const code = err.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" ? "USER_ALREADY_EXISTS" : err.code;
      return translateDynamic(t, `errors.${code}`, "errors.generic");
    }
    return t("errors.generic");
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    setLoading(true);
    try {
      const result =
        mode === "sign-up"
          ? await authClient.signUp.email({ email, password, name: String(form.get("name") ?? "").trim() })
          : await authClient.signIn.email({ email, password });
      if (result.error) {
        setError(describe(result.error));
        return;
      }
      // A new sign-in replaces any earlier account's offline data and cancels a pending offline sign-out.
      localStorage.removeItem(PENDING_SIGNOUT_KEY);
      await clearOfflineData().catch(() => undefined);
      router.replace(mode === "sign-up" ? "/onboarding" : "/home");
      router.refresh();
    } catch {
      setError(t("errors.network"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="animate-fade-up">
      <h1 className="text-[28px] font-extrabold tracking-tight text-text">{t(`${mode}.title`)}</h1>
      <p className="mt-2 text-muted">{t(`${mode}.subtitle`)}</p>
      <Card className="mt-7">
        <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate={false}>
          {mode === "sign-up" && (
            <Field label={t("name")} hint={t("nameHint")}>
              {(p) => <Input {...p} name="name" autoComplete="given-name" required maxLength={60} />}
            </Field>
          )}
          <Field label={t("email")}>
            {(p) => <Input {...p} name="email" type="email" autoComplete="email" inputMode="email" required maxLength={254} />}
          </Field>
          <Field label={t("password")} hint={mode === "sign-up" ? t("passwordHint") : undefined}>
            {(p) => (
              <Input
                {...p}
                name="password"
                type="password"
                autoComplete={mode === "sign-up" ? "new-password" : "current-password"}
                required
                minLength={8}
                maxLength={128}
              />
            )}
          </Field>
          {error && <Alert>{error}</Alert>}
          <Button type="submit" size="lg" loading={loading} className="mt-1 w-full">
            {t(`${mode}.submit`)}
          </Button>
          {google && (
            <Button
              type="button"
              variant="secondary"
              size="lg"
              className="w-full"
              onClick={() => authClient.signIn.social({ provider: "google", callbackURL: "/home" })}
            >
              {t("google")}
            </Button>
          )}
        </form>
      </Card>
      <p className="mt-6 text-center text-sm text-muted">
        {t(`${mode}.switchPrompt`)}{" "}
        <Link href={mode === "sign-up" ? "/sign-in" : "/sign-up"} className="font-semibold text-accent-ink hover:underline">
          {t(`${mode}.switchLink`)}
        </Link>
      </p>
      {mode === "sign-in" && (
        <p className="mt-3 text-center text-sm">
          <Link href="/forgot-password" className="font-semibold text-accent-ink hover:underline">
            {t("forgot.link")}
          </Link>
        </p>
      )}
    </div>
  );
}
