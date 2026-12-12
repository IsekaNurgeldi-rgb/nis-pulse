import { execSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import { completeOnboarding, signUp, uniqueEmail } from "./helpers";

test.use({ locale: "ru-RU" });

/** Bookmarklet on a synthetic journal page hands the student's own tables to NIS Pulse, no copying. */
test("journal bookmarklet sends grades to NIS Connect", async ({ page, context, isMobile }) => {
  test.skip(isMobile, "desktop flow");
  await signUp(page, "Нурлан", uniqueEmail("bm"));
  await completeOnboarding(page, "К");
  await page.goto("/grades?mode=connect");
  await page.getByTestId("connect-import").click();
  await page.getByTestId("connect-agree").click();
  const code = await page.getByTestId("bookmarklet-link").getAttribute("href");
  expect(code).toMatch(/^javascript:/);

  await context.route("https://journal.test/**", (r) =>
    r.fulfill({ contentType: "text/html; charset=utf-8", body: "<h1>Ученик 080512345678</h1><table><tr><td>Математика</td><td>СОР 1</td><td>17/20</td></tr><tr><td>Физика</td><td>СОЧ</td><td>24/30</td></tr></table>" }),
  );
  const journal = await context.newPage();
  await journal.goto("https://journal.test/grades");
  const popupPromise = journal.waitForEvent("popup");
  await journal.evaluate((src) => new Function(decodeURIComponent(src.slice("javascript:".length)))(), code!);
  const popup = await popupPromise;
  await popup.getByTestId("connect-agree").click();
  const result = popup.getByTestId("connect-result");
  await expect(result.getByRole("heading", { name: "Физика" })).toBeVisible();
  await expect(result.getByRole("heading", { name: "Математика" })).toBeVisible();
  await expect(popup.getByText("080512345678")).toHaveCount(0);
});

/** "Подключить Senim" against a synthetic OAuth server: needs SENIM_* env on the app (run with E2E_SENIM=1). */
test("Senim OAuth + PKCE flow with synthetic endpoints", async ({ page, context, isMobile }) => {
  test.skip(isMobile || !process.env.E2E_SENIM, "needs the app started with synthetic SENIM_* env");
  const email = uniqueEmail("senim");
  await signUp(page, "Айгерим", email);
  await completeOnboarding(page, "Л");
  execSync(`psql "${process.env.DATABASE_OWNER_URL}" -qc "update connect_settings set senim_enabled = true"`);

  let tokenBody = "";
  let gradesAuth = "";
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, content-type" };
  await context.route("https://senim.test/oauth/authorize**", (r) => {
    const u = new URL(r.request().url());
    const back = `${u.searchParams.get("redirect_uri")}#code=c0de&state=${u.searchParams.get("state")}`;
    return r.fulfill({ status: 302, headers: { Location: back } });
  });
  await context.route("https://api.senim.test/**", async (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    if (r.request().url().endsWith("/oauth/token")) {
      tokenBody = r.request().postData() ?? "";
      return r.fulfill({ headers: cors, contentType: "application/json", body: JSON.stringify({ access_token: "tok", expires_in: 300 }) });
    }
    gradesAuth = (await r.request().allHeaders()).authorization ?? "";
    return r.fulfill({ headers: cors, contentType: "application/json", body: JSON.stringify({ version: 1, subjects: [{ name: "Химия", entries: [{ kind: "sor", score: 9, max: 10 }, { kind: "soch", score: 20, max: 25 }] }] }) });
  });

  await page.goto("/grades?mode=connect");
  await page.getByTestId("connect-senim").click();
  await page.getByTestId("connect-agree").click();
  await expect(page.getByTestId("provider-senim")).toContainText("Данные получены");
  await expect(page.getByTestId("connect-result").getByRole("heading", { name: "Химия" })).toBeVisible();
  expect(page.url()).not.toContain("c0de");
  expect(tokenBody).toContain("code_verifier=");
  expect(gradesAuth).toBe("Bearer tok");
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
  expect(stored).not.toMatch(/Химия|tok|c0de|verifier/);
  execSync(`psql "${process.env.DATABASE_OWNER_URL}" -qc "update connect_settings set senim_enabled = false"`);
});
