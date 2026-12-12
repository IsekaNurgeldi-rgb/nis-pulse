"use client";
import { RotateCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, EmptyState } from "@/components/ui/card";

export default function AppError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations("states");
  return (
    <Card>
      <EmptyState
        title={t("errorTitle")}
        description={t("errorDescription")}
        action={
          <Button variant="secondary" onClick={reset}>
            <RotateCw className="size-4" aria-hidden />
            {t("retry")}
          </Button>
        }
      />
    </Card>
  );
}
