import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { after } from "next/server";
import { v7 as uuidv7 } from "uuid";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { emailConfigured, localeFromRequest, sendResetEmail } from "@/server/email";

const googleConfigured = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

// On Vercel, fall back to the production domain when BETTER_AUTH_URL is not set.
const baseURL =
  process.env.BETTER_AUTH_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : undefined);

export const auth = betterAuth({
  appName: "NIS Pulse",
  baseURL,
  secret: process.env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, {
    provider: "pg",
    usePlural: true,
    schema,
  }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: PASSWORD_MIN,
    maxPasswordLength: PASSWORD_MAX,
    autoSignIn: true,
    // Email delivery is not connected yet, so verification cannot be required.
    requireEmailVerification: false,
    // Password reset by email (Gmail SMTP or Resend, see server/email.ts). Without keys nothing is sent and the UI says so.
    resetPasswordTokenExpiresIn: 60 * 60,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }, request) => {
      // Sent after the response: equal response time whether or not the account exists.
      after(() => sendResetEmail(user.email, url, localeFromRequest(request)).catch(() => undefined));
    },
  },
  socialProviders: googleConfigured
    ? {
        google: {
          clientId: process.env.GOOGLE_CLIENT_ID!,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
        },
      }
    : undefined,
  session: {
    expiresIn: 60 * 60 * 24 * 30,
    updateAge: 60 * 60 * 24,
  },
  rateLimit: {
    enabled: true,
    storage: "database",
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: 60 * 10, max: 5 },
      "/request-password-reset": { window: 60 * 15, max: 3 },
      "/reset-password": { window: 60 * 10, max: 10 },
    },
  },
  advanced: {
    cookiePrefix: "nis-pulse",
    useSecureCookies: (baseURL ?? "").startsWith("https://"),
    database: { generateId: () => uuidv7() },
    defaultCookieAttributes: { httpOnly: true, sameSite: "lax" },
  },
  plugins: [nextCookies()],
});

export const authFeatures = { google: googleConfigured, email: emailConfigured() };
export type Session = typeof auth.$Infer.Session;
