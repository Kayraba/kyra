import { expect, type Page } from "@playwright/test";

export const PASSWORD = "a long test password 123";
export const uniqueEmail = (tag: string) => `${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@test.example`;

export async function signUp(page: Page, name: string, email: string) {
  await page.goto("/");
  await page.getByRole("link", { name: "Create account" }).first().click();
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Type the password again").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/farms/);
}

export async function signIn(page: Page, email: string) {
  await page.goto("/");
  await page.getByRole("link", { name: "Sign in" }).first().click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/farms/);
}

export async function createFarm(page: Page, name: string) {
  await page.goto("/farms/new");
  await page.getByLabel("Farm name").fill(name);
  await page.getByLabel("Time zone").selectOption("Europe/Istanbul");
  await page.getByRole("button", { name: "Create farm" }).click();
  await expect(page.getByRole("heading", { name: `Welcome to ${name}` })).toBeVisible();
  return page.url().split("/farms/")[1]!.split(/[?/]/)[0]!;
}

/** The workbook cell for row (1-based, as shown) and column label on the active sheet. */
export function cell(page: Page, sheetSingular: string, row: number, column: string) {
  return page.getByLabel(`${sheetSingular} row ${row}, ${column}`, { exact: true });
}

export async function saveWorkbook(page: Page) {
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText(/^Saved\./)).toBeVisible();
  await expect(page.getByText("All changes saved")).toBeVisible();
}
