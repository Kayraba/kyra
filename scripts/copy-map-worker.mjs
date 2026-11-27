// Copies MapLibre's map worker into public/ so the browser can load it (bundlers can't serve it).
// Runs automatically after `npm ci` / `npm install`.
import fs from "node:fs";
import path from "node:path";
const src = path.join("node_modules", "maplibre-gl", "dist", "maplibre-gl-worker.mjs");
const dest = path.join("public", "maplibre", "maplibre-gl-worker.mjs");
if (fs.existsSync(src)) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  console.log("Map worker copied to", dest);
} else console.warn("maplibre-gl not installed; map worker not copied");
