import path from "node:path";
import { expect, test } from "@playwright/test";
import { completeOnboarding, signUp, uniqueEmail } from "./helpers";

test.use({ locale: "ru-RU" });

/** Free path: the screenshot is read by Tesseract inside the browser; the image never goes to the server. */
test("NIS Connect reads a journal screenshot on the device for free", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop flow");
  test.setTimeout(120_000);
  await signUp(page, "Дана", uniqueEmail("ocr"));
  await completeOnboarding(page, "Ж");

  const uploads: number[] = [];
  const cspErrors: string[] = [];
  page.on("request", (r) => r.method() === "POST" && uploads.push(r.postDataBuffer()?.length ?? 0));
  page.on("console", (m) => /Content Security Policy|Refused to/i.test(m.text()) && cspErrors.push(m.text()));

  await page.goto("/grades?mode=connect");
  await page.getByTestId("connect-import").click();
  await page.getByTestId("connect-agree").click();
  await expect(page.getByTestId("connect-shot-engine")).toHaveText("Бесплатно · на устройстве");
  await page.getByTestId("connect-shot-file").setInputFiles(path.join(import.meta.dirname, "fixtures", "journal-screenshot.png"));

  const result = page.getByTestId("connect-result");
  await expect(result).toContainText("Математика", { timeout: 90_000 });
  // 17/20 СОР + 24/30 СОЧ → 50·0.85 + 50·0.8 = 82.5 → 83 % (NIS rules); ФО (Химия) is skipped.
  await expect(result).toContainText("83% за четверть");
  for (const s of ["Физика", "Английский язык", "Казахский язык"]) await expect(result).toContainText(s);
  await expect(result).not.toContainText("Химия");
  // Nothing image-sized was posted anywhere (the screenshot is ~37 KB).
  expect(Math.max(0, ...uploads)).toBeLessThan(20_000);
  expect(cspErrors).toEqual([]);
});
