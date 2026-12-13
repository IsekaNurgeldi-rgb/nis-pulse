import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import { completeOnboarding, signUp, uniqueEmail } from "./helpers";

test.use({ locale: "ru-RU" });

const ownerUrl = process.env.DATABASE_OWNER_URL;

async function sql(query: string, params: unknown[] = []) {
  const pool = new Pool({ connectionString: ownerUrl, max: 1 });
  try {
    return (await pool.query(query, params)).rows;
  } finally {
    await pool.end();
  }
}

/** A class SAT for this student's class, `days` ahead, with an optional start time. */
async function addAssessment(email: string, title: string, days: number, startsAt: string | null = null) {
  await sql(`delete from assessments where title = $1`, [title]);
  await sql(
    `insert into assessments (id, class_id, subject_id, kind, date, starts_at, title, quarter)
     select gen_random_uuid(), p.class_id, (select id from subjects where code = 'physics'), 'soch', (now() at time zone 'Asia/Almaty')::date + $2::int, $3::time, $4, 2
     from users u join user_profiles p on p.user_id = u.id where u.email = $1`,
    [email, days, startsAt, title],
  );
}

async function student(page: Page, tag: string, letter: string) {
  const email = uniqueEmail(tag);
  await signUp(page, "Ученик", email);
  await completeOnboarding(page, letter);
  return email;
}

test("home: school week is honest without a calendar, countdown leads to a plan and Focus Garden", async ({ page, isMobile }) => {
  test.skip(isMobile || !ownerUrl, "desktop only, needs database access");
  const email = await student(page, "mentor", "Щ");
  await addAssessment(email, "Электричество E2E", 4);
  await page.goto("/home");
  await expect(page.getByText("Учебный календарь школы ещё не добавлен")).toBeVisible();
  await expect(page.getByText("Предстоящие контрольные")).toBeVisible();
  const block = page.locator("main");
  // No time is known: the card shows days only and says the time is unknown, never an invented hour.
  await expect(block.getByText("время не указано").first()).toBeVisible();
  await expect(block.getByText(/4 дня|3 д \d+ ч/).first()).toBeVisible();
  await expect(page.getByText("Твой ИИ-наставник")).toBeVisible();

  await block.getByRole("link", { name: /Физика/ }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Физика" })).toBeVisible();
  await page.getByPlaceholder("Новая тема").fill("Закон Ома");
  await page.getByRole("button", { name: "Добавить", exact: true }).click();
  await expect(page.getByText("Закон Ома").first()).toBeVisible();
  await page.getByRole("button", { name: "Составить план" }).click();
  await expect(page.getByText("Персональный план подготовки")).toBeVisible();
  await expect(page.getByText(/Готово, когда/).first()).toBeVisible();

  await page.getByRole("link", { name: "Начать подготовку" }).first().click();
  await expect(page).toHaveURL(/\/focus\?/);
  await expect(page.getByText(/Задача из плана подготовки: Закон Ома/)).toBeVisible();
});

test("countdown shows hours and minutes when the time is known and today", async ({ page, isMobile }) => {
  test.skip(isMobile || !ownerUrl, "desktop only, needs database access");
  const email = await student(page, "countdown", "Ъ");
  await addAssessment(email, "Сегодня E2E", 0, "23:59");
  await page.goto("/prepare");
  await expect(page.getByText(/\d+ ч \d+ мин|\d+ мин|идёт сейчас|прошла/).first()).toBeVisible();
});

test("platform admin sets up the calendar; students see the school week marked unconfirmed", async ({ page, isMobile }) => {
  test.skip(isMobile || !ownerUrl, "desktop only, needs database access");
  const email = await student(page, "calendar", "Ы");
  await sql(`insert into role_assignments (id, user_id, role) select gen_random_uuid(), id, 'platform_admin' from users where email = $1`, [email]);
  const year = (await sql(`select case when extract(month from now()) >= 6 then extract(year from now()) else extract(year from now()) - 1 end::int as y`))[0].y as number;
  await sql(`delete from academic_calendars where school_id is null and academic_year = $1`, [year]);
  try {
    await page.goto("/admin/calendar");
    await expect(page.getByRole("heading", { name: "Учебный календарь" })).toBeVisible();
    await page.getByRole("button", { name: "Создать календарь" }).click();
    await expect(page.getByText("Периодов пока нет. Начни с четвертей.")).toBeVisible();
    const fmt = (d: Date) => d.toISOString().slice(0, 10);
    const from = new Date(Date.now() - 20 * 864e5);
    const to = new Date(Date.now() + 40 * 864e5);
    await page.getByLabel("С", { exact: true }).fill(fmt(from));
    await page.getByLabel("По", { exact: true }).fill(fmt(to));
    await page.getByRole("button", { name: "Добавить", exact: true }).click();
    await expect(page.getByText(/четверть/).first()).toBeVisible();
    await page.goto("/home");
    await expect(page.getByText("Календарь не подтверждён")).toBeVisible();
    await expect(page.getByText("Учебный календарь школы ещё не добавлен")).toHaveCount(0);
  } finally {
    await sql(`delete from academic_calendars where school_id is null and academic_year = $1`, [year]);
  }
});

test("bug report: sent from any section, status visible to the student and to the admin", async ({ page, isMobile }) => {
  test.skip(isMobile || !ownerUrl, "desktop only, needs database access");
  const email = await student(page, "feedback", "Э");
  await page.goto("/schedule");
  await page.getByRole("button", { name: "Сообщить об ошибке" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Категория").selectOption({ label: "Ошибка расписания" });
  await dialog.getByLabel("Что произошло").fill("Во вторник не отображается урок физики");
  await expect(dialog.getByText(/могут быть личные данные/)).toBeVisible();
  await dialog.getByRole("button", { name: "Отправить" }).click();
  await expect(dialog.getByText(/Номер обращения: NP-/)).toBeVisible();
  const [row] = await sql(`select r.public_id, r.tech_info from feedback_reports r join users u on u.id = r.user_id where u.email = $1`, [email]);
  expect(row.tech_info.section).toBe("/schedule");
  expect(JSON.stringify(row.tech_info)).not.toMatch(/@|password|token/i);
  await dialog.getByRole("button", { name: "Готово" }).click();

  await page.goto("/profile");
  await expect(page.getByText(row.public_id)).toBeVisible();
  await expect(page.getByText("Новое").first()).toBeVisible();

  await sql(`insert into role_assignments (id, user_id, role) select gen_random_uuid(), id, 'platform_admin' from users where email = $1`, [email]);
  await page.goto("/admin/feedback");
  await expect(page.getByText("Во вторник не отображается урок физики").first()).toBeVisible();
});

test("offline: saved schedule and SATs open without network; sign-out clears them", async ({ page, context, isMobile }) => {
  test.skip(isMobile || !ownerUrl, "desktop only, needs database access");
  const email = await student(page, "offline", "Ю");
  await addAssessment(email, "Офлайн E2E", 6);
  await page.goto("/home");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // The snapshot is written to IndexedDB after the first online visit.
  await expect.poll(() => page.evaluate(() => localStorage.getItem("nis-pulse-last-sync")), { timeout: 15_000 }).not.toBeNull();
  const before = await page.evaluate(() => localStorage.getItem("nis-pulse-last-sync"));
  await page.waitForTimeout(1100);
  await page.reload();
  await page.evaluate(async () => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("nis-pulse-last-sync")), { timeout: 15_000 }).not.toBe(before);

  await context.setOffline(true);
  await page.goto("/schedule").catch(() => undefined);
  await expect(page.getByText("Офлайн-режим. Показаны сохранённые данные.")).toBeVisible();
  await expect(page.getByText("ИИ-наставник без интернета недоступен.")).toBeVisible();
  await expect(page.getByText("Физика").first()).toBeVisible();
  await context.setOffline(false);

  await page.goto("/home");
  await page.getByRole("button", { name: "Выйти" }).first().click().catch(async () => {
    await page.goto("/profile");
    await page.getByRole("button", { name: "Выйти" }).click();
  });
  await expect(page).toHaveURL(/\/($|sign-in)/);
  const left = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const req = indexedDB.open("nis-pulse-offline");
        req.onsuccess = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains("snapshots")) return resolve(0);
          const count = db.transaction("snapshots").objectStore("snapshots").count();
          count.onsuccess = () => resolve(count.result);
        };
        req.onerror = () => resolve(0);
      }),
  );
  expect(left).toBe(0);
});

test("forgot password page is honest when email sending is not connected", async ({ page }) => {
  await page.goto("/sign-in");
  await page.getByRole("link", { name: "Забыли пароль?" }).click();
  await expect(page).toHaveURL(/\/forgot-password$/);
  await expect(page.getByText(/Отправка писем пока не подключена/)).toBeVisible();
  await page.goto("/reset-password");
  await expect(page.getByText("Ссылка недействительна или устарела. Запроси новую.")).toBeVisible();
});

test("home blocks fit a phone screen in all three languages", async ({ page, context, isMobile }) => {
  test.skip(!isMobile || !ownerUrl, "mobile layout check, needs database access");
  const email = await student(page, "mobile", "Ё");
  for (const [locale, title] of [
    ["en", "Upcoming assessments"],
    ["kk", "Алдағы бақылау жұмыстары"],
    ["ru", "Предстоящие контрольные"],
  ] as const) {
    // The saved preference is the source of truth (it is synced into the cookie), so set both.
    await sql(`update user_settings set ui_locale = $2 from users u where u.id = user_settings.user_id and u.email = $1`, [email, locale]);
    await context.addCookies([{ name: "NEXT_LOCALE", value: locale, url: page.url() }]);
    await page.goto("/home");
    await expect(page.getByText(title), locale).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `${locale}: no horizontal scroll`).toBeLessThanOrEqual(1);
  }
});
