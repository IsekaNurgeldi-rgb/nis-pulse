"use client";
import { Monitor, Moon, Sun } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { setLocaleCookie, setThemePreference, setUiLocale } from "@/features/preferences/actions";
import { LOCALE_LABELS, LOCALES, type Locale } from "@/i18n/config";
import { cn } from "@/lib/utils";

export function LocaleSwitcher({ className, compact }: { className?: string; compact?: boolean }) {
  const locale = useLocale();
  const router = useRouter();
  const t = useTranslations("preferences");
  const [pending, start] = useTransition();
  return (
    <div role="radiogroup" aria-label={t("language")} className={cn("inline-flex rounded-control border border-border bg-surface p-1", className)}>
      {LOCALES.map((l) => (
        <button
          key={l}
          type="button"
          role="radio"
          aria-checked={l === locale}
          disabled={pending}
          onClick={() =>
            start(async () => {
              await setUiLocale(l);
              router.refresh();
            })
          }
          className={cn(
            "rounded-[10px] px-2.5 py-1.5 text-sm font-semibold transition-colors",
            l === locale ? "bg-accent-soft text-accent-ink" : "text-muted hover:text-text",
          )}
        >
          {compact ? l.toUpperCase() : LOCALE_LABELS[l]}
        </button>
      ))}
    </div>
  );
}

const THEMES = [
  { value: "light", icon: Sun },
  { value: "dark", icon: Moon },
  { value: "system", icon: Monitor },
] as const;

export function ThemeSwitcher({ className, showLabels }: { className?: string; showLabels?: boolean }) {
  const { theme, setTheme } = useTheme();
  const t = useTranslations("preferences");
  const [mounted, setMounted] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- next-themes only knows the theme after hydration
  useEffect(() => setMounted(true), []);
  return (
    <div role="radiogroup" aria-label={t("theme")} className={cn("inline-flex rounded-control border border-border bg-surface p-1", className)}>
      {THEMES.map(({ value, icon: Icon }) => {
        const active = mounted && theme === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={t(`themes.${value}`)}
            title={t(`themes.${value}`)}
            onClick={() => {
              setTheme(value);
              void setThemePreference(value);
            }}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-[10px] px-2.5 py-1.5 text-sm font-semibold transition-colors",
              active ? "bg-accent-soft text-accent-ink" : "text-muted hover:text-text",
            )}
          >
            <Icon className="size-4" aria-hidden />
            {showLabels && <span>{t(`themes.${value}`)}</span>}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Applies the preferences saved in the account on this device: a student who
 * signs in on a new phone gets their language and theme without asking.
 */
export function PreferencesSync({ uiLocale, theme }: { uiLocale: Locale; theme: "light" | "dark" | "system" }) {
  const locale = useLocale();
  const router = useRouter();
  const { setTheme } = useTheme();
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    setTheme(theme);
    if (uiLocale !== locale) {
      void setLocaleCookie(uiLocale).then(() => router.refresh());
    }
  }, [uiLocale, theme, locale, router, setTheme]);
  return null;
}
