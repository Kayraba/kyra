import { defineConfig, devices } from "@playwright/test";

// Each run uses a brand-new, empty database folder so tests never touch real farm data.
const runDir = process.env.E2E_DATA_DIR ?? `.e2e-data/run-${Date.now()}`;
process.env.E2E_DATA_DIR = runDir;
const PORT = Number(process.env.E2E_PORT ?? 3100);

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  // Reduced motion: pages are checked in their final state, not half-way through an entrance animation.
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: "off", screenshot: "only-on-failure", contextOptions: { reducedMotion: "reduce" } },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
  ],
  webServer: [
    {
      // Stand-in weather service so tests never depend on the live provider.
      command: `node tests/e2e/weather-fixture.mjs ${PORT + 99}`,
      url: `http://127.0.0.1:${PORT + 99}/health`,
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      // With the built-in database, the sample farm is added first so one test can check every page
      // with real-looking records on it. New accounts made by the other tests still start empty.
      command: `${process.env.E2E_DATABASE_URL ? "" : `node node_modules/tsx/dist/cli.mjs scripts/demo.ts --seed-into ${runDir} && `}npx next start -p ${PORT} -H 127.0.0.1`,
      url: `http://127.0.0.1:${PORT}`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        KYRA_DATA_DIR: runDir,
        DATABASE_URL: process.env.E2E_DATABASE_URL ?? "",
        GEMINI_API_KEY: "",
        KYRA_DEFAULT_LANGUAGE: "en", // the tests read the English interface (one test checks the switch to French)
        KYRA_ALLOW_SIGNUP: "true",
        KYRA_SIGNUP_LIMIT: "1000", // the tests create more accounts in a minute than a real farm does in a year
        KYRA_WEATHER_URL: `http://127.0.0.1:${PORT + 99}/v1/forecast`,
        KYRA_CLIMATE_URL: `http://127.0.0.1:${PORT + 99}/v1/archive`,
        KYRA_MAP_TILES: `http://127.0.0.1:${PORT + 99}/tiles/{z}/{x}/{y}.png`,
      },
    },
  ],
});
