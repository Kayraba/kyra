// Empty pages hide problems: wide tables, faint text and crowded rows only show up with records.
// This test signs in to the sample farm (seeded by playwright.config.ts) and checks every page.
import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const FARM = /\/farms\/[0-9a-f-]{36}/;

async function signInToSample(page: Page, email: string) {
  await page.goto("/signin");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("demo-farm-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/farms/);
  if (!FARM.test(page.url())) await page.getByRole("link", { name: /Demo Farm/ }).first().click();
  await expect(page).toHaveURL(FARM);
  return FARM.exec(page.url())![0];
}

async function pagesOf(page: Page, base: string) {
  await page.goto(`${base}/season`);
  const batch = await page.locator(`a[href^="${base}/batches/"]`).first().getAttribute("href");
  await page.goto(`${base}/crops`);
  const crop = await page.locator(`a[href^="${base}/crops/"]:not([href*="library"])`).first().getAttribute("href");
  expect(batch && crop).toBeTruthy();
  const farm = ["", "/field", "/tasks", "/tasks?show=week", "/tasks?show=board", "/crop-map", "/seeds", "/tasks?show=done", "/log", "/fertiliser", "/fertiliser/products", "/weather", "/dashboard", "/season", "/workbook", "/workbook?sheet=plantings", "/planning", "/map", "/crops", "/crops/library", "/crops/library/tomato", "/seeds", "/harvests", "/money", "/reports", "/assistant", "/settings"];
  return [...farm.map((p) => base + p), batch!, crop!, "/farms", "/account"];
}

for (const [who, email] of [["owner", "demo@kyra.demo"], ["worker", "worker@kyra.demo"]] as const) {
  test(`a farm full of records, as ${who}: every page passes the accessibility scan and fits a small phone`, async ({ page, browser }) => {
    test.skip(!!process.env.E2E_DATABASE_URL, "the sample farm is only added to the built-in database");
    test.setTimeout(300_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(`${page.url()}: ${e.message}`));
    const base = await signInToSample(page, email);
    const paths = (await pagesOf(page, base)).filter((p) => who === "owner" || !p.endsWith("/money")); // workers have no money page
    const problems: string[] = [];
    for (const path of paths) {
      await page.goto(path);
      await page.waitForLoadState("load");
      await expect(page).toHaveTitle(/Kyra/);
      // A page that failed on the server shows the error screen — which is itself accessible, so check for it by name.
      if (await page.getByRole("heading", { name: /went wrong/i }).count()) problems.push(`${path.replace(base, "")}: the page failed to load`);
      const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      for (const v of r.violations.filter((x) => x.impact === "serious" || x.impact === "critical")) problems.push(`${path.replace(base, "")}: ${v.id} — ${v.nodes.slice(0, 3).map((n) => n.html.slice(0, 140)).join(" | ")}`);
    }
    const phone = await browser.newContext({ viewport: { width: 360, height: 760 }, isMobile: true, hasTouch: true, storageState: await page.context().storageState() });
    const small = await phone.newPage();
    small.on("pageerror", (e) => errors.push(`phone ${small.url()}: ${e.message}`));
    for (const path of paths) {
      await small.goto(path);
      await small.waitForLoadState("load");
      const overflow = await small.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (overflow > 1) problems.push(`${path.replace(base, "")}: ${overflow}px wider than a 360px phone`);
    }
    await phone.close();
    expect(problems).toEqual([]);
    expect(errors).toEqual([]);
  });
}
