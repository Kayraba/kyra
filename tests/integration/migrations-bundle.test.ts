import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MIGRATIONS } from "@/server/migrations.generated";

// The SQL runs from the copy bundled into the code (serverless hosts have no db/ folder).
describe("bundled migrations", () => {
  it("match db/migrations exactly (run `node scripts/bundle-migrations.mjs` after adding one)", () => {
    const dir = path.join(process.cwd(), "db", "migrations");
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
    expect(MIGRATIONS.map((m) => m.name)).toEqual(files);
    for (const m of MIGRATIONS) expect(m.sql).toBe(fs.readFileSync(path.join(dir, m.name), "utf8"));
  });
});
