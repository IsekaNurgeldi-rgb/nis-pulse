"use client";
import { Download, MonitorSmartphone } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

/** Install NIS Pulse as an app: a real install prompt where the browser offers one, clear steps elsewhere. */
export function InstallApp() {
  const t = useTranslations("install");
  const [evt, setEvt] = useState<InstallEvent | null>(null);
  const [platform, setPlatform] = useState<"installed" | "ios" | "mac-safari" | "prompt" | "other" | null>(null);
  useEffect(() => {
    const ua = navigator.userAgent;
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone;
    const ios = /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
    const macSafari = !ios && ua.includes("Macintosh") && ua.includes("Safari") && !/Chrome|Chromium|Edg/.test(ua);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPlatform(standalone ? "installed" : ios ? "ios" : macSafari ? "mac-safari" : "other");
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvt(e as InstallEvent);
      setPlatform("prompt");
    };
    const onInstalled = () => setPlatform("installed");
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  if (!platform) return null;
  return (
    <div className="flex flex-col gap-3">
      <p className="flex items-center gap-2 text-sm text-muted"><MonitorSmartphone className="size-4 shrink-0" aria-hidden />{t("why")}</p>
      {platform === "installed" && <p className="text-sm font-semibold text-accent-ink">{t("installed")}</p>}
      {platform === "prompt" && evt && (
        <Button className="self-start" onClick={async () => { await evt.prompt(); const r = await evt.userChoice; if (r.outcome === "accepted") setPlatform("installed"); setEvt(null); }}>
          <Download className="size-4" aria-hidden />{t("button")}
        </Button>
      )}
      {platform === "ios" && <p className="text-sm text-text">{t("ios")}</p>}
      {platform === "mac-safari" && <p className="text-sm text-text">{t("macSafari")}</p>}
      {platform === "other" && <p className="text-sm text-text">{t("other")}</p>}
    </div>
  );
}
