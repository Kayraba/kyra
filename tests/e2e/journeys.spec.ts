import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { cell, createFarm, PASSWORD, saveWorkbook, signIn, signUp, uniqueEmail } from "./helpers";

async function pasteInto(page: Page, target: ReturnType<Page["getByLabel"]>, text: string) {
  await target.click();
  await target.evaluate((el, t) => {
    const dt = new DataTransfer();
    dt.setData("text/plain", t);
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, text);
}

test("a new account starts empty and the first steps are explained", async ({ page }) => {
  const email = uniqueEmail("empty");
  // Sign-up is reachable from the front page.
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Create account" }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in" }).first()).toBeVisible();
  await signUp(page, "Empty Tester", email);

  await expect(page.getByText(/Your account is ready/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Create your first farm" })).toBeVisible();

  const farmId = await createFarm(page, "Fresh Farm");
  // Getting-started checklist: only "create farm" is done.
  await expect(page.getByRole("heading", { name: "Getting started" })).toBeVisible();
  await expect(page.getByText("1 of 6 done")).toBeVisible();
  await expect(page.getByText("Nothing due today.")).toBeVisible();
  await expect(page.getByText("No active planting batches yet.")).toBeVisible();

  // Workbook: all three sheets empty (no sample crops).
  await page.getByRole("link", { name: "Start" }).click();
  await expect(page).toHaveURL(new RegExp(`/farms/${farmId}/workbook\\?sheet=blocks`));
  for (const tab of ["Crops", "Planting batches", "Blocks & fields"]) {
    await expect(page.getByRole("tab", { name: new RegExp(`^${tab}\\s*0`) })).toBeVisible();
  }
  await page.getByRole("link", { name: /Crops & library/ }).click();
  await expect(page.getByRole("heading", { name: "No crops yet" })).toBeVisible();
  await page.getByRole("link", { name: /^Tasks/ }).click();
  await expect(page.getByRole("heading", { name: "No open tasks" })).toBeVisible();
  await page.getByRole("link", { name: /Harvests/ }).first().click();
  await expect(page.getByText("No harvests recorded yet.")).toBeVisible();
});

test("workbook: multi-row editing, Excel paste, save, reload, independent batches, sign out and back in on a second browser", async ({ page, browser }) => {
  const email = uniqueEmail("owner");
  await signUp(page, "Owner Person", email);
  const farmId = await createFarm(page, "Hillside");

  // --- Blocks: type two rows ---
  await page.goto(`/farms/${farmId}/workbook?sheet=blocks`);
  await cell(page, "block", 1, "Name").fill("North field");
  await cell(page, "block", 1, "Area").fill("2.5");
  await cell(page, "block", 1, "Area unit").selectOption("ha");
  await cell(page, "block", 2, "Name").fill("Greenhouse 2");
  await cell(page, "block", 2, "Type").fill("greenhouse");

  // --- Crops: paste rows copied from Excel (with a heading row) ---
  await page.getByRole("tab", { name: /^Crops/ }).click();
  const excel = [
    "Crop\tVariety\tFamily\tDays to harvest\tPlant spacing (cm)\tRow spacing (cm)\tDefault watering\tNotes",
    "Tomato\tRoma\tSolanaceae\t75\t45\t90\tDrip twice a week\t",
    "Hazelnut\tTombul\tBetulaceae\t\t500\t500\t\t\"Old orchard,\nplanted by grandfather\"",
  ].join("\r\n");
  await pasteInto(page, cell(page, "crop", 1, "Crop"), excel);
  await expect(page.getByText(/Pasted 2 rows \(columns matched by heading\)/)).toBeVisible();
  await expect(cell(page, "crop", 2, "Notes")).toHaveValue("Old orchard,planted by grandfather");
  await expect(cell(page, "crop", 1, "Variety")).toHaveValue("Roma");
  await expect(cell(page, "crop", 2, "Crop")).toHaveValue("Hazelnut");

  // --- Batches: two batches of the same crop with different values, referring to unsaved crops/blocks ---
  await page.getByRole("tab", { name: /^Planting batches/ }).click();
  await cell(page, "batch", 1, "Batch").fill("TOM-01");
  await cell(page, "batch", 1, "Crop").fill("Tomato — Roma");
  await cell(page, "batch", 1, "Block / field").fill("North field");
  await cell(page, "batch", 1, "Planted on").fill("01/03/2026");
  await cell(page, "batch", 1, "Quantity").fill("400");
  await cell(page, "batch", 1, "Unit").fill("plants");
  await cell(page, "batch", 1, "Status").selectOption("growing");

  await cell(page, "batch", 2, "Batch").fill("TOM-02");
  await cell(page, "batch", 2, "Crop").fill("Tomato (Roma)");
  await cell(page, "batch", 2, "Block / field").fill("Greenhouse 2");
  await cell(page, "batch", 2, "Planted on").fill("2026-04-15");
  await cell(page, "batch", 2, "Plant spacing (cm)").fill("35");
  await cell(page, "batch", 2, "Watering for this batch").fill("Mist every morning");
  await cell(page, "batch", 2, "Notes").fill("Under shade cloth");
  await cell(page, "batch", 2, "Status").selectOption("growing");

  // A mistake blocks the whole save and is shown on the cell.
  await cell(page, "batch", 3, "Batch").fill("BAD-1");
  await cell(page, "batch", 3, "Crop").fill("Banana");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText(/row has a problem/)).toBeVisible();
  await expect(cell(page, "batch", 3, "Crop")).toHaveAttribute("aria-invalid", "true");
  await page.getByRole("button", { name: "Remove row 3" }).click();

  await expect(page.getByText(/5 unsaved changes|6 unsaved changes/)).toBeVisible();
  await saveWorkbook(page);

  // --- Reload: everything persisted; blanks on TOM-01 were filled from the crop defaults ---
  await page.reload();
  await page.getByRole("tab", { name: /^Planting batches/ }).click();
  const row = (code: string) => page.locator(`tr[data-row="${code}"]`);
  await expect(row("TOM-01").getByLabel(/Planted on/)).toHaveValue("2026-03-01");
  await expect(row("TOM-01").getByLabel(/Plant spacing/)).toHaveValue("45");
  await expect(row("TOM-01").getByLabel(/Watering/)).toHaveValue("Drip twice a week");
  await expect(row("TOM-01").getByLabel(/Block \/ field/)).toHaveValue("North field");
  await expect(row("TOM-02").getByLabel(/Planted on/)).toHaveValue("2026-04-15");
  await expect(row("TOM-02").getByLabel(/Plant spacing/)).toHaveValue("35");
  await expect(row("TOM-02").getByLabel(/Row spacing/)).toHaveValue("90");
  await expect(row("TOM-02").getByLabel(/Watering/)).toHaveValue("Mist every morning");
  await expect(row("TOM-02").getByLabel(/Block \/ field/)).toHaveValue("Greenhouse 2");

  // Edit only TOM-02; TOM-01 must stay as it was.
  await row("TOM-02").getByLabel(/Plant spacing/).fill("30");
  await row("TOM-02").getByLabel(/Notes/).fill("Shade cloth removed");
  await saveWorkbook(page);
  await page.reload();
  await page.getByRole("tab", { name: /^Planting batches/ }).click();
  await expect(row("TOM-02").getByLabel(/Plant spacing/)).toHaveValue("30");
  await expect(row("TOM-02").getByLabel(/Notes/)).toHaveValue("Shade cloth removed");
  await expect(row("TOM-01").getByLabel(/Plant spacing/)).toHaveValue("45");
  await expect(row("TOM-01").getByLabel(/Notes/)).toHaveValue("");

  // --- Sign out, then sign in from a completely separate browser session ---
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByText("You're signed out. Your records are saved.")).toBeVisible();
  await page.goto(`/farms/${farmId}/workbook`);
  await expect(page).toHaveURL(/\/signin/); // records are not visible when signed out

  const ctx2 = await browser.newContext();
  const page2 = await ctx2.newPage();
  await signIn(page2, email);
  await page2.getByRole("link", { name: /Hillside/ }).click();
  await page2.getByRole("link", { name: /Workbook/ }).click();
  await expect(page2.getByRole("tab", { name: /^Crops\s*2/ })).toBeVisible();
  await page2.getByRole("tab", { name: /^Planting batches/ }).click();
  await expect(page2.locator('tr[data-row="TOM-02"]').getByLabel(/Watering/)).toHaveValue("Mist every morning");
  await expect(page2.locator('tr[data-row="TOM-01"]').getByLabel(/Planted on/)).toHaveValue("2026-03-01");
  await ctx2.close();

  // Wrong password is refused.
  await page.goto("/signin");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("not the password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText(/don.t match an account/)).toBeVisible();
});

test("owner's stage guide reaches a worker on the Today page; worker can ask the owner", async ({ page, browser }) => {
  const ownerEmail = uniqueEmail("guide-owner");
  await signUp(page, "Farm Owner", ownerEmail);
  const farmId = await createFarm(page, "Guide Farm");
  await page.goto(`/farms/${farmId}/workbook?sheet=crops`);
  await cell(page, "crop", 1, "Crop").fill("Olive");
  await cell(page, "crop", 1, "Variety").fill("Gemlik");
  await page.getByRole("tab", { name: /^Planting batches/ }).click();
  const today = new Date().toISOString().slice(0, 10);
  await cell(page, "batch", 1, "Batch").fill("OLV-01");
  await cell(page, "batch", 1, "Crop").fill("Olive — Gemlik");
  await cell(page, "batch", 1, "Planted on").fill(today);
  await cell(page, "batch", 1, "Status").selectOption("growing");
  await saveWorkbook(page);

  await page.getByRole("link", { name: /Crops & library/ }).click();
  await page.getByRole("link", { name: /Olive/ }).click();
  await expect(page.getByText("No stages yet.")).toBeVisible();
  await page.getByRole("button", { name: "+ Add stage" }).click();
  await page.getByLabel("Stage name").fill("Establishment");
  await page.getByLabel("Starts on day").fill("0");
  await page.getByLabel("What to do").fill("Water each sapling with 10 litres on Mondays and Thursdays.");
  await page.getByLabel("What workers should check").fill("Stakes are tight; no bark damage.");
  await page.getByLabel("When to ask you").fill("Leaves turn yellow or drop.");
  // Saved as a draft first: workers don't see it until the owner publishes.
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText(/Draft saved/)).toBeVisible();
  await page.getByRole("button", { name: "Publish version 1" }).click();
  await expect(page.getByText("Version 1 published. Workers now see it.")).toBeVisible();

  // Invite a worker.
  await page.getByRole("link", { name: /Team & settings/ }).click();
  await page.getByLabel("Role", { exact: true }).selectOption("worker");
  await page.getByRole("button", { name: "Create invite link" }).click();
  const link = await page.getByLabel("Invite link").inputValue();
  expect(link).toContain("/invite/");

  const wctx = await browser.newContext();
  const w = await wctx.newPage();
  await w.goto(link);
  await w.getByRole("link", { name: "Create an account and join" }).click();
  await w.getByLabel("Your name").fill("Field Worker");
  await w.getByLabel("Email").fill(uniqueEmail("worker"));
  await w.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await w.getByLabel("Type the password again").fill(PASSWORD);
  await w.getByRole("button", { name: "Create account" }).click();

  await expect(w.getByRole("heading", { name: "Today", exact: true })).toBeVisible();
  await expect(w.getByText("Stage: Establishment")).toBeVisible();
  await expect(w.getByText("Water each sapling with 10 litres on Mondays and Thursdays.")).toBeVisible();
  await expect(w.getByText("Leaves turn yellow or drop.")).toBeVisible();
  await expect(w.getByRole("heading", { name: "Getting started" })).toHaveCount(0); // checklist is for editors

  // Worker cannot edit the workbook.
  await w.getByRole("link", { name: /Workbook/ }).click();
  await expect(w.getByText("Only owners and managers can change it.")).toBeVisible();
  await expect(w.getByRole("button", { name: "Save changes" })).toHaveCount(0);

  // Worker asks the owner a question.
  await w.getByRole("link", { name: /Field log/ }).click();
  await w.getByLabel("Type").selectOption("question");
  await w.getByLabel("What did you see or do?").fill("Some leaves are yellow on row 4 — what should we do?");
  await w.getByRole("button", { name: "Save note" }).click();
  await expect(w.getByText("Saved to the field log.")).toBeVisible();
  await wctx.close();

  await page.goto(`/farms/${farmId}`);
  await expect(page.getByRole("heading", { name: "Questions for the owner" })).toBeVisible();
  await expect(page.getByText("Some leaves are yellow on row 4 — what should we do?")).toBeVisible();
});

test("Excel export, then import for review before saving", async ({ page }, testInfo) => {
  await signUp(page, "Import Tester", uniqueEmail("import"));
  const farmId = await createFarm(page, "Import Farm");
  await page.goto(`/farms/${farmId}/workbook?sheet=crops`);
  await cell(page, "crop", 1, "Crop").fill("Wheat");
  await saveWorkbook(page);

  // Export is a real .xlsx file.
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download Excel" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^kyra-Import-Farm-\d{4}-\d{2}-\d{2}\.xlsx$/);
  const xlsx = testInfo.outputPath("export.xlsx");
  await download.saveAs(xlsx);
  expect(fs.readFileSync(xlsx).subarray(0, 2).toString()).toBe("PK");

  // Re-importing the unchanged export: nothing new.
  await page.locator('input[type="file"]').setInputFiles(xlsx);
  await expect(page.getByText(/nothing is saved yet/)).toBeVisible();
  await expect(page.getByText("Crops: 0 new, 0 changed, 1 unchanged")).toBeVisible();

  // Importing a CSV: rows appear for review and are only saved on Save.
  const csv = testInfo.outputPath("crops.csv");
  fs.writeFileSync(csv, "Crop,Variety,Days to harvest\nPepper,Sivri,80\nWheat,,120\n");
  await page.locator('input[type="file"]').setInputFiles(csv);
  await expect(page.getByText("Crops: 1 new, 1 changed, 0 unchanged")).toBeVisible();
  await page.reload(); // not saved yet → gone after reload
  await expect(page.getByRole("tab", { name: /^Crops\s*1/ })).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles(csv);
  await saveWorkbook(page);
  await page.reload();
  await expect(page.getByRole("tab", { name: /^Crops\s*2/ })).toBeVisible();
  await expect(page.locator('tr[data-row="Wheat"]').getByLabel(/Days to harvest/)).toHaveValue("120");
  void path;
});

test("tasks and harvests: assign, complete, record once", async ({ page }) => {
  await signUp(page, "Task Tester", uniqueEmail("tasks"));
  const farmId = await createFarm(page, "Task Farm");
  await page.goto(`/farms/${farmId}/workbook?sheet=crops`);
  await cell(page, "crop", 1, "Crop").fill("Potato");
  await page.getByRole("tab", { name: /^Planting batches/ }).click();
  await cell(page, "batch", 1, "Batch").fill("POT-1");
  await cell(page, "batch", 1, "Crop").fill("Potato");
  await saveWorkbook(page);

  await page.getByRole("link", { name: /^Tasks/ }).click();
  await page.getByLabel("What needs doing?").fill("Check irrigation pump");
  await page.getByRole("button", { name: "Add task" }).click();
  await expect(page.getByText("Task added.")).toBeVisible();
  await page.getByRole("link", { name: /Today/ }).first().click();
  await expect(page).toHaveURL(new RegExp(`/farms/${farmId}$`));
  await page.waitForLoadState("networkidle"); // the page may still be streaming in; a click before then can be lost
  await page.getByRole("button", { name: "Mark “Check irrigation pump” done" }).click();
  await page.getByLabel("Note (optional)").fill("Pressure OK");
  await page.getByRole("button", { name: "Mark done" }).click();
  await expect(page.getByText("Nothing due today.")).toBeVisible();

  await page.getByRole("link", { name: /Harvests/ }).first().click();
  await page.getByLabel("Quantity").fill("125.5");
  await page.getByLabel("Unit").fill("kg");
  await page.getByRole("button", { name: "Record harvest" }).click();
  await expect(page.getByText("Harvest recorded.")).toBeVisible();
  await expect(page.getByRole("cell", { name: "125.5 kg" }).first()).toBeVisible();
});
