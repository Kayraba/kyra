import { expect, test } from "@playwright/test";
import { createFarm, signUp, uniqueEmail } from "./helpers";

test("seed lots, week board with undo, crop map with Find beds, climate record, field-log search", async ({ page }) => {
  test.setTimeout(150_000);
  await signUp(page, "Sixteen Owner", uniqueEmail("v16"));
  const farmId = await createFarm(page, "Sixteen Farm");
  const base = `/farms/${farmId}`;

  // A library crop from the new set, found with the search box.
  await page.goto(`${base}/crops/library?q=carrot`);
  await expect(page.getByText(/^1 of \d+ crops/)).toBeVisible();
  await page.getByRole("link", { name: /Carrot/ }).first().click();
  await page.getByRole("button", { name: "Add Carrot to my farm" }).click();
  await expect(page.getByText(/Added from the crop library/)).toBeVisible();

  // Two blocks, three carrot successions in Block A.
  await page.goto(`${base}/workbook?sheet=blocks`);
  await page.getByLabel("block row 1, Name", { exact: true }).fill("Block A");
  await page.getByLabel("block row 1, Area", { exact: true }).fill("100");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText(/^Saved\./)).toBeVisible();
  await page.goto(`${base}/season`);
  await page.getByLabel("Block (optional)").selectOption({ label: "Block A" });
  await page.getByRole("button", { name: "Preview" }).click();
  await page.getByRole("button", { name: "Create 3 planned batches" }).click();
  await expect(page.getByText(/Added 3 planned batches/)).toBeVisible();
  await page.reload();
  // Grouped by crop, with succession numbers.
  await expect(page.getByText("3 plantings", { exact: false }).first()).toBeVisible();
  await expect(page.getByTitle("Succession 2 of 3")).toBeVisible();

  // Seed inventory: add a lot, adjust it, see the ledger.
  await page.goto(`${base}/seeds`);
  await expect(page.getByRole("heading", { name: "No seed lots yet" })).toBeVisible();
  await page.getByLabel("Crop").selectOption({ label: "Carrot" });
  await page.getByLabel("Supplier").fill("Test Seeds");
  await page.getByLabel("Lot number").fill("C-100");
  await page.getByLabel("Quantity received").fill("20000");
  await page.getByRole("button", { name: "Add lot" }).click();
  await expect(page.getByText("Lot added to the seed inventory.")).toBeVisible();
  await page.getByText("Test Seeds · #C-100", { exact: true }).click();
  await page.getByRole("button", { name: /Adjust stock/ }).click();
  await page.getByLabel(/^Amount/).fill("500");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Stock adjusted. Balance: 20500.")).toBeVisible();
  await expect(page.getByText("2 movements · balance 20,500 seeds")).toBeVisible();

  // Schedule tasks for the first batch; tick "sow" on the week board; seeds leave the lot; Undo puts them back.
  await page.goto(`${base}/season`);
  await page.getByRole("link", { name: /CAR-\d\d-01 · Carrot/ }).click();
  await page.getByRole("button", { name: /Add \d+ upcoming steps? to tasks/ }).click();
  await expect(page.getByText(/tasks? added/)).toBeVisible();
  await page.goto(`${base}/tasks?show=board`);
  await expect(page.getByRole("link", { name: "Week board" })).toHaveAttribute("aria-current", "page");
  // The first sowing is today, so its task is on this week's board.
  const sow = page.getByRole("button", { name: /^Mark “CAR-\d\d-01: Sow directly in the field” done/ });
  // Give the job a time: the day's total and the week's total add it up.
  await page.getByLabel(/^Time needed for “CAR-\d\d-01: Sow directly/).selectOption("45");
  await expect(page.getByText("Time saved.").or(page.getByText("0h45 estimated"))).toBeVisible();
  await expect(page.getByText("0h45 estimated")).toBeVisible();
  await sow.click();
  await expect(page.getByText(/seeds taken from stock/)).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(sow).toBeVisible();
  await page.goto(`${base}/seeds`);
  await page.getByText("Test Seeds · #C-100", { exact: true }).click();
  await expect(page.getByText("2 movements · balance 20,500 seeds")).toBeVisible();

  // Crop map: divide the block, let the helper place the three plantings.
  await page.goto(`${base}/crop-map`);
  await page.getByLabel("Beds in Block A").fill("4");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Beds saved.")).toBeVisible();
  await page.getByRole("button", { name: /Find beds for 3 plantings/ }).click();
  await expect(page.getByText(/Suggestion: 3 plantings placed/)).toBeVisible();
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByText("3 plantings placed on beds.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Not on a bed (0)" })).toBeVisible();
  await expect(page.getByText("3 of 3 plantings on beds")).toBeVisible();

  // Climate: needs a location, then loads once.
  await page.goto(`${base}/settings`);
  await page.getByLabel("Latitude").fill("41.0");
  await page.getByLabel("Longitude").fill("38.5");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.goto(`${base}/weather`);
  await page.getByRole("button", { name: "Load last year's temperatures" }).click();
  await expect(page.getByText("Climate record updated.")).toBeVisible();
  await expect(page.getByRole("heading", { name: /Frost window/ })).toBeVisible();
  await expect(page.getByRole("rowheader", { name: /Carrot/ })).toBeVisible();

  // Field log: a titled note, found again by search.
  await page.goto(`${base}/log`);
  await page.getByLabel("Title (optional)").fill("Flea beetles on the rocket");
  await page.getByLabel("What did you see or do?").fill("Holes on the youngest leaves.");
  await page.getByRole("button", { name: "Save note" }).click();
  await expect(page.getByText("Saved to the field log.")).toBeVisible();
  await page.getByLabel("Search the log").fill("beetles");
  await page.getByRole("button", { name: "Filter" }).click();
  await expect(page.getByText("1 note found.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Flea beetles on the rocket" })).toBeVisible();
});
