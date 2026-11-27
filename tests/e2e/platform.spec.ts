import { expect, test } from "@playwright/test";
import fs from "node:fs";
import { createFarm, signUp, uniqueEmail } from "./helpers";

test("health check and security headers", async ({ request }) => {
  const h = await request.get("/api/health");
  expect(h.status()).toBe(200);
  expect(await h.json()).toMatchObject({ status: "ok" });
  const r = await request.get("/");
  const csp = r.headers()["content-security-policy"] ?? "";
  expect(csp).toContain("script-src 'self'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toContain("object-src 'none'");
  expect(r.headers()["x-frame-options"]).toBe("DENY");
});

test("phones get a bottom bar and an accessible menu drawer", async ({ browser }) => {
  test.setTimeout(120_000);
  const ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await signUp(page, "Phone Owner", uniqueEmail("nav"));
  const farmId = await createFarm(page, "Phone Nav Farm");
  const bar = page.getByRole("navigation", { name: "Quick links" });
  await expect(bar.getByRole("link", { name: "Today" })).toHaveAttribute("aria-current", "page");
  await bar.getByRole("link", { name: "Tasks" }).click();
  await expect(page).toHaveURL(new RegExp(`/farms/${farmId}/tasks`));
  await bar.getByRole("button", { name: "More" }).click();
  const menu = page.getByRole("dialog", { name: "Farm menu" });
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await bar.getByRole("button", { name: "More" }).click();
  await menu.getByRole("link", { name: /Season plan/ }).click();
  await expect(page).toHaveURL(new RegExp(`/farms/${farmId}/season`));
  await expect(page.getByRole("dialog", { name: "Farm menu" })).toHaveCount(0);
  // No page may be wider than a small phone (sideways sliding breaks the bottom bar).
  for (const path of ["", "/field", "/tasks", "/tasks?show=week", "/log", "/weather", "/dashboard", "/season", "/workbook", "/planning", "/map", "/crops", "/crops/library", "/crops/library/okra", "/seeds", "/harvests", "/fertiliser", "/fertiliser/products", "/money", "/reports", "/assistant", "/settings"]) {
    await page.goto(`/farms/${farmId}${path}`);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `page ${path || "/"} is wider than the phone`).toBeLessThanOrEqual(1);
  }
  await ctx.close();
});

test("batch editor: live summary, fill block, save with the workbook's checks; season bar details", async ({ page }) => {
  await signUp(page, "Editor Owner", uniqueEmail("edit"));
  const farmId = await createFarm(page, "Editor Farm");
  const base = `/farms/${farmId}`;
  await page.goto(`${base}/crops/library/tomato`);
  await page.getByRole("button", { name: "Add Tomato to my farm" }).click();
  await expect(page.getByText(/Added from the crop library/)).toBeVisible();
  await page.goto(`${base}/workbook?sheet=blocks`);
  await page.getByLabel("block row 1, Name", { exact: true }).fill("Block A");
  await page.getByLabel("block row 1, Area", { exact: true }).fill("100");
  await page.getByRole("tab", { name: /^Planting batches/ }).click();
  await page.getByLabel("batch row 1, Batch", { exact: true }).fill("TOM-X");
  await page.getByLabel("batch row 1, Crop", { exact: true }).fill("Tomato");
  await page.getByLabel("batch row 1, Planted on", { exact: true }).fill("2026-03-15");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText(/^Saved\./)).toBeVisible();
  await page.getByRole("link", { name: "Open" }).first().click();

  await page.waitForLoadState("networkidle");
  await page.getByText("Edit this batch").click();
  await page.getByLabel("Block / field").selectOption("Block A");
  await expect(page.getByText("200 plants").first()).toBeVisible(); // 100 m² at 50 × 100 cm
  await page.getByRole("button", { name: /Use 200/ }).click();
  await expect(page.locator("#edit").getByLabel("Quantity", { exact: true })).toHaveValue("200");
  await page.getByLabel("Sown in nursery").fill("2026-02-08");
  await expect(page.getByText(/8 Feb 2026/).first()).toBeVisible(); // day 0 from the nursery date
  await expect(page.getByRole("img", { name: /rows of .* plants in a 2 by 2 metre patch/ })).toBeVisible();
  // A bad date is caught by the same checks as the workbook.
  await page.getByLabel("Block free from").fill("2026-01-01");
  await page.getByRole("button", { name: "Save batch" }).click();
  await expect(page.getByText("Can't be before the planting date")).toBeVisible();
  await page.getByLabel("Block free from").fill("2026-08-31");
  await page.getByRole("button", { name: "Save batch" }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText("200 plants").locator("visible=true").first()).toBeVisible(); // quantity in the batch details card

  await page.goto(`${base}/season?year=2026`);
  await page.getByLabel("TOM-X dates").click();
  await expect(page.getByText(/Germination \(0–10 days\) · 8 Feb 2026/)).toBeVisible();
});

test("full backup, restore as a new farm, delete the copy", async ({ page }, testInfo) => {
  await signUp(page, "Backup Owner", uniqueEmail("bk"));
  const farmId = await createFarm(page, "Backup Farm");
  await page.goto(`/farms/${farmId}/crops/library/okra`);
  await page.getByRole("button", { name: "Add Okra to my farm" }).click();
  await expect(page.getByText(/Added from the crop library/)).toBeVisible();
  await page.goto(`/farms/${farmId}/settings`);
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download full backup (.json)" }).click()]);
  const file = testInfo.outputPath("backup.json");
  await dl.saveAs(file);
  expect(JSON.parse(fs.readFileSync(file, "utf8"))).toMatchObject({ format: "kyra-farm-backup", farm: { name: "Backup Farm" } });

  await page.goto("/farms");
  await page.waitForLoadState("networkidle"); // page fully interactive before choosing a file
  await page.getByText("Restore a farm from a backup").click();
  await page.getByLabel("Backup file (.json)").setInputFiles(file);
  await page.getByLabel(/Name for the restored farm/).fill("Backup Farm copy");
  await page.getByRole("button", { name: "Restore as a new farm" }).click();
  await expect(page.getByRole("link", { name: "Backup Farm copy" })).toBeVisible();
  await page.getByRole("link", { name: /Crops & library/ }).click();
  await expect(page.getByRole("link", { name: /Okra/ }).first()).toBeVisible();

  await page.getByRole("link", { name: /Team & settings/ }).click();
  await page.getByLabel("Type the farm's name to confirm").fill("wrong name");
  await page.getByRole("button", { name: "Delete this farm" }).click();
  await expect(page.getByText(/exactly to confirm/)).toBeVisible();
  await page.getByLabel("Type the farm's name to confirm").fill("Backup Farm copy");
  await page.getByRole("button", { name: "Delete this farm" }).click();
  await expect(page).toHaveURL(/\/farms$/);
  await expect(page.getByRole("link", { name: /Backup Farm copy/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Backup Farm/ })).toBeVisible(); // original untouched
});
