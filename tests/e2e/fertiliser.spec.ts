import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { PASSWORD, cell, createFarm, saveWorkbook, signUp, uniqueEmail } from "./helpers";

// "Today" on the farm (helpers create farms in Europe/Istanbul), plus/minus days.
const farmDay = (offset: number) => {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date());
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};

async function addProduct(page: Page, name: string, npk: [string, string, string]) {
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("N %", { exact: true }).fill(npk[0]);
  await page.getByLabel("P₂O₅ %").fill(npk[1]);
  await page.getByLabel("K₂O %").fill(npk[2]);
  await page.getByRole("button", { name: "Add product" }).click();
}

/** A farm with library tomato, a 0.2 ha block and one batch of 300 plants sown 54 days ago. */
async function seed(page: Page, name: string) {
  await signUp(page, "Fert Owner", uniqueEmail("fert"));
  const farmId = await createFarm(page, name);
  const base = `/farms/${farmId}`;
  await page.goto(`${base}/crops/library/tomato`);
  await page.getByRole("button", { name: "Add Tomato to my farm" }).click();
  await expect(page.getByText(/Added from the crop library/)).toBeVisible();
  const cropUrl = page.url().split("?")[0]!;
  await page.goto(`${base}/workbook?sheet=blocks`);
  await cell(page, "block", 1, "Name").fill("Block A");
  await cell(page, "block", 1, "Area").fill("0.2");
  await cell(page, "block", 1, "Area unit").selectOption("ha");
  await page.getByRole("tab", { name: /^Planting batches/ }).click();
  await cell(page, "batch", 1, "Batch").fill("TOM-1");
  await cell(page, "batch", 1, "Crop").fill("Tomato");
  await cell(page, "batch", 1, "Block / field").fill("Block A");
  await cell(page, "batch", 1, "Sown in nursery").fill(farmDay(-54));
  await cell(page, "batch", 1, "Planted on").fill(farmDay(-19));
  await cell(page, "batch", 1, "Quantity").fill("300");
  await cell(page, "batch", 1, "Status").selectOption("growing");
  await saveWorkbook(page);
  return { farmId, base, cropUrl };
}

test("fertiliser: own products and rates, recording a planned step, nutrient totals and CSV", async ({ page }) => {
  test.setTimeout(180_000);
  const { base, cropUrl } = await seed(page, "Fert Farm");

  // Nothing is preloaded: no products, no applications, and the page says how to start.
  await page.goto(`${base}/fertiliser`);
  await expect(page.getByRole("heading", { name: "How it works" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "No applications recorded yet" })).toBeVisible();
  await expect(page.getByText(/First add the fertilisers you use/)).toBeVisible();
  await page.getByRole("link", { name: "Products & what to buy" }).click();
  await expect(page.getByRole("heading", { name: "No products yet" })).toBeVisible();

  // The farm's own products, checked against the label.
  await addProduct(page, "Impossible", ["60", "30", "20"]);
  await expect(page.getByText(/can't be more than 100%/)).toBeVisible();
  await addProduct(page, "Calcium nitrate", ["15,5", "0", "0"]);
  await expect(page.getByText("Product added.")).toBeVisible();
  await expect(page.getByText("15.5-0-0", { exact: true })).toBeVisible();
  await addProduct(page, "calcium NITRATE", ["15", "0", "0"]);
  await expect(page.getByText(/already in your products/)).toBeVisible();
  // A liquid is measured by volume and asks for a density.
  await page.getByLabel("Name").fill("Seaweed feed");
  await page.getByLabel("Kind").selectOption("liquid");
  await expect(page.getByLabel("Measured by")).toHaveValue("L");
  await page.getByLabel("N %", { exact: true }).fill("2");
  await page.getByLabel("P₂O₅ %").fill("1");
  await page.getByLabel("K₂O %").fill("4");
  await page.getByLabel("Density (kg per litre)").fill("1.1");
  await page.getByRole("button", { name: "Add product" }).click();
  await expect(page.getByText("2-1-4", { exact: true })).toBeVisible();
  // Edit one.
  await page.getByRole("link", { name: "Edit Calcium nitrate" }).click();
  await expect(page.getByRole("heading", { name: "Edit Calcium nitrate" })).toBeVisible();
  await page.getByLabel("Other nutrients (optional)").fill("26% CaO");
  await page.getByRole("button", { name: "Save product" }).click();
  await expect(page.getByText(/also 26% CaO/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Add a product" })).toBeVisible();

  // The owner's own product and rate on the crop's feeding plan (step 3: nitrogen side-dress on day 56).
  await page.goto(cropUrl);
  await expect(page.getByLabel("Step 3: What to feed")).toHaveValue("Nitrogen side-dress");
  await page.getByLabel("Step 3: Your product (optional)").selectOption({ label: "Calcium nitrate" });
  await page.getByLabel("Step 3: Your rate").fill("10");
  await expect(page.getByLabel("Step 3: Rate is in")).toHaveValue("plant");
  await page.getByRole("button", { name: "Save feeding plan" }).click();
  await expect(page.getByText("Feeding plan saved.")).toBeVisible();

  // The batch's schedule now shows the amount: 10 g × 300 plants.
  await page.goto(`${base}/season`);
  await page.getByRole("link", { name: /TOM-1 · Tomato/ }).click();
  const batchUrl = page.url();
  const step = page.getByRole("listitem").filter({ hasText: "Feed: Nitrogen side-dress" });
  await expect(step).toContainText("Apply: 3 kg of Calcium nitrate (10 g per plant × 300 plants)");
  await page.getByRole("button", { name: /Add \d+ upcoming steps? to tasks/ }).click();
  await expect(page.getByText(/tasks? added/)).toBeVisible();

  // It is due in two days, so it is listed on the Fertiliser page and the buying list.
  await page.goto(`${base}/fertiliser/products`);
  const need = page.getByRole("row").filter({ hasText: "Calcium nitrate" });
  await expect(need).toContainText("3 kg");
  await page.goto(`${base}/fertiliser`);
  await expect(page.getByRole("heading", { name: "Due from your feeding plans" })).toBeVisible();
  await page.getByRole("link", { name: /^Record TOM-1 Feed: Nitrogen side-dress/ }).click();

  // The form is filled in from the plan; the preview shows the nutrients before saving.
  await expect(page.getByLabel("Applied to")).toHaveValue(/[0-9a-f-]{36}/);
  await expect(page.getByLabel("Product", { exact: true })).toHaveValue(/[0-9a-f-]{36}/);
  await expect(page.getByLabel("Amount applied (in total)")).toHaveValue("3");
  await expect(page.getByText("N 0.465 kg")).toBeVisible();
  await expect(page.getByText(/200 kg per hectare over 150 m² \(plants × spacing\)/)).toBeVisible();
  await page.getByLabel("Notes (optional)").fill("Ring around each plant");
  await page.getByRole("button", { name: "Record application" }).click();
  await expect(page.getByText("Application recorded. Its task was ticked off too.")).toBeVisible();

  // Recorded once, with totals per batch and per block.
  const applied = page.getByRole("table").filter({ has: page.getByRole("columnheader", { name: "Where" }) });
  await expect(applied.getByRole("row").filter({ hasText: "Calcium nitrate" })).toHaveCount(1);
  await expect(applied).toContainText("planned step");
  await expect(applied).toContainText("Ring around each plant");
  const perBatch = page.getByRole("table").filter({ has: page.getByRole("columnheader", { name: "Batch" }) });
  await expect(perBatch.getByRole("row").filter({ hasText: "TOM-1" })).toContainText("31 · 0 · 0 kg");
  const perBlock = page.getByRole("table").filter({ has: page.getByRole("columnheader", { name: "Block", exact: true }) });
  await expect(perBlock.getByRole("row").filter({ hasText: "Block A" })).toContainText("2.3 · 0 · 0 kg"); // 0.465 kg N over 0.2 ha
  await expect(page.getByRole("link", { name: /^Record TOM-1 Feed: Nitrogen side-dress/ })).toHaveCount(0); // no longer due

  // The schedule shows it as applied, the task is done, and the buying list no longer counts it.
  await page.goto(`${base}/season`);
  await page.getByRole("link", { name: /TOM-1 · Tomato/ }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Feed: Nitrogen side-dress" })).toContainText(/applied \d+ \w+ \d{4}/);
  await expect(page.getByText(/Total: N 0.47 kg/)).toBeVisible();
  await page.goto(`${base}/tasks?show=done`);
  await expect(page.getByText("TOM-1: Feed: Nitrogen side-dress")).toBeVisible();
  await expect(page.getByText(/Applied 3 kg of Calcium nitrate/)).toBeVisible();

  // A whole-block application of a liquid, with the area typed in.
  await page.goto(`${base}/fertiliser`);
  await page.getByLabel("Applied to").selectOption({ label: "A whole block (not one batch)" });
  await page.getByLabel("Block", { exact: true }).selectOption({ label: "Block A" });
  await page.getByLabel("Product", { exact: true }).selectOption({ label: "Seaweed feed (2-1-4)" });
  await expect(page.getByLabel("Unit", { exact: true })).toHaveValue("L");
  await page.getByLabel("Amount applied (in total)").fill("500");
  await page.getByLabel("Unit", { exact: true }).selectOption("mL");
  await page.getByLabel("How").selectOption("foliar");
  await page.getByText(/Only part of the block\?/).click();
  await page.getByLabel("Area covered").fill("500");
  await expect(page.getByText(/10 L per hectare over 500 m² \(the area you entered\)/)).toBeVisible();
  await page.getByRole("button", { name: "Record application" }).click();
  await expect(page.getByText("Application recorded.", { exact: true })).toBeVisible();
  await expect(applied.getByRole("row")).toHaveCount(3); // heading + 2 entries

  // A product in a feeding plan can't be removed by accident.
  await page.goto(`${base}/fertiliser/products`);
  page.once("dialog", (d) => void d.accept());
  await page.getByRole("button", { name: "Remove Calcium nitrate" }).click();
  await expect(page.getByText(/is in the feeding plan of Tomato/)).toBeVisible();

  // CSV for the accountant or agronomist; reports show the block totals.
  const csv = await page.request.get(`${base}/reports/export?type=fertiliser`);
  expect(csv.status()).toBe(200);
  const text = await csv.text();
  expect(text).toContain("Date,Product,N %,P2O5 %,K2O %,Amount,Unit,Product kg,N kg");
  expect(text).toMatch(/Calcium nitrate,15\.5,0,0,3,kg,3,0\.465,0,0,150,spacing,200,kg,Side-dress \/ top-dress,TOM-1,Tomato,Block A,yes,Ring around each plant,Fert Owner/);
  expect(text).toMatch(/Seaweed feed,2,1,4,500,mL,0\.55,0\.011,0\.006,0\.022,500,entered,10,L,Foliar spray,,,Block A,no/);
  await page.goto(`${base}/reports`);
  await expect(page.getByRole("heading", { name: "Fertiliser applied by block" })).toBeVisible();

  // With records on them, these pages pass the accessibility scan and still fit a small phone.
  const pages = [`${base}/fertiliser`, `${base}/fertiliser/products`, cropUrl, batchUrl, `${base}/reports`, `${base}`];
  for (const url of pages) {
    await page.goto(url);
    await page.waitForLoadState("load");
    await expect(page).toHaveTitle(/Kyra/);
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${url}: ${v.id} — ${v.help}: ${v.nodes.map((n) => n.html.slice(0, 160)).join(" | ")}`)).toEqual([]);
  }
  await page.setViewportSize({ width: 360, height: 760 });
  for (const url of pages) {
    await page.goto(url);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${url} is wider than the phone`).toBeLessThanOrEqual(1);
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  // Removing a wrong entry.
  await page.goto(`${base}/fertiliser`);
  page.once("dialog", (d) => void d.accept());
  await page.getByRole("button", { name: /^Remove .* Seaweed feed/ }).click();
  await expect(applied.getByRole("row")).toHaveCount(2);
});

test("fertiliser: a worker records a planned step on a phone without signal; it is sent once", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const { farmId, base, cropUrl } = await seed(page, "Fert Phone Farm");
  await page.goto(`${base}/fertiliser/products`);
  await addProduct(page, "NPK 15-15-15", ["15", "15", "15"]);
  await expect(page.getByText("Product added.")).toBeVisible();
  await page.goto(cropUrl);
  await page.getByLabel("Step 3: Your product (optional)").selectOption({ label: "NPK 15-15-15" });
  await page.getByLabel("Step 3: Your rate").fill("30");
  await page.getByLabel("Step 3: Rate is in").selectOption("m2");
  await page.getByRole("button", { name: "Save feeding plan" }).click();
  await expect(page.getByText("Feeding plan saved.")).toBeVisible();

  // Invite a worker.
  await page.goto(`${base}/settings`);
  await page.getByLabel("Role", { exact: true }).selectOption("worker");
  await page.getByRole("button", { name: "Create invite link" }).click();
  const link = await page.getByLabel("Invite link").inputValue();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const w = await ctx.newPage();
  await w.goto(link);
  await w.getByRole("link", { name: "Create an account and join" }).click();
  await w.getByLabel("Your name").fill("Field Worker");
  await w.getByLabel("Email").fill(uniqueEmail("fw"));
  await w.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await w.getByLabel("Type the password again").fill(PASSWORD);
  await w.getByRole("button", { name: "Create account" }).click();
  await expect(w.getByRole("heading", { name: "Today", exact: true })).toBeVisible();

  // Workers see products but can't change them.
  await w.goto(`${base}/fertiliser/products`);
  await expect(w.getByRole("listitem").filter({ hasText: "NPK 15-15-15" })).toContainText("15-15-15");
  await expect(w.getByRole("heading", { name: "Add a product" })).toHaveCount(0);
  await expect(w.getByRole("button", { name: /Remove/ })).toHaveCount(0);

  // Field mode: the step is listed with the amount from the owner's rate (30 g/m² × 150 m²).
  await w.goto(`/farms/${farmId}/field`);
  await expect(w.getByRole("heading", { name: "Feeding due" })).toBeVisible();
  await expect(w.getByText("Apply: 4.5 kg of NPK 15-15-15 (30 g per m² × 150 m²)")).toBeVisible();
  await w.waitForFunction(() => navigator.serviceWorker?.controller !== null, null, { timeout: 15_000 });
  await w.waitForTimeout(1500);
  await ctx.setOffline(true);
  await w.reload();
  await expect(w.getByText(/^Offline/)).toBeVisible();
  await w.getByRole("button", { name: "Record what was applied" }).first().click();
  await expect(w.getByLabel("Amount (total)")).toHaveValue("4.5");
  await w.getByLabel("Amount (total)").fill("4");
  await w.getByRole("button", { name: "Save application" }).click();
  await expect(w.getByText("1 waiting to send")).toBeVisible();
  await w.getByRole("button", { name: "Today's work" }).click();
  await expect(w.getByText(/Apply: 4\.5 kg of NPK 15-15-15/)).toHaveCount(0); // not offered twice

  await ctx.setOffline(false);
  await w.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(w.getByText("everything sent")).toBeVisible({ timeout: 15_000 });
  await w.getByRole("button", { name: "Sync now" }).click();
  await w.waitForTimeout(500);

  await w.goto(`${base}/fertiliser`);
  const applied = w.getByRole("table").filter({ has: w.getByRole("columnheader", { name: "Where" }) });
  await expect(applied.getByRole("row").filter({ hasText: "NPK 15-15-15" })).toHaveCount(1);
  await expect(applied).toContainText("4 kg");
  await expect(applied).toContainText("Field Worker");
  await expect(w.getByRole("button", { name: /^Remove/ })).toHaveCount(0); // only owners and managers remove entries
  await ctx.close();
});
