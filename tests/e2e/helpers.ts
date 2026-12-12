import { expect, type Page } from "@playwright/test";
import { Pool } from "pg";

/** Sign-up allows 5 per 10 minutes per IP; the suite signs up more than that from one address. */
async function clearRateLimits() {
  if (!process.env.DATABASE_OWNER_URL) return;
  const pool = new Pool({ connectionString: process.env.DATABASE_OWNER_URL, max: 1 });
  try {
    await pool.query("delete from rate_limits");
  } finally {
    await pool.end();
  }
}

export function uniqueEmail(tag: string) {
  return `e2e-${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`;
}

export async function signUp(page: Page, name: string, email: string) {
  await clearRateLimits();
  await page.goto("/sign-up");
  await page.getByLabel("Имя").fill(name);
  await page.getByLabel("Электронная почта").fill(email);
  await page.getByLabel("Пароль").fill("correct-horse-42");
  await page.getByRole("button", { name: "Создать аккаунт" }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
}

export async function completeOnboarding(page: Page, letter = "A") {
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
