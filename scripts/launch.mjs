// Kyra launcher — used by "Start Kyra.bat" and "Start Kyra Demo.bat" (and npm run launch / npm run demo).
//   node scripts/launch.mjs app    → your real Kyra on http://localhost:3000
//   node scripts/launch.mjs demo   → the demo (separate sample database) on http://127.0.0.1:3001
// It installs and builds only when needed, opens the browser when Kyra is actually ready,
// and says clearly what to do if something goes wrong.
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(ROOT);
const mode = process.argv[2] === "demo" ? "demo" : "app";
const reset = process.argv.includes("--reset");
const noBrowser = process.argv.includes("--no-browser") || process.env.KYRA_NO_BROWSER === "1";
const HOST = "127.0.0.1";
const win = process.platform === "win32";
const NAME = `Kyra${mode === "demo" ? " DEMO" : ""}`;
const LOGINS = "Owner login: demo@kyra.demo / demo-farm-2026   Worker: worker@kyra.demo / demo-farm-2026";

const say = (s = "") => console.log(s);
function fail(msg, hint) {
  say();
  say("  ✗ " + msg);
  if (hint) say("    " + hint);
  say();
  process.exit(1);
}

// ---------- 1. Node version ----------
const major = Number(process.versions.node.split(".")[0]);
if (major < 20) fail(`Kyra needs Node.js 20 or newer — this computer has ${process.version}.`, "Install the LTS version from https://nodejs.org, then try again.");

// ---------- 2. Settings file ----------
if (!fs.existsSync(".env.local") && fs.existsSync(".env.example")) fs.copyFileSync(".env.example", ".env.local");

// ---------- 3. What needs doing? ----------
const hashOf = (files) => {
  const h = crypto.createHash("sha256");
  for (const f of files) if (fs.existsSync(f)) h.update(f).update(fs.readFileSync(f));
  return h.digest("hex");
};
function listFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    return d.isDirectory() ? listFiles(p) : [p];
  });
}
const stampIs = (file, value) => fs.existsSync(file) && fs.readFileSync(file, "utf8") === value;

// Packages: installed again when package-lock.json changed (e.g. after unzipping a new version).
const lockHash = hashOf(["package-lock.json"]);
const installStamp = path.join("node_modules", ".kyra-install");
const needsInstall = !stampIs(installStamp, lockHash);
// The app: built again when any of Kyra's own files changed.
const sourceFiles = ["package.json", "package-lock.json", "next.config.ts", "postcss.config.mjs", "tsconfig.json", ...listFiles("src"), ...listFiles("public").filter((f) => !f.includes(`${path.sep}maplibre${path.sep}`))].sort();
const buildHash = hashOf(sourceFiles);
const buildStamp = path.join(".next", "kyra-build");
const needsBuild = needsInstall || !fs.existsSync(path.join(".next", "BUILD_ID")) || !stampIs(buildStamp, buildHash);

// The port, read the simple way first (the full settings loader needs the packages installed).
function portSetting() {
  const key = mode === "demo" ? "KYRA_DEMO_PORT" : "PORT";
  const ok = (v) => Number.isInteger(Number(v)) && Number(v) > 0 && Number(v) < 65536;
  if (ok(process.env[key])) return Number(process.env[key]);
  for (const f of [".env.local", ".env"]) {
    if (!fs.existsSync(f)) continue;
    const m = fs.readFileSync(f, "utf8").match(new RegExp(`^[ \\t]*${key}[ \\t]*=[ \\t]*["']?(\\d+)["']?[ \\t]*$`, "m"));
    if (m && ok(m[1])) return Number(m[1]);
  }
  return mode === "demo" ? 3001 : 3000;
}
let PORT = portSetting();
// The demo listens on this computer only (no firewall prompt); 127.0.0.1 always reaches it.
const address = () => (mode === "demo" ? `http://127.0.0.1:${PORT}/signin` : `http://localhost:${PORT}`);

function probe() {
  return new Promise((resolve) => {
    const req = http.get({ host: HOST, port: PORT, path: "/api/health", timeout: 1500 }, (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => resolve(res.statusCode === 200 && body.includes('"status":"ok"') ? "kyra" : "other"));
    });
    req.on("timeout", () => {
      req.destroy();
      resolve("other");
    });
    req.on("error", (e) => resolve(e.code === "ECONNREFUSED" ? "free" : "other"));
  });
}

function openBrowser() {
  if (noBrowser) return;
  try {
    if (win) spawn("cmd", ["/c", "start", "", address()], { detached: true, stdio: "ignore" }).unref();
    else if (process.platform === "darwin") spawn("open", [address()], { detached: true, stdio: "ignore" }).unref();
    else spawn("xdg-open", [address()], { detached: true, stdio: "ignore" }).on("error", () => {}).unref();
  } catch {
    /* the address is printed anyway */
  }
}

// ---------- 4. Is something already on the port? (before any slow work, and before touching files in use) ----------
async function checkPort() {
  const state = await probe();
  if (state === "other") fail(`Port ${PORT} is being used by another program.`, `Close that program, or set ${mode === "demo" ? "KYRA_DEMO_PORT" : "PORT"} to another number in .env.local.`);
  if (state !== "kyra") return;
  // Kyra itself is running. If its files have changed since (a new version was unzipped over it),
  // the running copy must be stopped first: rebuilding underneath it would break its pages.
  if (needsBuild) fail(`${NAME} is still running in another window, from before this update.`, "Close that window (or press Ctrl+C in it), then start Kyra again.");
  say();
  say(`  ${NAME} is already running in another window — opening it in your browser:`);
  say(`  ${address()}`);
  if (mode === "demo") say(`  ${LOGINS}`);
  if (reset) say("  To start the demo over, close the other Kyra Demo window first, then run this again.");
  say("  This extra window can be closed.");
  say();
  openBrowser();
  process.exit(0);
}
await checkPort();

// ---------- 5. Install ----------
if (needsInstall) {
  say("Installing Kyra's components (needs internet; a few minutes the first time)…");
  const r = spawnSync("npm", ["ci", "--no-audit", "--no-fund"], { stdio: "inherit", shell: win });
  if (r.status !== 0) fail("Installing failed.", "Check the internet connection and try again. If it keeps failing, delete the node_modules folder and try again.");
  fs.writeFileSync(installStamp, lockHash);
}

// Settings from .env / .env.local, by the same rules Kyra itself uses.
const { default: nextEnv } = await import("@next/env");
nextEnv.loadEnvConfig(ROOT);
if (portSetting() !== PORT) {
  PORT = portSetting();
  await checkPort();
}

// ---------- 6. Build ----------
if (needsBuild) {
  say("Preparing Kyra (about a minute)…");
  const r = spawnSync(process.execPath, [path.join("node_modules", "next", "dist", "bin", "next"), "build"], { stdio: "inherit" });
  if (r.status !== 0) fail("Preparing Kyra failed.", "See the messages above. If you changed any files, unzip Kyra again into a fresh folder.");
  fs.writeFileSync(buildStamp, buildHash);
}

// ---------- 7. Demo: the sample farm ----------
// Created in a temporary folder and switched in only when complete, so an interrupted setup is
// repaired next time. Nothing is running on the demo's port (checked above), so its folder is free.
const DEMO_DIR = path.join(ROOT, "data", "demo-db");
const DEMO_DONE = path.join(DEMO_DIR, "kyra-demo-ready");
// Raise this when the sample farm gains new kinds of records, so an existing demo is rebuilt with them.
const DEMO_DATA = "v5"; // v2: fertiliser; v3: guide versions; v4: courgette, onion, cabbage, carrot; v5: aquaponic feed
const demoReady = () => fs.existsSync(DEMO_DONE) && fs.readFileSync(DEMO_DONE, "utf8").startsWith(`${DEMO_DATA} `);
if (mode === "demo") {
  if (reset && fs.existsSync(DEMO_DIR)) {
    fs.rmSync(DEMO_DIR, { recursive: true, force: true });
    say("Old demo data removed.");
  }
  const dataDir = path.dirname(DEMO_DIR);
  if (fs.existsSync(dataDir)) for (const d of fs.readdirSync(dataDir)) if (/^demo-db-(building|incomplete)-\d+$/.test(d)) fs.rmSync(path.join(dataDir, d), { recursive: true, force: true });
  if (fs.existsSync(DEMO_DIR) && !demoReady()) {
    const aside = `${DEMO_DIR}-incomplete-${Date.now()}`;
    fs.renameSync(DEMO_DIR, aside);
    say("Setting up the demo farm again (the previous one was incomplete or from an older version of Kyra).");
    fs.rmSync(aside, { recursive: true, force: true });
  }
  if (!demoReady()) {
    say("Creating the demo farm (under a minute)…");
    const tmp = `${DEMO_DIR}-building-${Date.now()}`;
    const r = spawnSync(process.execPath, [path.join("node_modules", "tsx", "dist", "cli.mjs"), path.join("scripts", "demo.ts"), "--seed-into", tmp], { stdio: "inherit" });
    if (r.status !== 0 || !fs.existsSync(path.join(tmp, "PG_VERSION"))) {
      fs.rmSync(tmp, { recursive: true, force: true });
      fail("Creating the demo farm failed.", "See the messages above, then try again.");
    }
    fs.renameSync(tmp, DEMO_DIR);
    fs.writeFileSync(DEMO_DONE, `${DEMO_DATA} ${new Date().toISOString()}`);
  }
}

// ---------- 8. Start the server, wait until it answers, then open the browser ----------
const env = { ...process.env };
if (mode === "demo") Object.assign(env, { KYRA_DATA_DIR: DEMO_DIR, DATABASE_URL: "", KYRA_DEMO: "true" });
say(`Starting ${NAME}…`);
const server = spawn(process.execPath, [path.join("node_modules", "next", "dist", "bin", "next"), "start", "-p", String(PORT), ...(mode === "demo" ? ["-H", HOST] : [])], { stdio: ["ignore", "pipe", "inherit"], env });
let output = "";
server.stdout.on("data", (c) => {
  output += c;
  if (output.length > 20000) output = output.slice(-10000);
});
const stop = () => {
  if (!server.killed) server.kill();
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
server.on("exit", (code) => {
  if (code && code !== 0) {
    process.stdout.write(output);
    fail(`Kyra stopped unexpectedly (code ${code}).`, "See the messages above. Closing other Kyra windows and trying again usually helps.");
  }
  process.exit(code ?? 0);
});

const started = Date.now();
let up = false;
while (!up && Date.now() - started < 120_000 && server.exitCode === null) {
  await new Promise((r) => setTimeout(r, 500));
  up = (await probe()) === "kyra";
}
if (up) {
  say();
  say("  ────────────────────────────────────────────────────────");
  say(`   ${NAME} is running:  ${address()}`);
  if (mode === "demo") {
    say("   Owner login:   demo@kyra.demo   /  demo-farm-2026");
    say("   Worker login:  worker@kyra.demo /  demo-farm-2026");
    say("   (sample data in a separate database — your real Kyra is not affected)");
  }
  say("   Keep this window open while you use Kyra. Close it to stop.");
  say("  ────────────────────────────────────────────────────────");
  say();
  openBrowser();
} else if (server.exitCode === null) {
  process.stdout.write(output);
  say(`Kyra is taking unusually long to start. Try opening ${address()} in your browser in a moment.`);
}
