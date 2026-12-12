"use client";
import { WifiOff } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState, useSyncExternalStore } from "react";
import { LAST_SYNC_KEY, SYNC_EVENT } from "@/lib/offline/store";

function subscribe(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

/** Small indicator: offline mode, saved data shown, and when it was last synced. */
export function OfflineBanner() {
  const t = useTranslations("offline");
  const format = useFormatter();
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
  const [lastSync, setLastSync] = useState<string | null>(null);
  useEffect(() => {
    const read = () => setLastSync(localStorage.getItem(LAST_SYNC_KEY));
    read();
    window.addEventListener(SYNC_EVENT, read);
    return () => window.removeEventListener(SYNC_EVENT, read);
  }, []);
  if (online) return null;
  return (
    <div role="status" className="mb-5 flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-field bg-warning-soft px-4 py-3 text-sm font-medium text-warning">
      <WifiOff className="size-4 shrink-0" aria-hidden />
      <span>{t("banner")}</span>
      {lastSync && <span className="font-normal">{t("lastSync", { date: format.dateTime(new Date(lastSync), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) })}</span>}
      <span className="w-full font-normal">{t("noChanges")}</span>
    </div>
  );
}
