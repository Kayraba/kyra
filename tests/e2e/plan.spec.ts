// A planting change carries through to the crew, and the guide is versioned — in a real browser.
import { expect, test, type Page } from "@playwright/test";
import { cell, createFarm, saveWorkbook, signUp, uniqueEmail } from "./helpers";

const farmDay = (offset: number) => {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date());
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};
const shown = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

async function twoBatches(page: Page) {
  await signUp(page, "Plan Owner", uniqueEmail("plan"));
  const farmId = await createFarm(page, "Plan Farm");
  const base = `/farms/${farmId}`;
  await page.goto(`${base}/crops/library/tomato`);
  await page.getByRole("button", { name: "Add Tomato to my farm" }).click();
  await expect(page.getByText(/Added from the crop library/)).toBeVisible();
  const cropUrl = page.url().split("?")[0]!;
  await page.goto(`${base}/workbook?sheet=blocks`);
  await cell(page, "block", 1, "Name").fill("Block A");
  await cell(page, "block", 2, "Name").fill("Block B");
  await page.getByRole("tab", { name: /^Planting batches/ }).click();
  for (const [i, code, block] of [[1, "TOM-1", "Block A"], [2, "TOM-2", "Block B"]] as const) {
    await cell(page, "batch", i, "Batch").fill(code);
    await cell(page, "batch", i, "Crop").fill("Tomato");
    await cell(page, "batch", i, "Block / field").fill(block);
    await cell(page, "batch", i, "Sown in nursery").fill(farmDay(-5));
    await cell(page, "batch", i, "Planted on").fill(farmDay(30));
    await cell(page, "batch", i, "Quantity").fill("100");
  }
  await saveWorkbook(page);
  // Turn both schedules into tasks.
  for (const code of ["TOM-1", "TOM-2"]) {
    await page.goto(`${base}/season`);
    await page.getByRole("link", { name: new RegExp(`${code} · Tomato`) }).click();
    await page.getByRole("button", { name: /Add \d+ upcoming steps? to tasks/ }).click();
    await expect(page.getByText(/tasks? added/)).toBeVisible();
  }
  return { base, cropUrl };
}

test("moving a batch shows a preview, then its open tasks follow — the other batch is untouched", async ({ page }) => {
  test.setTimeout(120_000);
  const { base } = await twoBatches(page);
  const transplant = (code: string) => page.getByRole("listitem").filter({ hasText: `${code}: Transplant into the field` });
  await page.goto(`${base}/tasks`);
  await expect(transplant("TOM-1")).toContainText(shown(farmDay(30)));

  // Batch editor: move the transplant date seven days.
  await page.goto(`${base}/season`);
  await page.getByRole("link", { name: /TOM-1 · Tomato/ }).click();
  await page.getByText("Edit this batch").click();
  await page.getByLabel("Planted / sown in field").fill(farmDay(37));
  await page.getByRole("button", { name: /^Save/ }).click();
  const dialog = page.getByRole("dialog", { name: "Check what this change does" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Batch TOM-1");
  await expect(dialog.getByRole("listitem").filter({ hasText: "TOM-1: Transplant into the field" })).toContainText(shown(farmDay(37)));
  await expect(dialog).not.toContainText("TOM-2");
  // Cancelling saves nothing.
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await page.goto(`${base}/tasks`);
  await expect(transplant("TOM-1")).toContainText(shown(farmDay(30)));

  // Do it again and confirm.
  await page.goto(`${base}/season`);
  await page.getByRole("link", { name: /TOM-1 · Tomato/ }).click();
  await page.getByText("Edit this batch").click();
  await page.getByLabel("Planted / sown in field").fill(farmDay(37));
  await page.getByRole("button", { name: /^Save/ }).click();
  await page.getByRole("dialog", { name: "Check what this change does" }).getByRole("button", { name: "Confirm and save" }).click();
  await expect(page.getByText(/Saved\. \d+ tasks? moved with the batch\./)).toBeVisible();
  await page.goto(`${base}/tasks`);
  await expect(transplant("TOM-1")).toHaveCount(1);
  await expect(transplant("TOM-1")).toContainText(shown(farmDay(37)));
  await expect(transplant("TOM-2")).toContainText(shown(farmDay(30)));

  // The workbook uses the same preview. A task moved by hand stays where it was put.
  await transplant("TOM-2").getByLabel(/Move .* to date/).fill(farmDay(33));
  await expect(transplant("TOM-2")).toContainText(shown(farmDay(33)));
  await page.goto(`${base}/workbook?sheet=plantings`);
  await expect(cell(page, "batch", 1, "Batch")).toHaveValue("TOM-2"); // sorted by planting date: TOM-2 is first now
  await cell(page, "batch", 1, "Planted on").fill(farmDay(40));
  await page.getByRole("button", { name: "Save changes" }).click();
  const d2 = page.getByRole("dialog", { name: "Check what this change does" });
  await expect(d2.getByRole("listitem").filter({ hasText: "TOM-2: Transplant into the field" })).toContainText("moved by hand");
  await d2.getByRole("button", { name: "Confirm and save" }).click();
  await expect(page.getByText(/^Saved\./)).toBeVisible();
  await page.goto(`${base}/tasks`);
  await expect(transplant("TOM-2")).toContainText(shown(farmDay(33)));
});

test("guide: draft, publish, a new version, and a stage confirmed in the field", async ({ page }) => {
  test.setTimeout(120_000);
  const { base, cropUrl } = await twoBatches(page);
  // The library guide is a starting point, marked as not reviewed.
  await page.goto(cropUrl);
  await expect(page.getByText("From the crop library — not reviewed by the owner yet.")).toBeVisible();
  const first = page.getByLabel("What to do").first();
  await first.fill("Keep the trays under shade cloth until the first true leaves.");
  await page.getByLabel("Where this comes from").first().selectOption("tested_here");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText(/Draft saved/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Draft of version 2/)).toBeVisible();
  // Today still shows the published text, not the draft.
  await page.goto(base);
  await page.getByText(/^Stage:/).first().click();
  await expect(page.getByText("Keep the trays under shade cloth until the first true leaves.")).toHaveCount(0);
  await page.goto(cropUrl);
  await page.getByRole("button", { name: "Publish version 2" }).click();
  await expect(page.getByText("Version 2 published. Workers now see it.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Version 2 in use")).toBeVisible();
  await expect(page.getByText("Earlier versions (1)")).toBeVisible();

  // On the batch: the calendar's estimate, then what the owner saw.
  await page.goto(`${base}/season`);
  await page.getByRole("link", { name: /TOM-1 · Tomato/ }).click();
  await expect(page.getByText(/Crop guide · version 2/)).toBeVisible();
  await expect(page.getByText(/Estimated from the calendar/)).toBeVisible();
  await page.getByLabel("Stage you saw").selectOption({ index: 1 });
  await page.getByLabel("What you saw").fill("True leaves on nearly every seedling");
  await page.getByRole("button", { name: "Confirm stage" }).click();
  await expect(page.getByText(/confirmed in the field by Plan Owner/)).toBeVisible();
  await expect(page.getByText(/The calendar alone would say:/)).toBeVisible();
  await page.getByRole("button", { name: "Go back to the calendar estimate" }).click();
  await expect(page.getByText(/Estimated from the calendar/)).toBeVisible();
});

test("phone: work ticked off offline is not applied when the task changed meanwhile — the conflict is shown", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await signUp(page, "Conflict Owner", uniqueEmail("conf"));
  const farmId = await createFarm(page, "Conflict Farm");
  await page.goto(`/farms/${farmId}/tasks`);
  await page.getByLabel("What needs doing?").fill("Spray-free weeding in Block A");
  await page.getByRole("button", { name: "Add task" }).click();
  await expect(page.getByText("Task added.")).toBeVisible();

  // The same person's phone downloads the plan, then loses signal.
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: await page.context().storageState() });
  const phone = await ctx.newPage();
  await phone.goto(`/farms/${farmId}/field`);
  await expect(phone.getByText("Spray-free weeding in Block A")).toBeVisible();
  await phone.waitForFunction(() => navigator.serviceWorker?.controller !== null, null, { timeout: 15_000 });
  await phone.waitForTimeout(1500);
  await ctx.setOffline(true);

  // Meanwhile the task is moved to another day at the office.
  await page.goto(`/farms/${farmId}/tasks`);
  await page.getByLabel(/Move .* to date/).fill(farmDay(3));
  await expect(page.getByRole("listitem").filter({ hasText: "Spray-free weeding" })).toContainText(shown(farmDay(3)));

  await phone.getByRole("button", { name: "Mark done" }).click();
  await expect(phone.getByText("1 waiting to send")).toBeVisible();
  await ctx.setOffline(false);
  await phone.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(phone.getByText(/was changed after your phone last updated — it is now due/)).toBeVisible({ timeout: 15_000 });
  // Nothing was ticked off behind the owner's back.
  await page.goto(`/farms/${farmId}/tasks`);
  await expect(page.getByRole("listitem").filter({ hasText: "Spray-free weeding" })).toBeVisible();
  // The phone has the new plan now; ticking it again goes through.
  await phone.getByRole("button", { name: "Discard" }).click();
  await phone.getByRole("button", { name: "Mark done" }).click();
  await expect(phone.getByText("everything sent")).toBeVisible({ timeout: 15_000 });
  await page.goto(`/farms/${farmId}/tasks?show=done`);
  await expect(page.getByText("Spray-free weeding in Block A")).toBeVisible();
  await ctx.close();
});
