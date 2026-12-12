import { expect, test } from "@playwright/test";
import { completeOnboarding, signUp, uniqueEmail } from "./helpers";

test.use({ locale: "ru-RU" });

/** A student builds their own schedule and enters grades quickly and from pasted text. */
test("student edits own schedule and adds grades fast", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop flow; mobile layout is covered by screenshots");
  await signUp(page, "Арман", uniqueEmail("personal"));
  await completeOnboarding(page, "Ю");

  await page.goto("/schedule");
  await page.getByRole("link", { name: "Создать своё расписание" }).click();
  await expect(page.getByRole("heading", { name: "Моё расписание" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  const monday = page.getByTestId("day-1");
  await monday.getByRole("button", { name: "Добавить урок" }).click();
  await monday.getByLabel("Предмет").selectOption({ label: "Математика" });
  await monday.getByLabel("Кабинет").fill("204");
  await monday.getByRole("button", { name: "Сохранить" }).click();
  await expect(monday.getByText("Математика")).toBeVisible();
  await expect(monday.getByText("моё")).toBeVisible();

  await page.getByRole("button", { name: "Добавить СОР/СОЧ" }).click();
  await page.getByLabel("Предмет").selectOption({ label: "Физика" });
  await page.getByLabel("Тип").selectOption("soch");
  await page.getByRole("button", { name: "Сохранить" }).click();
  await expect(page.getByText("Физика").first()).toBeVisible();

  await page.goto("/grades");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Математика", exact: true }).click();
  const score = page.getByLabel("Баллы, например 17/20");
  await score.fill("17/20");
  await expect(page.getByText("85% от максимума")).toBeVisible();
  await score.press("Enter");
  await expect(page.getByText("Сохранено: Математика · СОР 17/20")).toBeVisible();
  // The maximum is remembered: the next score needs only the points.
  await score.fill("9");
  await score.press("Enter");
  await expect(page.getByText("Сохранено: Математика · СОР 9/20")).toBeVisible();

  await page.getByRole("button", { name: "Распознать со скрина или ссылки" }).click();
  await page.getByLabel("Или вставь текст").fill("Физика СОЧ 25 из 30\nАлгебра\nБЖБ 1 — 8/10");
  await page.getByRole("button", { name: "Распознать" }).click();
  const preview = page.getByTestId("import-preview");
  await expect(preview.locator("li")).toHaveCount(2);
  await page.getByRole("button", { name: "Сохранить: 2" }).click();
  await expect(page.getByText("Сохранено оценок: 2.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Физика" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Алгебра" })).toBeVisible();
});
