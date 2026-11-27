// Applies database migrations, then exits. Run with: npm run db:migrate
import "./env";
import { getDb } from "../src/server/db-core";

getDb()
  .then(async (db) => {
    const r = await db.query<{ name: string }>("SELECT name FROM schema_migrations ORDER BY name");
    console.log(`Database ready (${db.kind === "postgres" ? "PostgreSQL from DATABASE_URL" : "built-in, stored in " + (process.env.KYRA_DATA_DIR || "./data/kyra-db")}).`);
    console.log("Applied migrations:", r.rows.map((x) => x.name).join(", "));
    await db.close();
  })
  .catch((e) => {
    console.error("Migration failed:", e instanceof Error ? e.message : e);
    process.exit(1);
  });
