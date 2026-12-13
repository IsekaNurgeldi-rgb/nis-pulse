"use client";
import { useEffect } from "react";
import { authClient } from "@/lib/auth-client";
import { clearOfflineData, getSnapshot, PENDING_SIGNOUT_KEY, saveSnapshot, SIGNED_OUT_KEY, touchSnapshot } from "@/lib/offline/store";
import type { OfflineSnapshot } from "@/lib/offline/types";

const EVERY_MS = 15 * 60_000;

/**
 * Keeps the offline copy fresh: on open, when the connection returns, when the
 * tab becomes visible again (if stale) and every 15 minutes. The server is the
 * source of truth; the copy is replaced as a whole, so nothing is duplicated.
 */
export function OfflineSync({ userId }: { userId: string }) {
  useEffect(() => {
    let stopped = false;
    let last = 0;
    let running = false;

    const sync = async () => {
      if (running || !navigator.onLine) return;
      running = true;
      try {
        // A sign-out made while offline finishes as soon as we are back online.
        if (localStorage.getItem(PENDING_SIGNOUT_KEY)) {
          localStorage.removeItem(PENDING_SIGNOUT_KEY);
          await clearOfflineData();
          await authClient.signOut().catch(() => undefined);
          window.location.replace("/sign-in");
          return;
        }
        const cur = await getSnapshot(userId).catch(() => null);
        const res = await fetch("/api/offline/snapshot", { headers: cur ? { "If-None-Match": cur.etag } : {}, cache: "no-store", credentials: "same-origin" });
        const now = new Date().toISOString();
        // Signed out while the request was in flight: keep the device clean.
        if (localStorage.getItem(SIGNED_OUT_KEY)) return;
        if (res.status === 304) await touchSnapshot(userId, now);
        else if (res.ok) {
          const data = (await res.json()) as OfflineSnapshot;
          if (!stopped) await saveSnapshot({ userId, syncedAt: now, etag: res.headers.get("ETag") ?? data.version, data });
        }
        last = Date.now();
        // Refresh the cached offline page after deploys.
        navigator.serviceWorker?.controller?.postMessage({ type: "refresh-shell" });
      } catch {
        /* offline or server error: keep the saved copy */
      } finally {
        running = false;
      }
    };

    // This layout only renders with a valid session, so any earlier sign-out is over.
    localStorage.removeItem(SIGNED_OUT_KEY);
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").then((r) => r.update().catch(() => undefined)).catch(() => undefined);
    void sync();
    const onOnline = () => void sync();
    const onVisible = () => document.visibilityState === "visible" && Date.now() - last > EVERY_MS / 3 && void sync();
    const id = window.setInterval(() => void sync(), EVERY_MS);
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      window.clearInterval(id);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [userId]);
  return null;
}
