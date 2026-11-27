// Database access. Uses real PostgreSQL when DATABASE_URL (or a Netlify database) is set,
// otherwise an embedded PostgreSQL (PGlite) stored on disk in KYRA_DATA_DIR.
// The same SQL migrations run on both; they are bundled into the code (migrations.generated.ts).
import fs from "node:fs";
import path from "node:path";

export type Row = Record<string, unknown>;
export interface Queryable {
  query<T = Row>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
}
export interface Database extends Queryable {
  tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
  kind: "postgres" | "embedded";
}

import { MIGRATIONS } from "./migrations.generated";

async function runMigrations(db: Database) {
  // One transaction, and on PostgreSQL an advisory lock, so two servers starting at the
  // same time on the same database can't apply migrations twice.
  await db.tx(async (q) => {
    if (db.kind === "postgres") await q.query(`SELECT pg_advisory_xact_lock(727274001)`);
    await q.query(`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
    const done = new Set((await q.query<{ name: string }>(`SELECT name FROM schema_migrations`)).rows.map((r) => r.name));
    for (const m of MIGRATIONS) {
      if (done.has(m.name)) continue;
      await execScript(q, m.sql);
      await q.query(`INSERT INTO schema_migrations (name) VALUES ($1)`, [m.name]);
    }
  });
}

async function execScript(q: Queryable, sql: string) {
  const anyQ = q as Queryable & { exec?: (s: string) => Promise<unknown> };
  if (typeof anyQ.exec === "function") await anyQ.exec(sql);
  else await q.query(sql);
}

export async function openEmbedded(dataDir?: string): Promise<Database> {
  const { PGlite } = await import("@electric-sql/pglite");
  if (dataDir) fs.mkdirSync(dataDir, { recursive: true });
  const pg = dataDir ? await PGlite.create(dataDir) : await PGlite.create();
  const db: Database = {
    kind: "embedded",
    query: (sql, params) => pg.query(sql, params as unknown[]) as never,
    tx: (fn) =>
      pg.transaction(async (t) =>
        fn({
          query: (sql, params) => t.query(sql, params as unknown[]) as never,
          exec: (s: string) => t.exec(s),
        } as Queryable),
      ),
    close: () => pg.close(),
  };
  await runMigrations(db);
  return db;
}

export async function openPostgres(url: string): Promise<Database> {
  const { Pool } = await import("pg");
  // Serverless hosts start many small copies of Kyra, so each keeps only a few connections.
  const max = Number(process.env.KYRA_DB_POOL_SIZE) || (isServerless() ? 2 : 10);
  const pool = new Pool({ connectionString: url, max, idleTimeoutMillis: isServerless() ? 5_000 : 30_000 });
  const db: Database = {
    kind: "postgres",
    query: (sql, params) => pool.query(sql, params as unknown[]) as never,
    tx: async (fn) => {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await fn({ query: (sql, params) => client.query(sql, params as unknown[]) as never });
        await client.query("COMMIT");
        return result;
      } catch (e) {
        await client.query("ROLLBACK").catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
  await runMigrations(db);
  return db;
}

/** Running as a serverless function (Netlify, AWS Lambda, Vercel): no disk to keep a database on. */
export function isServerless(): boolean {
  return Boolean(process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.LAMBDA_TASK_ROOT || process.env.VERCEL);
}

/**
 * The PostgreSQL connection string: DATABASE_URL, else Netlify Database's NETLIFY_DB_URL,
 * else NETLIFY_DATABASE_URL (Netlify DB beta, through the Neon extension).
 */
export function databaseUrl(): string | undefined {
  const netlifyEnv = (globalThis as { Netlify?: { env?: { get(name: string): string | undefined } } }).Netlify?.env;
  const read = (name: string) => (process.env[name] ?? netlifyEnv?.get(name))?.trim() || undefined;
  return read("DATABASE_URL") ?? read("NETLIFY_DB_URL") ?? read("NETLIFY_DATABASE_URL");
}

// One shared instance per server process (survives dev hot-reloads).
const g = globalThis as unknown as { __kyraDb?: Promise<Database> };

export function getDb(): Promise<Database> {
  if (!g.__kyraDb) {
    const url = databaseUrl();
    const dir = path.resolve(/* turbopackIgnore: true */ process.env.KYRA_DATA_DIR?.trim() || "./data/kyra-db");
    const open = url
      ? openPostgres(url)
      : isServerless()
        ? Promise.reject(new Error("Kyra needs a PostgreSQL database here: set DATABASE_URL (or add Netlify DB). See DEPLOY.md."))
        : openEmbedded(dir);
    g.__kyraDb = open.catch((e) => {
      g.__kyraDb = undefined;
      throw e;
    });
  }
  return g.__kyraDb;
}

/** For tests: replace the shared database. */
export function setDbForTests(db: Database | undefined) {
  g.__kyraDb = db ? Promise.resolve(db) : undefined;
}
