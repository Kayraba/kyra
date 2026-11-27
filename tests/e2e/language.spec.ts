import { expect, test } from "@playwright/test";

// The test server's default is English (KYRA_DEFAULT_LANGUAGE=en); a real Kyra starts in French.
test("the FR | EN switch changes the whole interface and is remembered", async ({ page }) => {
  await page.goto("/");
  const nav = page.getByRole("banner");
  await expect(nav.getByRole("link", { name: "Sign in" })).toBeVisible();

  await page.getByRole("group", { name: "Language" }).getByRole("button", { name: /FR/ }).click();
  await expect(nav.getByRole("link", { name: "Se connecter" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");

  // Remembered on the next page.
  await page.goto("/signin");
  await expect(page.getByRole("heading", { name: "Se connecter" })).toBeVisible();
  await expect(page.getByLabel("Mot de passe")).toBeVisible();

  await page.getByRole("group", { name: "Langue" }).getByRole("button", { name: /EN/ }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});
