import { afterEach, describe, expect, it } from "vitest";
import { databaseUrl, isServerless } from "@/server/db-core";

const KEYS = ["DATABASE_URL", "NETLIFY_DB_URL", "NETLIFY_DATABASE_URL", "NETLIFY", "AWS_LAMBDA_FUNCTION_NAME", "LAMBDA_TASK_ROOT", "VERCEL"];
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
afterEach(() => {
  for (const k of KEYS) if (saved[k] === undefined) delete process.env[k];
  else process.env[k] = saved[k];
});
const clear = () => KEYS.forEach((k) => delete process.env[k]);

describe("which database Kyra uses", () => {
  it("prefers DATABASE_URL, then a Netlify Database, then the older Netlify DB", () => {
    clear();
    expect(databaseUrl()).toBeUndefined();
    process.env.NETLIFY_DATABASE_URL = "postgres://old";
    expect(databaseUrl()).toBe("postgres://old");
    process.env.NETLIFY_DB_URL = " postgres://new ";
    expect(databaseUrl()).toBe("postgres://new");
    process.env.DATABASE_URL = "postgres://mine";
    expect(databaseUrl()).toBe("postgres://mine");
  });
  it("knows when it runs as a serverless function", () => {
    clear();
    expect(isServerless()).toBe(false);
    process.env.AWS_LAMBDA_FUNCTION_NAME = "___netlify-server-handler";
    expect(isServerless()).toBe(true);
  });
});
