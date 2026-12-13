import { expect, test } from "@playwright/test";
import path from "node:path";
import { completeOnboarding, signUp, uniqueEmail } from "./helpers";

test.use({ locale: "ru-RU" });

/** A student builds their own schedule and enters grades quickly and from pasted text. */
test("student edits own schedule and adds grades fast", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop flow; mobile layout is covered by screenshots");
  await signUp(page, "Арман", uniqueEmail("personal"));
  await completeOnboarding(page, "Ю");

  await page.goto("/schedule?edit=1");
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

test("student loads a whole week at once from pasted text; a screenshot is read on the device without AI", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop flow");
  await signUp(page, "Дана", uniqueEmail("week"));
  await completeOnboarding(page, "Э");
  await page.goto("/schedule");
  await page.getByRole("link", { name: "Загрузить расписание одним скрином" }).click();
  const panel = page.getByTestId("week-import");
  await expect(panel).toBeVisible();
  await page.waitForLoadState("networkidle");

  // Without an AI key a screenshot is read by free on-device OCR; a blank image finds nothing, never a fake result.
  await expect(panel.getByText(/читаются бесплатно прямо на твоём устройстве/)).toBeVisible();
  await page.getByTestId("week-file").setInputFiles({ name: "week.png", mimeType: "image/png", buffer: Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000", "hex") });
  await panel.getByRole("button", { name: "Составить расписание" }).click();
  await expect(panel.getByText(/Не получилось прочитать скриншот|Уроков не нашлось|Добавь скриншот, ссылку или текст/).last()).toBeVisible({ timeout: 60_000 });
  await panel.getByRole("button", { name: "Убрать файл" }).click();

  await panel.getByRole("button", { name: "Или вставить текстом" }).click();
  await panel.getByLabel(/Текст или таблица/).fill("Понедельник\nМатематика\nФизика каб. 204\nВт: Химия, Английский язык");
  await panel.getByRole("button", { name: "Составить расписание" }).click();
  await expect(page.getByTestId("week-preview").locator("li")).toHaveCount(4);
  await panel.getByRole("button", { name: "Сохранить расписание (4 ур.)" }).click();
  await expect(page).toHaveURL(/view=week/);
  await expect(page.locator("li", { hasText: "Физика" }).first()).toBeVisible();
  await expect(page.locator("li", { hasText: "Химия" }).first()).toBeVisible();
});

test("a NIS grid timetable screenshot (days × lesson numbers, double lessons) is read cell by cell without AI", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop only");
  test.setTimeout(120_000);
  await signUp(page, "Сетка", uniqueEmail("grid"));
  await completeOnboarding(page);
  await page.goto("/schedule?edit=1&import=1");
  await page.waitForLoadState("networkidle");
  await page.getByTestId("week-file").setInputFiles(path.join(import.meta.dirname, "fixtures", "nis-grid-timetable.png"));
  await page.getByRole("button", { name: "Составить расписание" }).click();
  await expect(page.getByText("Неделя собрана. Проверь и сохрани.")).toBeVisible({ timeout: 90_000 });
  // 43 lessons in the grid; only the class hour "Hour of Dev" is not a subject.
  await expect(page.getByRole("button", { name: /Сохранить расписание \(4[0-3] ур\.\)/ })).toBeVisible();
  const rooms = await page.locator("input").evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
  expect(rooms).toContain("SportHall2");
  expect(rooms).toContain("GEK-218");
  expect(rooms).toContain("08:30");
  expect(rooms).toContain("12:25");
  const subjects = await page.locator("select").evaluateAll((els) => els.map((e) => (e as HTMLSelectElement).selectedOptions[0]?.text ?? ""));
  for (const s of ["Биология", "Физика", "Химия", "География", "Всемирная история", "История Казахстана", "Информатика", "Основы права", "Физическая культура"]) expect(subjects).toContain(s);
});
