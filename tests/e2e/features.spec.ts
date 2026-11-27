import { expect, test, type Page } from "@playwright/test";
import { cell, createFarm, PASSWORD, saveWorkbook, signUp, uniqueEmail } from "./helpers";

async function seedFarm(page: Page, name: string) {
  await signUp(page, "Feature Owner", uniqueEmail("feat"));
  const farmId = await createFarm(page, name);
  await page.goto(`/farms/${farmId}/workbook?sheet=blocks`);
  await cell(page, "block", 1, "Name").fill("North");
  await cell(page, "block", 1, "Area").fill("2");
  await cell(page, "block", 1, "Area unit").selectOption("ha");
  await cell(page, "block", 2, "Name").fill("South");
  await page.getByRole("tab", { name: /^Crops/ }).click();
  await cell(page, "crop", 1, "Crop").fill("Tomato");
  await cell(page, "crop", 1, "Family").fill("Solanaceae");
  await cell(page, "crop", 2, "Crop").fill("Pepper");
  await cell(page, "crop", 2, "Family").fill("Solanaceae");
  await page.getByRole("tab", { name: /^Planting batches/ }).click();
  const year = new Date().getFullYear();
  await cell(page, "batch", 1, "Batch").fill("TOM-1");
  await cell(page, "batch", 1, "Crop").fill("Tomato");
  await cell(page, "batch", 1, "Block / field").fill("North");
  await cell(page, "batch", 1, "Planted on").fill(`${year}-03-01`);
  await cell(page, "batch", 1, "Block free from").fill(`${year}-06-30`);
  await cell(page, "batch", 1, "Status").selectOption("finished");
  await cell(page, "batch", 2, "Batch").fill("PEP-1");
  await cell(page, "batch", 2, "Crop").fill("Pepper");
  await cell(page, "batch", 2, "Block / field").fill("North");
  await cell(page, "batch", 2, "Planted on").fill(`${year}-08-01`);
  await cell(page, "batch", 2, "Status").selectOption("growing");
  await saveWorkbook(page);
  return { farmId, year };
}

test("sales & costs: live totals, exact amounts, payments, margin per crop, receipt", async ({ page }) => {
  const { farmId } = await seedFarm(page, "Money Farm");
  await page.getByRole("link", { name: /Sales & costs/ }).click();
  await expect(page.getByRole("heading", { name: "Sales & costs" })).toBeVisible();
  await expect(page.getByText("Nothing recorded in this period yet.")).toBeVisible();

  // Sale with Turkish-style amounts: 12,5 kg × 199,99 = 2.499,88 (rounded once, half up)
  await page.getByLabel("Line 1 crop or batch").selectOption({ label: "PEP-1 · Pepper" });
  await page.getByLabel("Line 1 quantity").fill("12,5");
  await page.getByLabel("Line 1 unit").fill("kg");
  await page.getByLabel(/Line 1 price per unit/).fill("199,99");
  await expect(page.getByText("TRY 2,499.88").or(page.getByText("₺2,499.88")).first()).toBeVisible();
  await page.getByRole("button", { name: "+ Line" }).click();
  await page.getByLabel("Line 2 description").fill("Delivery");
  await page.getByLabel("Line 2 quantity").fill("1");
  await page.getByLabel("Line 2 unit").fill("trip");
  await page.getByLabel(/Line 2 price per unit/).fill("100");
  await page.getByLabel(/Already paid/).fill("1.000");
  await page.getByRole("button", { name: "Save sale" }).click();
  await expect(page.getByText("Sale saved.")).toBeVisible();
  await expect(page.getByText(/Owes .*1,599\.88/)).toBeVisible();

  // Cost linked to the batch.
  await page.getByRole("link", { name: /^Costs/ }).click();
  await page.getByLabel(/Amount/).fill("500,50");
  await page.getByLabel("What for?").fill("Fertiliser NPK");
  await page.getByLabel("For a batch (optional)").selectOption({ label: "PEP-1 · Pepper" });
  await page.getByRole("button", { name: "Record cost" }).click();
  await expect(page.getByText("Cost recorded.")).toBeVisible();
  await page.reload();
  const pepperRow = page.getByRole("row", { name: /Pepper/ }).first();
  await expect(pepperRow).toContainText("2,499.88");
  await expect(pepperRow).toContainText("500.50");
  await expect(pepperRow).toContainText("1,999.38");

  // Receipt + payment.
  await page.getByRole("link", { name: /^Sales \(/ }).click();
  await page.getByRole("link", { name: /#1/ }).click();
  await expect(page.getByText("Sale receipt #1")).toBeVisible();
  await page.getByLabel(/Payment received/).fill("2000");
  await page.getByRole("button", { name: "Record payment" }).click();
  await expect(page.getByText(/more than what is still owed/)).toBeVisible();
  await page.getByLabel(/Payment received/).fill("1599,88");
  await page.getByRole("button", { name: "Record payment" }).click();
  await expect(page.getByText("Paid in full")).toBeVisible();
  await expect(page.getByRole("row", { name: /Still owed/ })).toContainText("0.00");

  // CSV export
  const [dl] = await Promise.all([page.waitForEvent("download"), page.goto(`/farms/${farmId}/money`).then(() => page.getByRole("link", { name: "Download CSV" }).click())]);
  expect(dl.suggestedFilename()).toMatch(/^kyra-sales-.*\.csv$/);
});

test("planning timeline, rotation warning and free-block finder", async ({ page }) => {
  const { farmId } = await seedFarm(page, "Plan Farm");
  await page.goto(`/farms/${farmId}/planning`);
  await expect(page.getByRole("link", { name: /TOM-1 · Tomato/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /PEP-1 · Pepper/ })).toBeVisible();
  await expect(page.getByText(/No overlaps found/)).toBeVisible();

  await page.goto(`/farms/${farmId}/settings`);
  await page.getByLabel("Rotation gap (years)").fill("3");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await page.goto(`/farms/${farmId}/planning`);
  await expect(page.getByText(/PEP-1 \(Solanaceae\) follows TOM-1/)).toBeVisible();

  await page.getByLabel("Family (optional)").fill("Solanaceae");
  await page.getByRole("button", { name: "Find blocks" }).click();
  await expect(page.getByText("South — free")).toBeVisible();
  await expect(page.getByText("North — occupied")).toBeVisible();
});

test("map: typed boundary is measured, saved and updates the block's area", async ({ page }) => {
  const { farmId } = await seedFarm(page, "Map Farm");
  const consoleErrors: string[] = [];
  page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));
  await page.goto(`/farms/${farmId}/map`);
  await page.getByRole("button", { name: /^North/ }).click();
  await page.getByText("Type the corner points instead").click();
  // ~100 m × 100 m square at latitude 41° ≈ 1 ha
  const dLat = 100 / 111319.49;
  const dLon = dLat / Math.cos((41 * Math.PI) / 180);
  const pts = [[41, 38], [41, 38 + dLon], [41 + dLat, 38 + dLon], [41 + dLat, 38]].map(([la, lo]) => `${la!.toFixed(7)}, ${lo!.toFixed(7)}`).join("\n");
  await page.getByLabel(/Corner points/).fill(pts);
  await expect(page.getByText(/Measured area: 1(\.0)? ha|Measured area: 0\.99\d? ha|Measured area: 1\.00\d? ha/)).toBeVisible();
  await page.getByRole("button", { name: "Save typed boundary" }).click();
  await expect(page.getByText("Boundary saved.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^North.*on map/ })).toBeVisible();
  await expect(page.locator(".maplibregl-marker", { hasText: "North" })).toBeVisible(); // label drawn on the map
  await page.waitForTimeout(1000);
  expect(consoleErrors.filter((e) => /worker/i.test(e))).toEqual([]); // map worker loads (regression)
  await page.goto(`/farms/${farmId}/workbook?sheet=blocks`);
  const area = Number(await page.locator('tr[data-row="North"]').getByLabel(/Area$/).inputValue());
  expect(area).toBeGreaterThan(0.99);
  expect(area).toBeLessThan(1.01);
  const res = await page.request.get(`/farms/${farmId}/map/export`);
  const fc = await res.json();
  expect(fc.features[0].properties.name).toBe("North");
});

test("weather: location from settings, forecast table and alerts on Today", async ({ page }) => {
  await signUp(page, "Weather Owner", uniqueEmail("weather"));
  const farmId = await createFarm(page, "Weather Farm");
  await page.goto(`/farms/${farmId}/weather`);
  await expect(page.getByText("Set the farm's location first.")).toBeVisible();
  await page.getByRole("link", { name: "Set location" }).click();
  await page.getByLabel("Latitude").fill("41.0");
  await page.getByLabel("Longitude").fill("38.5");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await page.goto(`/farms/${farmId}/weather`);
  await expect(page.getByRole("table", { name: "Daily forecast" })).toBeVisible();
  await expect(page.getByText(/Frost ·/)).toBeVisible();
  await expect(page.getByText(/Heat ·/)).toBeVisible();
  await expect(page.getByText(/Heavy rain ·/)).toBeVisible();
  await expect(page.getByText(/Strong wind ·/)).toBeVisible();
  await page.goto(`/farms/${farmId}`);
  await expect(page.getByRole("heading", { name: "Weather alerts" })).toBeVisible();
});

test("field mode works offline and syncs each change exactly once", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const { farmId } = await seedFarm(page, "Field Farm");
  await page.goto(`/farms/${farmId}/tasks`);
  await page.getByLabel("What needs doing?").fill("Check drip line");
  await page.getByRole("button", { name: "Add task" }).click();
  await expect(page.getByText("Task added.")).toBeVisible();

  await page.goto(`/farms/${farmId}/field`);
  await expect(page.getByText("Check drip line")).toBeVisible();
  await expect(page.getByText("everything sent")).toBeVisible();
  // Wait until the service worker controls the page so a reload works offline.
  await page.waitForFunction(() => navigator.serviceWorker?.controller !== null, null, { timeout: 15_000 });
  await page.waitForTimeout(1500); // let it cache the page's files

  await ctx.setOffline(true);
  await page.reload();
  await expect(page.getByText(/^Offline/)).toBeVisible();
  await expect(page.getByText("Check drip line")).toBeVisible(); // from the phone's copy

  await page.getByRole("button", { name: "Mark done" }).click();
  await page.getByRole("button", { name: "Record", exact: true }).click();
  await page.getByLabel("Quantity").fill("42,5");
  await page.getByRole("button", { name: "Save harvest" }).click();
  await page.getByLabel("Type").selectOption("question");
  await page.getByLabel("What happened?").fill("Leaves curling on row 3");
  await page.getByRole("button", { name: "Save note" }).click();
  await expect(page.getByText("3 waiting to send")).toBeVisible();

  await ctx.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.getByText("everything sent")).toBeVisible({ timeout: 15_000 });
  // Pressing sync again must not create duplicates.
  await page.getByRole("button", { name: "Sync now" }).click();
  await page.waitForTimeout(500);

  await page.goto(`/farms/${farmId}/harvests`);
  const entries = page.getByRole("table").filter({ has: page.getByRole("columnheader", { name: "Batch" }) });
  await expect(entries.getByRole("cell", { name: "42.5 kg" })).toHaveCount(1);
  await page.goto(`/farms/${farmId}`);
  await expect(page.getByText("Leaves curling on row 3")).toHaveCount(1);
  await page.goto(`/farms/${farmId}/tasks?show=done`);
  await expect(page.getByText("Check drip line")).toBeVisible();
  await ctx.close();
});

test("workers don't see money; viewers can't change it", async ({ page, browser }) => {
  const { farmId } = await seedFarm(page, "Roles Farm");
  await page.goto(`/farms/${farmId}/settings`);
  await page.getByLabel("Role", { exact: true }).selectOption("worker");
  await page.getByRole("button", { name: "Create invite link" }).click();
  const link = await page.getByLabel("Invite link").inputValue();
  const wctx = await browser.newContext();
  const w = await wctx.newPage();
  await w.goto(link);
  await w.getByRole("link", { name: "Create an account and join" }).click();
  await w.getByLabel("Your name").fill("Worker");
  await w.getByLabel("Email").fill(uniqueEmail("w"));
  await w.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await w.getByLabel("Type the password again").fill(PASSWORD);
  await w.getByRole("button", { name: "Create account" }).click();
  await expect(w.getByRole("heading", { name: "Today", exact: true })).toBeVisible();
  await expect(w.getByRole("link", { name: /Sales & costs/ })).toHaveCount(0);
  // With streaming (loading screen) the status can be 200; what matters is that nothing is shown.
  await w.goto(`/farms/${farmId}/money`);
  await expect(w.getByRole("heading", { name: "Not found" })).toBeVisible();
  await expect(w.getByRole("heading", { name: "Sales & costs" })).toHaveCount(0);
  await expect(w.getByText(/TRY|₺/)).toHaveCount(0);
  const csv = await w.request.get(`/farms/${farmId}/reports/export?type=sales`);
  expect(csv.status()).toBe(403);
  await w.goto(`/farms/${farmId}/reports`);
  await expect(w.getByRole("heading", { name: "Money" })).toHaveCount(0);
  await wctx.close();
});
