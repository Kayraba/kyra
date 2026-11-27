// Backs up the built-in database to a single file in ./backups. Stop Kyra first.
// Usage: npm run backup
// (If you use DATABASE_URL / Supabase, use that provider's backups instead.)
import "./env";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

async function main() {
  if (process.env.DATABASE_URL?.trim()) {
    console.error("DATABASE_URL is set — back up that database with your provider's tools (Supabase: Database → Backups).");
    process.exit(1);
  }
  const dir = path.resolve(process.env.KYRA_DATA_DIR?.trim() || "./data/kyra-db");
  if (!fs.existsSync(dir)) {
    console.error(`No database found at ${dir}.`);
    process.exit(1);
  }
  const pg = await PGlite.create(dir);
  const file = await pg.dumpDataDir("gzip");
  await pg.close();
  fs.mkdirSync("backups", { recursive: true });
  const stamp = new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19);
  const out = path.join("backups", `kyra-backup-${stamp}.tar.gz`);
  fs.writeFileSync(out, Buffer.from(await file.arrayBuffer()));
  console.log(`Backup written to ${path.resolve(out)}`);
  console.log("Keep a copy somewhere else too (USB stick, cloud drive).");
}
main().catch((e) => {
  console.error("Backup failed:", e instanceof Error ? e.message : e, "\nIs Kyra still running? Stop it first.");
  process.exit(1);
});
