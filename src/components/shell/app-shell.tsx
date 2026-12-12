"use client";
import { Bug, Ellipsis, LogOut, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Dialog } from "radix-ui";
import { createContext, useContext, useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { Logo } from "@/components/logo";
import { FeedbackDialog } from "@/features/feedback/feedback-dialog";
import { OfflineBanner } from "@/components/offline-banner";
import { authClient } from "@/lib/auth-client";
import { clearOfflineData, PENDING_SIGNOUT_KEY, SIGNED_OUT_KEY } from "@/lib/offline/store";
import { cn } from "@/lib/utils";
import { BOTTOM_BAR, FULL_PREFETCH, IDLE_PREFETCH, isActive, MORE_SHEET, NAV, SIDEBAR_GROUPS, type SectionKey } from "./nav-config";

/** Called on tap so the tapped section lights up at once, before its page arrives. */
const NavIntent = createContext<(href: string) => void>(() => undefined);

/**
 * Navigation link: on hover, focus or touch it prefetches the whole page (where
 * that is allowed) so the tap that follows renders without waiting for the server.
 */
function NavLink({ href, className, children, ...rest }: React.ComponentProps<typeof Link> & { href: string }) {
  const router = useRouter();
  const onIntent = useContext(NavIntent);
  const warm = () => {
    if (FULL_PREFETCH.has(href)) router.prefetch(href, { kind: "full" });
  };
  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    rest.onClick?.(e);
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    onIntent(href);
  };
  return (
    <Link href={href} className={className} {...rest} onMouseEnter={warm} onTouchStart={warm} onFocus={warm} onClick={onClick}>
      {children}
    </Link>
  );
}

function useSignOut() {
  return async () => {
    // Personal offline data goes first, even without a connection.
    localStorage.setItem(SIGNED_OUT_KEY, "1");
    await clearOfflineData().catch(() => undefined);
    if (!navigator.onLine) {
      // The server session ends as soon as the device is back online.
      localStorage.setItem(PENDING_SIGNOUT_KEY, "1");
      // A full navigation: client routing needs the network, the service worker serves this page offline.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/sign-in");
      return;
    }
    await authClient.signOut().catch(() => localStorage.setItem(PENDING_SIGNOUT_KEY, "1"));
    // A full navigation, so no prefetched or cached page of this student stays in memory.
    window.location.replace("/");
  };
}

function SidebarLink({ k, pathname }: { k: SectionKey; pathname: string }) {
  const t = useTranslations("nav");
  const item = NAV[k];
  const active = isActive(pathname, item.href);
  const Icon = item.icon;
  return (
    <NavLink
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group flex items-center gap-3 rounded-control px-3 py-2.5 text-[14.5px] font-semibold transition-colors",
        active ? "bg-accent-soft text-accent-ink" : "text-muted hover:bg-surface-2 hover:text-text",
      )}
    >
      <Icon className={cn("size-[18px] shrink-0", active ? "text-accent-ink" : "text-muted group-hover:text-text")} aria-hidden />
      <span className="min-w-0 flex-1 truncate">{t(k)}</span>
      {item.stage !== null && <span className="text-[11px] font-semibold text-muted/80">{t("soon")}</span>}
    </NavLink>
  );
}

export function AppShell({
  children,
  userName,
  classLabel,
  showAdmin,
}: {
  children: ReactNode;
  userName: string;
  classLabel: string | null;
  showAdmin: boolean;
}) {
  const actualPath = usePathname();
  const router = useRouter();
  // Optimistic active section: switches on tap, falls back to the real path once it changes.
  const [tapped, setTapped] = useState<{ from: string; to: string } | null>(null);
  const pathname = tapped && tapped.from === actualPath ? tapped.to : actualPath;
  const onIntent = (href: string) => setTapped({ from: actualPath, to: href });
  useEffect(() => {
    // Warm the most used sections once the browser is idle after the app opens.
    const run = () => IDLE_PREFETCH.forEach((href) => router.prefetch(href, { kind: "full" }));
    if ("requestIdleCallback" in window) {
      const id = window.requestIdleCallback(run, { timeout: 3000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = setTimeout(run, 1500);
    return () => clearTimeout(id);
  }, [router]);
  const t = useTranslations("nav");
  const signOut = useSignOut();
  const [moreOpen, setMoreOpen] = useState(false);
  const moreItems: SectionKey[] = showAdmin ? [...MORE_SHEET, "admin"] : MORE_SHEET;
  const moreActive = moreItems.some((k) => isActive(pathname, NAV[k].href));

  return (
    <NavIntent.Provider value={onIntent}>
    <div className="min-h-dvh lg:flex">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-border bg-surface px-3 py-5 lg:flex">
        <NavLink href="/home" className="mb-7 px-3">
          <Logo />
        </NavLink>
        <nav aria-label={t("label")} className="flex flex-1 flex-col gap-6 overflow-y-auto">
          {SIDEBAR_GROUPS.map((group) => (
            <div key={group.label} className="flex flex-col gap-0.5">
              <p className="px-3 pb-1.5 text-[11px] font-bold tracking-wider text-muted/80 uppercase">{t(`groups.${group.label}`)}</p>
              {group.items.map((k) => (
                <SidebarLink key={k} k={k} pathname={pathname} />
              ))}
            </div>
          ))}
        </nav>
        <div className="flex flex-col gap-0.5 border-t border-border pt-3">
          {showAdmin && <SidebarLink k="admin" pathname={pathname} />}
          <SidebarLink k="profile" pathname={pathname} />
          <FeedbackDialog
            trigger={(open) => (
              <button type="button" onClick={open} className="flex items-center gap-3 rounded-control px-3 py-2.5 text-[14.5px] font-semibold text-muted transition-colors hover:bg-surface-2 hover:text-text">
                <Bug className="size-[18px]" aria-hidden />
                {t("reportBug")}
              </button>
            )}
          />
          <button
            type="button"
            onClick={signOut}
            className="flex items-center gap-3 rounded-control px-3 py-2.5 text-[14.5px] font-semibold text-muted transition-colors hover:bg-surface-2 hover:text-text"
          >
            <LogOut className="size-[18px]" aria-hidden />
            {t("signOut")}
          </button>
          <div className="mt-3 px-3">
            <p className="truncate text-sm font-bold text-text">{userName}</p>
            {classLabel && <p className="truncate text-xs text-muted">{classLabel}</p>}
          </div>
        </div>
      </aside>

      {/* Phone top bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-border bg-bg/90 px-5 pt-[env(safe-area-inset-top)] backdrop-blur-md lg:hidden">
        <NavLink href="/home" className="py-3">
          <Logo />
        </NavLink>
        <NavLink href="/profile" className="flex size-9 items-center justify-center rounded-full bg-accent-soft text-sm font-extrabold text-accent-ink" aria-label={t("profile")}>
          {userName.trim().charAt(0).toUpperCase() || "·"}
        </NavLink>
      </header>

      <main className="min-w-0 flex-1 px-5 pt-6 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-8 lg:px-10 lg:pt-10 lg:pb-12">
        <div className="mx-auto w-full max-w-5xl">
          <OfflineBanner />
          {children}
        </div>
      </main>

      {/* Phone bottom bar */}
      <nav
        aria-label={t("label")}
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
      >
        <ul className="mx-auto grid max-w-md grid-cols-5">
          {BOTTOM_BAR.map((k) => {
            const item = NAV[k];
            const active = isActive(pathname, item.href);
            const Icon = item.icon;
            return (
              <li key={k}>
                <NavLink
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex flex-col items-center gap-1 py-2.5 text-[11px] font-semibold transition-colors",
                    active ? "text-accent-ink" : "text-muted",
                  )}
                >
                  <span className={cn("flex h-7 w-12 items-center justify-center rounded-full transition-colors", active && "bg-accent-soft")}>
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <span className="max-w-full truncate px-1">{t(`short.${k}`)}</span>
                </NavLink>
              </li>
            );
          })}
          <li>
            <Dialog.Root
              open={moreOpen}
              onOpenChange={(o) => {
                setMoreOpen(o);
                // The sheet is open: the tap on one of its sections comes next, warm them now.
                if (o) moreItems.forEach((k) => FULL_PREFETCH.has(NAV[k].href) && router.prefetch(NAV[k].href, { kind: "full" }));
              }}
            >
              <Dialog.Trigger
                className={cn(
                  "flex w-full flex-col items-center gap-1 py-2.5 text-[11px] font-semibold",
                  moreActive ? "text-accent-ink" : "text-muted",
                )}
              >
                <span className={cn("flex h-7 w-12 items-center justify-center rounded-full", moreActive && "bg-accent-soft")}>
                  <Ellipsis className="size-5" aria-hidden />
                </span>
                {t("more")}
              </Dialog.Trigger>
              <Dialog.Portal>
                <Dialog.Overlay className="fixed inset-0 z-40 animate-fade-in bg-black/30" />
                <Dialog.Content className="fixed inset-x-0 bottom-0 z-50 max-h-[85dvh] animate-sheet-up overflow-y-auto rounded-t-[24px] bg-surface px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-pop outline-none">
                  <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border-strong" aria-hidden />
                  <div className="mb-2 flex items-center justify-between px-2">
                    <Dialog.Title className="text-base font-bold text-text">{t("more")}</Dialog.Title>
                    <Dialog.Close className="rounded-lg p-1.5 text-muted hover:text-text" aria-label={t("close")}>
                      <X className="size-5" />
                    </Dialog.Close>
                  </div>
                  <Dialog.Description className="sr-only">{t("moreDescription")}</Dialog.Description>
                  <ul className="flex flex-col gap-0.5" onClick={() => setMoreOpen(false)}>
                    {moreItems.map((k) => (
                      <li key={k}>
                        <SidebarLink k={k} pathname={pathname} />
                      </li>
                    ))}
                    <li>
                      <FeedbackDialog
                        trigger={(open) => (
                          <button type="button" onClick={(e) => { e.stopPropagation(); open(); }} className="flex w-full items-center gap-3 rounded-control px-3 py-2.5 text-[14.5px] font-semibold text-muted hover:bg-surface-2 hover:text-text">
                            <Bug className="size-[18px]" aria-hidden />
                            {t("reportBug")}
                          </button>
                        )}
                      />
                    </li>
                    <li>
                      <button
                        type="button"
                        onClick={signOut}
                        className="flex w-full items-center gap-3 rounded-control px-3 py-2.5 text-[14.5px] font-semibold text-muted hover:bg-surface-2 hover:text-text"
                      >
                        <LogOut className="size-[18px]" aria-hidden />
                        {t("signOut")}
                      </button>
                    </li>
                  </ul>
                </Dialog.Content>
              </Dialog.Portal>
            </Dialog.Root>
          </li>
        </ul>
      </nav>
    </div>
    </NavIntent.Provider>
  );
}
