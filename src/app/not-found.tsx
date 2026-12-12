import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";

export default async function NotFound() {
  const t = await getTranslations("states");
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-5 px-6 text-center">
      <Logo withText={false} />
      <h1 className="text-2xl font-extrabold text-text">{t("notFoundTitle")}</h1>
      <p className="max-w-sm text-muted">{t("notFoundDescription")}</p>
      <Button asChild variant="secondary">
        <Link href="/">{t("toStart")}</Link>
      </Button>
    </div>
  );
}
