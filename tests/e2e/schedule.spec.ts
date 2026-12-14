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
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Другой предмет…").selectOption({ label: "Физика" });
  await page.getByLabel("Баллы, например 17/20").fill("16/20");
  await page.getByRole("button", { name: "Сохранить" }).click();
  await expect(page.getByText("80% за четверть")).toBeVisible();
  await expect(page.getByText(/Нужно минимум 27 из 30/)).toBeVisible();
});

test("Pulse AI works without a model key: the free helper answers from the student's data", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop only");
  await signUp(page, "ИИ", uniqueEmail("ai"));
  await completeOnboarding(page);
  await page.goto("/ai");
  await expect(page.getByText(/бесплатный помощник Pulse/).first()).toBeVisible();
  await expect(page.getByText("Нужно твоё согласие")).toHaveCount(0);
  await expect(page.getByText(/недоступ|не подключ/)).toHaveCount(0);
  const box = page.getByRole("textbox", { name: "Напиши сообщение…" });
  await expect(box).toBeEnabled();
  await box.fill("мои оценки");
  await box.press("Enter");
  await expect(page.getByText(/Оценок пока нет|Твои оценки/)).toBeVisible({ timeout: 30_000 });
  await box.fill("добавь задачу: эссе по истории к пятнице");
  await box.press("Enter");
  await expect(page.getByText(/Добавил задачу «Эссе по истории»/)).toBeVisible({ timeout: 30_000 });
  await page.goto("/tasks");
  await expect(page.getByText("Эссе по истории")).toBeVisible();
  await page.goto("/ai");
  await page.getByPlaceholder("Например: хочу 5 по физике").fill("Хочу 5 по физике");
  await page.getByRole("button", { name: "Запомнить" }).click();
  await expect(page.getByText("Хочу 5 по физике", { exact: true })).toBeVisible();
});

test("exam mode: upcoming SAT, topics, personal material, honest AI and video states", async ({ page, isMobile }) => {
  test.skip(isMobile || !process.env.DATABASE_OWNER_URL, "desktop only, needs database access");
  const email = uniqueEmail("prep");
  await signUp(page, "Подготовка", email);
  await completeOnboarding(page, "Ж");
  const pool = new Pool({ connectionString: process.env.DATABASE_OWNER_URL, max: 1 });
  try {
    // Earlier local runs share class Ж; keep only this run's SAT.
    await pool.query(`delete from assessments where title = 'Оптика'`);
    await pool.query(
      `insert into assessments (id, class_id, subject_id, kind, date, title, quarter)
       select gen_random_uuid(), p.class_id, (select id from subjects where code = 'physics'), 'soch', (now() at time zone 'Asia/Almaty')::date + 5, 'Оптика', 2
       from users u join user_profiles p on p.user_id = u.id where u.email = $1`,
      [email],
    );
  } finally {
    await pool.end();
  }
  await page.goto("/prepare");
  await page.getByRole("link", { name: /Физика/ }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Физика" })).toBeVisible();
  await expect(page.getByText(/^(5 дней|4 д \d+ ч)$/).first()).toBeVisible();
  await page.getByPlaceholder("Новая тема").fill("Линзы");
  await page.getByRole("button", { name: "Добавить", exact: true }).click();
  await expect(page.getByText("Линзы").first()).toBeVisible();
  await page.getByRole("checkbox", { name: /Линзы/ }).click();
  await expect(page.getByText("1 из 1").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Спросить совет" })).toHaveAttribute("href", /\/ai\?mode=plan/);
  await expect(page.getByRole("link", { name: /Искать на YouTube/ })).toHaveAttribute("href", /youtube\.com\/results/);
  await page.getByRole("button", { name: "Добавить материал" }).click();
  await page.getByLabel("Название").fill("Конспект по оптике");
  await page.getByLabel("Ссылка (https)").fill("https://example.com/optics");
  await page.getByRole("button", { name: "Сохранить" }).click();
  await expect(page.getByRole("link", { name: /Конспект по оптике/ })).toBeVisible();
});

test("diary: event with reminder, undated note, search, and an in-app reminder firing", async ({ page, isMobile }) => {
  test.skip(isMobile || !process.env.DATABASE_OWNER_URL, "desktop only, needs database access");
  const email = uniqueEmail("diary");
  await signUp(page, "Дневник", email);
  await completeOnboarding(page);
  await page.goto("/diary");
  await page.getByRole("button", { name: "Новая запись" }).click();
  await page.getByLabel("Название").fill("Подготовиться к химии");
  const tomorrow = new Date(Date.now() + 86400_000).toLocaleDateString("sv-SE", { timeZone: "Asia/Almaty" });
  await page.locator("form").filter({ hasText: "Повторять до" }).getByLabel("Дата", { exact: true }).fill(tomorrow);
  await page.getByLabel("Начало").fill("18:00");
  await page.getByLabel("Напомнить", { exact: true }).selectOption({ label: "За час" });
  await page.getByRole("button", { name: "Сохранить" }).click();
  await expect(page.getByRole("button", { name: "Новая запись" })).toBeVisible();
  await page.goto(`/diary?view=day&date=${tomorrow}`);
  await expect(page.getByText("Подготовиться к химии").first()).toBeVisible();
  await expect(page.getByText("напоминание", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Новая запись" }).click();
  await page.getByRole("radio", { name: "Заметка" }).click();
  await page.getByLabel("Название").fill("Идея проекта по биологии");
  await page.getByRole("button", { name: "Сохранить" }).click();
  await page.getByPlaceholder("Поиск по дневнику").fill("биолог");
  await page.getByPlaceholder("Поиск по дневнику").press("Enter");
  await expect(page.getByText("Идея проекта по биологии")).toBeVisible();

  const pool = new Pool({ connectionString: process.env.DATABASE_OWNER_URL, max: 1 });
  try {
    await pool.query("insert into reminders (id, user_id, title, remind_at) select gen_random_uuid(), id, 'Выпить воды', now() + interval '3 seconds' from users where email = $1", [email]);
  } finally {
    await pool.end();
  }
  await page.goto("/home");
  await expect(page.getByRole("status").getByText("Выпить воды")).toBeVisible({ timeout: 15000 });
});
