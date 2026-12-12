import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ForgotPasswordForm } from "@/features/auth/reset-forms";
import { authFeatures } from "@/lib/auth";
import { getSession } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth.forgot");
  return { title: t("title") };
}

export default async function Page() {
  if (await getSession()) redirect("/home");
  return <ForgotPasswordForm emailEnabled={authFeatures.email} />;
}
