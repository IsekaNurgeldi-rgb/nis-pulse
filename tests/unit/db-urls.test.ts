import { describe, expect, it } from "vitest";
import { ownerDatabaseUrl, runtimeDatabaseUrl } from "@/db/urls";

const pooled = "postgresql://neondb_owner:ownerpw@ep-x-pooler.eu-central-1.aws.neon.tech/neondb?sslmode=require";
const direct = "postgresql://neondb_owner:ownerpw@ep-x.eu-central-1.aws.neon.tech/neondb?sslmode=require";

describe("database urls", () => {
  it("keeps local setup unchanged without NIS_APP_PASSWORD", () => {
    const env = { DATABASE_URL: "postgres://nis_app:nis_app@localhost/nis_pulse" };
    expect(runtimeDatabaseUrl(env)).toBe(env.DATABASE_URL);
    expect(ownerDatabaseUrl(env)).toBeUndefined();
  });
  it("derives nis_app runtime url and owner url from Neon integration vars", () => {
    const env = { DATABASE_URL: pooled, DATABASE_URL_UNPOOLED: direct, NIS_APP_PASSWORD: "p@ss/word" };
    const rt = new URL(runtimeDatabaseUrl(env)!);
    expect(rt.username).toBe("nis_app");
    expect(decodeURIComponent(rt.password)).toBe("p@ss/word");
    expect(rt.host).toBe("ep-x-pooler.eu-central-1.aws.neon.tech");
    expect(rt.search).toBe("?sslmode=require");
    expect(ownerDatabaseUrl(env)).toBe(direct);
  });
  it("prefers explicit DATABASE_OWNER_URL", () => {
    expect(ownerDatabaseUrl({ DATABASE_OWNER_URL: "postgres://o@h/d" })).toBe("postgres://o@h/d");
  });
});
