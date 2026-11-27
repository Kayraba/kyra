// Restores a backup made with `npm run backup` into a NEW database folder. Stop Kyra first.
// Usage: npm run restore -- backups/kyra-backup-XXXX.tar.gz
// The current database folder is kept (renamed), never deleted.
import "./env";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

async function main() {
  const file = process.argv[2];
  if (!file || !fs.existsSync(file)) {
    console.error("Usage: npm run restore -- backups/kyra-backup-XXXX.tar.gz");
    process.exit(1);
  }
  const dir = path.resolve(process.env.KYRA_DATA_DIR?.trim() || "./data/kyra-db");
  if (fs.existsSync(dir)) {
    const kept = `${dir}-before-restore-${Date.now()}`;
    fs.renameSync(dir, kept);
    console.log(`Current database kept at ${kept}`);
  }
  fs.mkdirSync(dir, { recursive: true });
  const blob = new Blob([fs.readFileSync(file)]);
  const pg = await PGlite.create(dir, { loadDataDir: blob });
  const r = await pg.query<{ n: number }>("SELECT count(*)::int AS n FROM users");
  await pg.close();
  console.log(`Restored. ${r.rows[0]?.n ?? 0} account(s) in the restored database. Start Kyra again.`);
}
main().catch((e) => {
  console.error("Restore failed:", e instanceof Error ? e.message : e);
  process.exit(1);
});
