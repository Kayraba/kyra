import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { cell, createFarm, saveWorkbook, signUp, uniqueEmail } from "./helpers";

test("no serious accessibility problems on the main pages", async ({ page }) => {
  test.setTimeout(180_000);
  const check = async (label: string) => {
    // Scan the settled page (after any in-place refresh has finished).
    await page.waitForLoadState("load");
    await expect(page).toHaveTitle(/Kyra/);
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    const bad = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(bad.map((v) => `${label}: ${v.id} — ${v.help} (${v.nodes.length})`)).toEqual([]);
  };
  await page.goto("/");
  await check("home");
  await page.goto("/signup");
  await check("signup");
  await page.goto("/guide");
  await check("guide");
  await signUp(page, "Axe Tester", uniqueEmail("axe"));
  await check("farms");
  const farmId = await createFarm(page, "A11y Farm");
  await check("today");
  await page.goto(`/farms/${farmId}/workbook?sheet=crops`);
  await cell(page, "crop", 1, "Crop").fill("Bean");
  await saveWorkbook(page);
  await check("workbook");
  for (const p of ["crops", "tasks", "harvests", "log", "assistant", "settings", "planning", "map", "weather", "money", "reports", "field", "dashboard", "season", "seeds", "crop-map", "tasks?show=board", "fertiliser", "fertiliser/products", "crops/library", "crops/library/okra"]) {
    await page.goto(`/farms/${farmId}/${p}`);
    await check(p);
  }
});

test("works on a phone-sized screen", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await signUp(page, "Phone User", uniqueEmail("phone"));
  const farmId = await createFarm(page, "Phone Farm");
  // No sideways scrolling of the whole page.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await page.goto(`/farms/${farmId}/workbook?sheet=crops`);
  await cell(page, "crop", 1, "Crop").fill("Cucumber");
  await saveWorkbook(page);
  await page.goto(`/farms/${farmId}/log`);
  await page.getByLabel("What did you see or do?").fill("Watered block A");
  await page.getByRole("button", { name: "Save note" }).click();
  await expect(page.getByText("Saved to the field log.")).toBeVisible();
  await ctx.close();
});

test("the guide is searchable", async ({ page }) => {
  await page.goto("/guide");
  await page.getByLabel("Search the guide").fill("paste excel");
  await expect(page.getByRole("heading", { name: "Pasting from Excel" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Harvests" })).toHaveCount(0);
});

test("signed-out visitors cannot open farm pages or exports", async ({ page, request }) => {
  await page.goto("/farms");
  await expect(page).toHaveURL(/\/signin/);
  const r = await request.get("/farms/00000000-0000-0000-0000-000000000000/workbook/export");
  expect(r.status()).toBe(401);
});
