import { expect, test, type Page } from "@playwright/test";

function uniqueEmail(tag: string) {
  return `e2e-${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`;
}

async function signUp(page: Page, name: string, email: string) {
  await page.goto("/sign-up");
  await page.getByLabel("Имя").fill(name);
  await page.getByLabel("Электронная почта").fill(email);
  await page.getByLabel("Пароль").fill("correct-horse-42");
  await page.getByRole("button", { name: "Создать аккаунт" }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
}

async function completeOnboarding(page: Page, letter = "A") {
  await page.getByRole("button", { name: "Далее" }).click();
  await page.getByLabel("Город").selectOption({ label: "Алматы" });
  await page.getByLabel("Школа").selectOption({ label: "НИШ ФМН, Алматы" });
  await page.getByRole("button", { name: "Далее" }).click();
  await page.getByRole("button", { name: "10", exact: true }).click();
  await page.getByLabel(/литера/i).fill(letter);
  await page.getByRole("button", { name: "Далее" }).click();
  await page.getByPlaceholder("Новая цель").fill("Сдать СОЧ по физике на 5");
  await page.getByRole("button", { name: "Добавить цель" }).click();
  await page.getByRole("button", { name: "Далее" }).click();
  await page.getByLabel("Меньше 18").check();
  await page.getByLabel(/Мой родитель/).check();
  await page.getByLabel(/Я принимаю/).check();
  await page.getByRole("button", { name: "Готово" }).click();
  await expect(page).toHaveURL(/\/home$/);
}

test.use({ locale: "ru-RU" });

test("anonymous visitor is sent to sign-in from app pages", async ({ page }) => {
  await page.goto("/home");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("sign up, onboard, see home, switch language and theme, sign out", async ({ page, isMobile }) => {
  const email = uniqueEmail(isMobile ? "m" : "d");
  await signUp(page, "Алия", email);
  await completeOnboarding(page);

  await expect(page.getByRole("heading", { level: 1 })).toContainText("Алия");
  await expect(page.getByText("Сдать СОЧ по физике на 5")).toBeVisible();
  await expect(page.getByText(/Расписание 10A пока не подключено/)).toBeVisible();

  // No horizontal scroll on any viewport.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  if (isMobile) {
    await expect(page.getByRole("navigation", { name: "Основная навигация" }).last()).toBeVisible();
    await page.getByRole("button", { name: "Ещё" }).click();
    await page.getByRole("dialog").getByRole("link", { name: /Профиль/ }).click();
  } else {
    await page.getByRole("link", { name: /Профиль/ }).first().click();
  }
  await expect(page).toHaveURL(/\/profile$/);

  // Theme is saved to the account and applied as a class on <html>.
  await page.getByRole("radio", { name: "Тёмная" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);

  // Language switch re-renders the interface in Kazakh.
  await page.getByRole("radio", { name: "Қазақша" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Профиль" })).toBeVisible();
  await expect(page.getByText("Мектеп және сынып")).toBeVisible();

  // After a reload the preferences come back from the account.
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(page.locator("html")).toHaveAttribute("lang", "kk");

  // Unbuilt sections are honest, not fake.
  await page.goto("/grades");
  await expect(page.getByText(/3-кезеңде/)).toBeVisible();

  // Sign out.
  if (isMobile) {
    await page.getByRole("button", { name: "Тағы" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Шығу" }).click();
  } else {
    await page.getByRole("button", { name: "Шығу" }).click();
  }
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/profile");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("export and delete account", async ({ page, isMobile }) => {
  test.skip(isMobile, "covered on desktop");
  const email = uniqueEmail("del");
  await signUp(page, "Тимур", email);
  await completeOnboarding(page, "B");
  await page.goto("/profile");

  const exportResponse = await page.request.get("/api/me/export");
  expect(exportResponse.status()).toBe(200);
  const data = await exportResponse.json();
  expect(data.account.email).toBe(email);
  expect(data.profile.goals).toEqual(["Сдать СОЧ по физике на 5"]);
  expect(data.consents.map((c: { kind: string }) => c.kind).sort()).toEqual(["parental", "privacy", "terms"]);

  await page.getByRole("button", { name: "Удалить аккаунт" }).click();
  await page.getByLabel(/Чтобы подтвердить/).fill("удалить");
  await page.getByRole("button", { name: "Удалить навсегда" }).click();
  await expect(page).toHaveURL(/\/$/);

  // The account is gone: signing in fails.
  await page.goto("/sign-in");
  await page.getByLabel("Электронная почта").fill(email);
  await page.getByLabel("Пароль").fill("correct-horse-42");
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page.getByText("Неверная почта или пароль.")).toBeVisible();
});
