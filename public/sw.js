// NIS Pulse service worker.
// - Reminder notifications (click focuses the app).
// - Offline: caches only public, non-personal files: the /offline app shell,
//   hashed static assets, icons and the manifest. Personal data never goes into
//   Cache Storage; it lives in IndexedDB per account and is cleared on sign-out.
// - Pages are always network-first; with no network the /offline shell is shown,
//   which renders the saved schedule from IndexedDB.
const VERSION = "v3";
const SHELL = `nis-pulse-shell-${VERSION}`;
const STATIC = `nis-pulse-static-${VERSION}`;
const OFFLINE_URL = "/offline";
const PUBLIC_FILES = ["/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png", "/icons/apple-touch-icon.png", "/icon.svg"];

async function cacheShell() {
  const res = await fetch(OFFLINE_URL, { cache: "no-store", credentials: "omit" });
  if (!res.ok) return;
  const html = await res.clone().text();
  const cache = await caches.open(SHELL);
  await cache.put(OFFLINE_URL, res);
  // Scripts and styles the shell needs (content-hashed, safe to keep).
  const assets = [...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
  const statics = await caches.open(STATIC);
  await Promise.all([...new Set([...assets, ...PUBLIC_FILES])].map((u) => statics.add(u).catch(() => undefined)));
}

self.addEventListener("install", (event) => {
  event.waitUntil(cacheShell().catch(() => undefined).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("nis-pulse-") && k !== SHELL && k !== STATIC).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "refresh-shell") event.waitUntil(cacheShell().catch(() => undefined));
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).catch(async () => (await caches.match(OFFLINE_URL, { cacheName: SHELL })) ?? new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } })),
    );
    return;
  }

  if (url.pathname.startsWith("/_next/static/") || PUBLIC_FILES.includes(url.pathname) || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.match(req, { cacheName: STATIC }).then(
        (hit) =>
          hit ??
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(STATIC).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
  // Everything else (API, server actions, RSC payloads) goes to the network only.
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const client of list) if ("focus" in client) return client.focus();
      return self.clients.openWindow("/diary");
    }),
  );
});
