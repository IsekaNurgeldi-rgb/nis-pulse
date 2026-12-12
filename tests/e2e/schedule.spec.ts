import { expect, test } from "@playwright/test";
import { Pool } from "pg";
import { completeOnboarding, signUp, uniqueEmail } from "./helpers";

test.use({ locale: "ru-RU" });

/** A school admin uploads the CSV template; a student of that class then sees it. */
test("school admin imports a schedule and the class sees it", async ({ page, isMobile }) => {
  test.skip(isMobile || !process.env.DATABASE_OWNER_URL, "desktop only, needs database access");
  const letter = "Ж"; // a letter no other test uses
  const email = uniqueEmail("admin");
  await signUp(page, "Админ", email);
  await completeOnboarding(page, letter);

  const pool = new Pool({ connectionString: process.env.DATABASE_OWNER_URL, max: 1 });
  try {
    await pool.query(
      `insert into role_assignments (id, user_id, role, school_id)
       select gen_random_uuid(), u.id, 'school_admin', p.school_id from users u join user_profiles p on p.user_id = u.id where u.email = $1`,
      [email],
    );
  } finally {
    await pool.end();
  }

  await page.goto("/admin");
  await page.getByRole("link", { name: /НИШ ФМН, Алматы/ }).click();
  await page.getByLabel("Название").fill("Расписание e2e");
  await page.getByRole("button", { name: "Добавить источник" }).click();
  const csv = `class,weekday,period,start,end,subject,room\n10${letter},1,1,08:00,08:40,Математика,204\n10${letter},1,2,08:50,09:30,Физика,311\n10${letter},Пх,3,09:40,10:20,Физика,311\n`;
  await page.locator('input[type="file"]').first().setInputFiles({ name: "lessons.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(page.getByText(/Опубликовано: 2, на проверку: 1/).first()).toBeVisible();
  await expect(page.getByText(/непонятный день недели/).first()).toBeVisible();

  await page.goto("/schedule?view=week");
  await expect(page.locator("main li, main article, main section").getByText("Математика").first()).toBeVisible();
  await expect(page.locator("main li, main article, main section").getByText("Физика").first()).toBeVisible();
});

test("student enters grades and sees the term grade and SAT calculator", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop only");
  await signUp(page, "Оценки", uniqueEmail("grades"));
  await completeOnboarding(page);
  await page.goto("/grades?q=2");
  await page.getByRole("button", { name: "Добавить оценку" }).click();
  await page.getByLabel("Предмет").selectOption({ label: "Физика" });
  await page.getByLabel("Баллы").fill("16");
  await page.getByLabel("Из скольки").fill("20");
  await page.getByRole("button", { name: "Сохранить" }).click();
  await expect(page.getByText("80% за четверть")).toBeVisible();
  await expect(page.getByText(/Нужно минимум 27 из 30/)).toBeVisible();
});

test("Pulse AI page is honest without a model key and asks for consent", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop only");
  await signUp(page, "ИИ", uniqueEmail("ai"));
  await completeOnboarding(page);
  await page.goto("/ai");
  await expect(page.getByText(/Pulse AI ещё не подключён/)).toBeVisible();
  await expect(page.getByText("Нужно твоё согласие")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Напиши сообщение…" })).toBeDisabled();
  await page.getByPlaceholder("Например: хочу 5 по физике").fill("Хочу 5 по физике");
  await page.getByRole("button", { name: "Запомнить" }).click();
  await expect(page.getByText("Хочу 5 по физике", { exact: true })).toBeVisible();
});
