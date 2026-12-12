import { expect, test } from "@playwright/test";
import { completeOnboarding, signUp, uniqueEmail } from "./helpers";

test.use({ locale: "ru-RU" });

/** Mode B with synthetic data: temporary, separate from manual grades, nothing persisted in the browser. */
test("NIS Connect imports own grades temporarily and keeps manual grades intact", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop flow");
  await signUp(page, "Алия", uniqueEmail("connect"));
  await completeOnboarding(page, "Ж");

  // Mode A keeps working: one manual grade.
  await page.goto("/grades");
  await page.waitForLoadState("networkidle");
  await page.getByRole("combobox", { name: "Другой предмет…" }).selectOption({ label: "Математика" });
  const score = page.getByLabel("Баллы, например 17/20");
  await score.fill("17/20");
  await score.press("Enter");
  await expect(page.getByText("Сохранено: Математика · СОР 17/20")).toBeVisible();

  // Mode B.
  await page.getByTestId("grades-mode").getByRole("link", { name: "NIS Connect" }).click();
  await expect(page.getByTestId("nis-connect")).toBeVisible();
  await expect(page.getByTestId("connect-official_nis")).toBeDisabled();
  await expect(page.getByTestId("connect-senim")).toBeDisabled();
  await expect(page.getByTestId("connect-state")).toHaveText("Не подключено");

  await page.getByTestId("connect-import").click();
  await page.getByTestId("connect-agree").click();
  await page.getByLabel("Скопированный журнал").fill("Математика СОР 1 — 17/20\nФизика СОР 2 — 6/10\nФизика СОЧ 12/30");
  await page.getByTestId("connect-read").click();
  await expect(page.getByTestId("provider-import")).toContainText("Данные получены");
  // A second source at the same time.
  await page.getByTestId("connect-demo").click();
  await page.getByTestId("connect-demo-load").click();
  await expect(page.getByTestId("connect-state")).toHaveText("Подключено источников: 2");
  await expect(page.getByText("Демонстрационные данные")).toBeVisible();
  await page.getByTestId("disconnect-demo").click();
  await expect(page.getByText("Демонстрационные данные")).toHaveCount(0);
  const result = page.getByTestId("connect-result");
  await expect(result.getByRole("heading", { name: "Физика" })).toBeVisible();
  await expect(page.getByText("Импортировано пользователем · временно")).toBeVisible();
  // The maths grade is already a manual one: it can't be moved twice.
  await expect(result.getByText("уже есть в «Мои оценки»")).toBeVisible();

  // Nothing from Mode B reaches persistent browser storage.
  const stored = await page.evaluate(async () => {
    const ls = JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage });
    const dbs = (await indexedDB.databases?.()) ?? [];
    const keys = await caches.keys().then((k) => Promise.all(k.map(async (n) => (await (await caches.open(n)).keys()).map((r) => r.url)))).catch(() => []);
    return ls + JSON.stringify(dbs) + JSON.stringify(keys);
  });
  expect(stored).not.toMatch(/12\/30|6\/10|Физика/);

  // Explicit, confirmed move of one physics grade to manual.
  await result.getByLabel("Выбрать для переноса").nth(1).check();
  await page.getByTestId("connect-save-open").click();
  await expect(page.getByTestId("connect-save")).toBeDisabled();
  await page.getByLabel("Понимаю, сохранить как мои оценки").check();
  await page.getByTestId("connect-save").click();
  await expect(page.getByText(/Сохранено: 1, пропущено как дубли: 0/)).toBeVisible();

  // Disconnect clears the temporary data.
  await page.getByTestId("connect-disconnect").click();
  await expect(page.getByTestId("connect-result")).toHaveCount(0);

  // Mode A: the manual grade is untouched, plus only the one the student chose to move.
  await page.getByTestId("grades-mode").getByRole("link", { name: "Мои оценки" }).click();
  await expect(page.getByRole("heading", { name: "Математика" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Физика" })).toBeVisible();
});
