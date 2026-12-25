import { expect, test } from "@playwright/test";
import zlib from "node:zlib";
import { createFarm, signUp, uniqueEmail } from "./helpers";

/** A small, valid PNG (solid green, 60×80) so the test needs no fixture file. */
function png(w = 60, h = 80): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Buffer) => {
    let c = 0xffffffff;
    for (const x of b) c = crcTable[(c ^ x) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const rows = Buffer.concat(Array.from({ length: h }, () => Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3, Buffer.from([47, 107, 58]))])));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}

test("posters: add a picture and a PDF, print, download, remove", async ({ page }) => {
  await signUp(page, "Poster Owner", uniqueEmail("poster"));
  const farmId = await createFarm(page, "Poster Farm");
  await page.getByRole("link", { name: "Posters & print" }).first().click();
  await expect(page.getByRole("heading", { name: "Posters & print" })).toBeVisible();
  await expect(page.getByText("No posters yet")).toBeVisible();

  // A picture: the name is filled in from the file name.
  await page.getByLabel("Poster or flyer file").setInputFiles({ name: "Ferme_Tourela_Poster.png", mimeType: "image/png", buffer: png() });
  await expect(page.getByLabel("Name")).toHaveValue("Ferme Tourela Poster");
  await page.getByLabel("Paper size").selectOption("A3");
  await page.getByRole("button", { name: "Add poster" }).click();
  await expect(page).toHaveURL(new RegExp(`/farms/${farmId}/posters/[0-9a-f-]{36}$`));
  await expect(page.getByRole("heading", { name: "Ferme Tourela Poster" })).toBeVisible();
  await expect(page.getByLabel("Paper size")).toHaveValue("A3");

  // What the printer gets: only the sheet, the size of the paper, nothing else from the page.
  await page.getByLabel("Copies").fill("2");
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".poster-print-root")).toBeVisible();
  await expect(page.locator(".poster-print-sheet")).toHaveCount(2);
  await expect(page.locator("#main")).toBeHidden();
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  expect((pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length).toBe(2);
  await page.emulateMedia({ media: "screen" });

  // Download keeps the file as it was sent.
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download" }).click()]);
  expect(download.suggestedFilename()).toBe("Ferme-Tourela-Poster.png");

  // A PDF goes through the browser's PDF printing; the file can be framed by Kyra's own page only.
  await page.goto(`/farms/${farmId}/posters`);
  const minimalPdf = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/MediaBox[0 0 595 842]/Parent 2 0 R>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n" + " ".repeat(200));
  await page.getByLabel("Poster or flyer file").setInputFiles({ name: "flyer.pdf", mimeType: "application/pdf", buffer: minimalPdf });
  await page.getByRole("button", { name: "Add poster" }).click();
  await expect(page.getByRole("heading", { name: "flyer" })).toBeVisible();
  await expect(page.locator("iframe")).toHaveAttribute("src", /\/file#view=Fit/);
  const res = await page.request.get(page.url() + "/file");
  expect(res.headers()["content-type"]).toBe("application/pdf");
  expect(res.headers()["x-frame-options"]).toBe("SAMEORIGIN");
  expect(res.headers()["content-security-policy"]).toContain("frame-ancestors 'self'");

  // A file that is not a poster is refused, whatever it is called.
  await page.goto(`/farms/${farmId}/posters`);
  await page.getByLabel("Poster or flyer file").setInputFiles({ name: "evil.pdf", mimeType: "application/pdf", buffer: Buffer.from("<html><script>alert(1)</script></html>".repeat(10)) });
  await page.getByRole("button", { name: "Add poster" }).click();
  await expect(page.getByText("Please use a PDF, JPEG, PNG or WebP file.")).toBeVisible();
  await expect(page.getByRole("link", { name: /Print$/ })).toHaveCount(2);

  // Remove.
  await page.getByRole("link", { name: /flyer/ }).click();
  await page.getByText("Edit or remove").click();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Remove poster" }).click();
  await expect(page).toHaveURL(new RegExp(`/farms/${farmId}/posters$`));
  await expect(page.getByRole("link", { name: /Print$/ })).toHaveCount(1);
});
