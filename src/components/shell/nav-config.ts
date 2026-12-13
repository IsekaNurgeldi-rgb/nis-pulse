import {
  CalendarDays,
  ChartLine,
  ChartNoAxesColumn,
  GraduationCap,
  House,
  ListChecks,
  NotebookPen,
  ShieldCheck,
  Sparkles,
  Sprout,
  UserRound,
  type LucideIcon,
} from "lucide-react";

export type SectionKey =
  | "home"
  | "schedule"
  | "grades"
  | "ai"
  | "diary"
  | "prepare"
  | "focus"
  | "tasks"
  | "weekly"
  | "profile"
  | "admin";

export type NavItem = {
  key: SectionKey;
  href: string;
  icon: LucideIcon;
  /** Development stage that delivers the section; null when it already works. */
  stage: number | null;
};

export const NAV: Record<SectionKey, NavItem> = {
  home: { key: "home", href: "/home", icon: House, stage: null },
  schedule: { key: "schedule", href: "/schedule", icon: CalendarDays, stage: null },
  grades: { key: "grades", href: "/grades", icon: ChartLine, stage: null },
  ai: { key: "ai", href: "/ai", icon: Sparkles, stage: null },
  diary: { key: "diary", href: "/diary", icon: NotebookPen, stage: null },
  prepare: { key: "prepare", href: "/prepare", icon: GraduationCap, stage: null },
  focus: { key: "focus", href: "/focus", icon: Sprout, stage: null },
  tasks: { key: "tasks", href: "/tasks", icon: ListChecks, stage: null },
  weekly: { key: "weekly", href: "/weekly", icon: ChartNoAxesColumn, stage: null },
  profile: { key: "profile", href: "/profile", icon: UserRound, stage: null },
  admin: { key: "admin", href: "/admin", icon: ShieldCheck, stage: null },
};

/** Desktop sidebar groups. */
export const SIDEBAR_GROUPS: { label: "study" | "tools" ; items: SectionKey[] }[] = [
  { label: "study", items: ["home", "schedule", "grades", "tasks", "prepare"] },
  { label: "tools", items: ["ai", "diary", "focus", "weekly"] },
];

/** Phone bottom bar: four main sections plus "More". */
export const BOTTOM_BAR = ["home", "schedule", "grades", "ai"] as const satisfies readonly SectionKey[];
export const MORE_SHEET: SectionKey[] = ["tasks", "prepare", "diary", "focus", "weekly", "profile"];

export function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Sections whose full page data may be prefetched ahead of a tap. /grades is left
 * out on purpose: it can show NIS Connect data, which we never keep in any cache.
 */
export const FULL_PREFETCH = new Set(["/home", "/schedule", "/tasks", "/ai", "/diary", "/prepare", "/focus", "/weekly", "/profile"]);
/** Prefetched once the browser is idle after the app opens: the most used sections. */
export const IDLE_PREFETCH = ["/home", "/schedule", "/tasks", "/ai"];
