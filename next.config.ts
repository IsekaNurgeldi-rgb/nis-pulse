import { readFileSync } from "node:fs";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  {
    key: "Permissions-Policy",
    // Microphone is not requested anywhere; screenshots are picked with a plain file input.
    value: "camera=(), microphone=(), geolocation=(), interest-cohort=()",
  },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const pkgVersion = (JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string }).version;

const nextConfig: NextConfig = {
  // Shown in bug reports: package version + deployed commit.
  env: { NEXT_PUBLIC_APP_VERSION: `${pkgVersion}${process.env.VERCEL_GIT_COMMIT_SHA ? `+${process.env.VERCEL_GIT_COMMIT_SHA.slice(0, 7)}` : ""}` },
  // Cache Components are intentionally off: almost every screen is private,
  // per-student data. We prefer request-time rendering to any risk of a
  // shared cache entry holding one student's data.
  cacheComponents: false,
  poweredByHeader: false,
  serverExternalPackages: ["pg"],
  // Grade screenshots and PDFs (images are downscaled in the browser first).
  // Vercel caps request bodies at 4.5 MB anyway.
  experimental: {
    serverActions: { bodySizeLimit: "4.5mb" },
    // Client router cache only (this browser tab's memory, never shared or stored):
    // revisiting a section within 30 s is instant; prefetched pages stay fresh for 60 s.
    // Every server action that changes data calls revalidatePath, which clears it.
    staleTimes: { dynamic: 30, static: 60 },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // NIS Connect (Mode B) must never be cached by a browser, CDN or proxy.
      // OCR engine and language data: large, versioned with the package, safe to cache for a week.
      { source: "/ocr/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=604800" }] },
      { source: "/grades", headers: [{ key: "Cache-Control", value: "private, no-store, max-age=0" }] },
      { source: "/admin/connect", headers: [{ key: "Cache-Control", value: "private, no-store, max-age=0" }] },
    ];
  },
};

export default withNextIntl(nextConfig);
