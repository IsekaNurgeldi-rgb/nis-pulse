"use server";
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { z } from "zod";
import { withUser } from "@/db";
import { userSettings } from "@/db/schema";
import { LOCALE_COOKIE, LOCALES } from "@/i18n/config";
import { getSession } from "@/server/session";

const localeSchema = z.enum(LOCALES);
const themeSchema = z.enum(["light", "dark", "system"]);

export async function setLocaleCookie(locale: string) {
  const parsed = localeSchema.parse(locale);
  (await cookies()).set(LOCALE_COOKIE, parsed, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
  return parsed;
}

/** Changes the interface language; saved to the account when signed in. */
export async function setUiLocale(locale: string) {
  const parsed = await setLocaleCookie(locale);
  const session = await getSession();
  if (session) {
    await withUser(session.user.id, (tx) =>
      tx.update(userSettings).set({ uiLocale: parsed }).where(eq(userSettings.userId, session.user.id)),
    );
  }
}

export async function setThemePreference(theme: string) {
  const parsed = themeSchema.parse(theme);
  const session = await getSession();
  if (!session) return;
  await withUser(session.user.id, (tx) =>
    tx.update(userSettings).set({ theme: parsed }).where(eq(userSettings.userId, session.user.id)),
  );
}
