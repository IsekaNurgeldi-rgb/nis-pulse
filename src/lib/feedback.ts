/** Bug-report helpers shared by the browser and the server. */
import { z } from "zod";

export const FEEDBACK_CATEGORIES = ["schedule", "grades", "ai", "focus", "design", "auth", "feature", "other"] as const;
export const FEEDBACK_STATUSES = ["new", "reviewing", "in_progress", "fixed", "closed"] as const;
export const FEEDBACK_PRIORITIES = ["low", "normal", "high", "critical"] as const;
export const MAX_SCREENSHOT_BYTES = 700 * 1024;
export const HOURLY_LIMIT = 5;
export const DAILY_LIMIT = 20;

/** Page path without ids or query: "/prepare/0193…?x=1" → "/prepare/:id". Never sends personal values. */
export function safeSection(path: string): string {
  const p = path.split(/[?#]/)[0] ?? "/";
  return (p.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ":id").replace(/[^a-z0-9/:_-]/gi, "").slice(0, 80) || "/");
}

/** Short browser and OS names from the user agent; nothing that identifies the device. */
export function describeAgent(ua: string): { browser: string; os: string } {
  const m = (re: RegExp) => ua.match(re)?.[1]?.split(".")[0];
  const browser = /Edg\//.test(ua) ? `Edge ${m(/Edg\/([\d.]+)/) ?? ""}` : /OPR\//.test(ua) ? `Opera ${m(/OPR\/([\d.]+)/) ?? ""}` : /Firefox\//.test(ua) ? `Firefox ${m(/Firefox\/([\d.]+)/) ?? ""}` : /YaBrowser\//.test(ua) ? `Yandex ${m(/YaBrowser\/([\d.]+)/) ?? ""}` : /Chrome\//.test(ua) ? `Chrome ${m(/Chrome\/([\d.]+)/) ?? ""}` : /Safari\//.test(ua) ? `Safari ${m(/Version\/([\d.]+)/) ?? ""}` : "Other";
  const os = /iPhone|iPad|iPod/.test(ua) ? `iOS ${(ua.match(/OS (\d+)/) ?? [])[1] ?? ""}` : /Android/.test(ua) ? `Android ${(ua.match(/Android (\d+)/) ?? [])[1] ?? ""}` : /Windows/.test(ua) ? "Windows" : /Mac OS X|Macintosh/.test(ua) ? "macOS" : /CrOS/.test(ua) ? "ChromeOS" : /Linux/.test(ua) ? "Linux" : "Other";
  return { browser: browser.trim().slice(0, 40), os: os.trim().slice(0, 40) };
}

export const techSchema = z.object({
  section: z.string().max(80).transform(safeSection),
  appVersion: z.string().max(40),
  browser: z.string().max(40),
  os: z.string().max(40),
  screen: z.string().regex(/^\d{2,5}×\d{2,5}$/),
  at: z.iso.datetime(),
});

export const feedbackSchema = z.object({
  category: z.enum(FEEDBACK_CATEGORIES),
  description: z.string().trim().min(10).max(4000),
  expected: z.string().trim().max(2000).optional().default(""),
  tech: techSchema.nullable(),
  screenshot: z.object({ mime: z.enum(["image/jpeg", "image/png", "image/webp"]), data: z.string().max(Math.ceil((MAX_SCREENSHOT_BYTES * 4) / 3) + 8) }).nullable(),
  /** Honeypot: hidden from people, filled by bots. */
  website: z.string().max(200).optional().default(""),
});

/** Checks file signatures so a renamed file cannot pass as an image. */
export function sniffImage(buf: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a) return "image/png";
  if (buf.length > 12 && String.fromCharCode(...buf.slice(0, 4)) === "RIFF" && String.fromCharCode(...buf.slice(8, 12)) === "WEBP") return "image/webp";
  return null;
}

/** NP-XXXXXX from random bytes (no 0/O/1/I to avoid confusion). */
export function makePublicId(random: Uint8Array): string {
  const abc = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  return `NP-${[...random.slice(0, 6)].map((b) => abc[b % abc.length]).join("")}`;
}
