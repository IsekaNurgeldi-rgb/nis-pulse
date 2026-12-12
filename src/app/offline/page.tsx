import type { Metadata } from "next";
import en from "../../../messages/en.json";
import kk from "../../../messages/kk.json";
import ru from "../../../messages/ru.json";
import { OfflineApp } from "@/features/offline/offline-app";

export const metadata: Metadata = { title: "NIS Pulse · Offline", robots: { index: false } };

const pick = (m: typeof ru) => ({ offline: m.offline, countdown: m.countdown, upcoming: m.upcoming, academic: m.academic, mentor: { formats: m.mentor.formats, kinds: m.mentor.kinds } });

/**
 * App shell cached by the service worker and shown when there is no network.
 * Contains no personal data itself: it renders the copy saved in IndexedDB.
 */
export default function OfflinePage() {
  return <OfflineApp messages={{ ru: pick(ru), kk: pick(kk as typeof ru), en: pick(en as typeof ru) }} />;
}
