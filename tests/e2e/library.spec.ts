import { expect, test } from "@playwright/test";
import { createFarm, signUp, uniqueEmail } from "./helpers";

test("crop library to farm crop with profile and feeding plan, successions, schedule tasks, dashboard and seeds", async ({ page }) => {
  await signUp(page, "Library Owner", uniqueEmail("lib"));
  const farmId = await createFarm(page, "Library Farm");
  const base = `/farms/${farmId}`;

  // Starts empty; library is offered, nothing added automatically.
  await page.goto(`${base}/crops`);
  await expect(page.getByRole("heading", { name: "No crops yet" })).toBeVisible();
  await page.getByRole("link", { name: "Choose from the crop library" }).click();
  for (const name of ["Cucumber", "Habanero pepper", "Tomato", "African eggplant", "Aubergine", "Okra", "Lettuce"]) await expect(page.getByRole("link", { name: new RegExp(name) }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Crop charts" })).toBeVisible();

  // Infographic profile and add to farm.
  await page.getByRole("link", { name: /Habanero pepper/ }).first().click();
  await expect(page.getByRole("heading", { name: "Key factors" })).toBeVisible();
  await expect(page.getByText("Capsicum chinense").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Feeding plan, nursery to harvest" })).toBeVisible();
  await page.getByRole("button", { name: "Add Habanero pepper to my farm" }).click();
  await expect(page.getByText(/Added from the crop library/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Feeding plan" , exact: true })).toBeVisible();
  await expect(page.getByLabel("Step 1: What to feed")).toHaveValue("Diluted balanced liquid feed");

  // Edit the farm's copy of the feeding plan.
  await page.getByRole("button", { name: "Add step" }).click();
  await page.getByLabel("Step 5: Day from sowing").fill("150");
  await page.getByLabel("Step 5: What to feed").fill("Compost tea");
  await page.getByRole("button", { name: "Save feeding plan" }).click();
  await expect(page.getByText("Feeding plan saved.")).toBeVisible();

  // Add a block, then plan 3 successions.
  await page.goto(`${base}/workbook?sheet=blocks`);
  await page.getByLabel("block row 1, Name", { exact: true }).fill("Block A");
  await page.getByLabel("block row 1, Area", { exact: true }).fill("100");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText(/^Saved\./)).toBeVisible();
  await page.goto(`${base}/season`);
  await expect(page.getByRole("heading", { name: /Nothing planned/ })).toBeVisible();
  await page.getByLabel("Block (optional)").selectOption({ label: "Block A" });
  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page.getByText(/250 plants each \(block area and spacing\)/)).toBeVisible();
  await page.getByRole("button", { name: "Create 3 planned batches" }).click();
  await expect(page.getByText(/Added 3 planned batches: HAB-\d\d-01, HAB-\d\d-02, HAB-\d\d-03/)).toBeVisible();
  await page.reload();
  await expect(page.getByRole("link", { name: /HAB-\d\d-01 · Habanero pepper/ })).toBeVisible();

  // Batch schedule → tasks, once.
  await page.getByRole("link", { name: /HAB-\d\d-02 · Habanero pepper/ }).click();
  await expect(page.getByRole("heading", { name: "Schedule: nursery to harvest" })).toBeVisible();
  await expect(page.getByText("Sow in the nursery")).toBeVisible();
  await expect(page.getByText("Transplant into the field")).toBeVisible();
  await page.getByRole("button", { name: /Add \d+ upcoming steps? to tasks/ }).click();
  await expect(page.getByText(/tasks? added/)).toBeVisible();
  await expect(page.getByRole("button", { name: "All upcoming steps are tasks" })).toBeVisible();

  // Week view and moving a task.
  await page.goto(`${base}/tasks?show=week`);
  await expect(page.getByRole("link", { name: "By day (2 weeks)" })).toHaveAttribute("aria-current", "page");

  // Seeds and dashboard.
  await page.goto(`${base}/seeds`);
  const row = page.getByRole("row", { name: /Habanero pepper/ });
  await expect(row).toContainText("750"); // 3 × 250 plants
  await expect(row).toContainText(Math.ceil((750 / 0.7) * 1.15).toLocaleString("en-GB"));
  await row.getByLabel(/Seed status/).selectOption("ordered");
  await expect(row.getByLabel(/Seed status/)).toBeEnabled(); // it is disabled while saving
  await page.reload();
  await expect(page.getByRole("row", { name: /Habanero pepper/ }).getByLabel(/Seed status/)).toHaveValue("ordered");
  await page.goto(`${base}/dashboard`);
  await expect(page.getByRole("heading", { name: "Crop distribution" })).toBeVisible();
  await expect(page.getByText("3 plantings")).toBeVisible();
  await expect(page.getByRole("heading", { name: /Workload/ })).toBeVisible();
  await expect(page.getByText(/sample data only/)).toHaveCount(0); // no demo banner in the real app
});
