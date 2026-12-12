import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AuthForm } from "@/features/auth/auth-form";
import { authFeatures } from "@/lib/auth";
import { getSession } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth.sign-in");
  return { title: t("title") };
}

export default async function Page() {
  if (await getSession()) redirect("/home");
  return <AuthForm mode="sign-in" google={authFeatures.google} />;
}
