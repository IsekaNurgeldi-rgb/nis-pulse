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

