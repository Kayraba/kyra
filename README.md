# Kyra — farm planning and records

Kyra keeps a farm's crops, planting batches, blocks, tasks, harvests and field notes in one place, with the owner's own stage-by-stage instructions for workers.

- **Starts empty.** No sample farms, crops or batches are ever added to an account.
- **Real accounts.** Sign up / sign in with email and password. Records are stored in a database on the server, not in the browser.
- **Excel-style workbook.** Crops, planting batches and blocks as editable sheets: paste from Excel, import `.xlsx`/`.csv` (reviewed before saving), download `.xlsx`.
- **Owner's crop guides, with versions.** For each crop and growth stage: what to do, what workers check, and when to ask the owner. Changes are drafts until the owner publishes them; workers only see published versions, and every record keeps the version it was made under. A block or a single batch can have its own guide. The calendar estimates the stage; the owner or a manager can confirm the stage they actually saw.
- **Changes carry through to the crew.** Move a batch (in the batch editor, the workbook or to another block) and Kyra first shows what happens — which tasks move, which stay, which need a decision, new overlap or rotation warnings — then saves the batch and its tasks together.
- **Crop library.** Cucumber, habanero pepper, tomato, African eggplant, aubergine, okra and lettuce, each with growth stages and pictures, key factors, care tips, common problems, harvest tips and a feeding plan from nursery to harvest. Added to a farm only when the owner chooses, then fully editable.
- **Season plan and dashboard.** Every planting with its crop picture and a calendar bar through its stages, succession planting ("every 14 days, 6 times"), plants worked out from block area and spacing, a seed order list with order status, a nursery-to-harvest schedule per batch that becomes tasks, and a dashboard with revenue by month, block occupancy, crop distribution and a weekly workload graph.
- **Fertiliser records.** Your own products (with the analysis on the bag) and your own rates on each crop's feeding plan. Kyra works out the amount for every batch, records what was actually applied — per batch or block, also from a phone without signal — and adds up N, P₂O₅ and K₂O per batch, per block and per hectare. It never recommends a product or a rate.
- **Field mode for phones.** Today's tasks, stage instructions, feeding due, and quick harvest / fertiliser / note forms. Works with no signal and sends changes once you're back online — never twice.
- **Planning.** Year timeline per block, overlap and crop-rotation warnings, and a "find a free block" tool.
- **Farm map.** Draw blocks by clicking, by walking the corners with a phone's GPS, or by typing coordinates. Areas measured automatically. GeoJSON import/export.
- **Weather.** 10-day forecast for the farm (Open-Meteo) with frost, heat, rain and wind alerts at thresholds you choose.
- **Sales & costs.** Customers, sales with line items, payments, costs linked to batches or crops, margin per crop, printable receipts, CSV for the accountant. Workers don't see money.
- **Posters & print.** Keep the farm's posters and flyers (PDF, JPEG, PNG or WebP, up to 5 MB) where the whole team can print them on A5, A4, A3, A2 or Letter, in portrait or landscape, edge to edge or with a white border, several copies at once. Download them for a print shop, or share them from a phone (WhatsApp, email…). The owner and managers add and remove them; everyone on the farm can print.
- **Reports.** Harvest by crop, yield per hectare by block, task completion, money. Yield estimates from your own history (or "not enough data").
- **Team roles.** Owner, manager, worker, viewer, via one-time invite links.
- **Gemini assistant and photo check (optional).** Answers questions about the farm's own records; describes possible causes in a crop photo without diagnosing. Read-only.
- **French and English.** The whole interface — menus, messages, the guide, the crop library, task titles Kyra writes — is in French by default, with an FR | EN switch on every page. Each person's choice is remembered on their device. What people type themselves (crop names, notes) is shown as typed.
- **No payments to Kyra.** There is no subscription billing.

---

## Windows setup (first time, about 10 minutes)

### 1. Install Node.js

1. Go to <https://nodejs.org> and download the **LTS** version (22 or newer) for Windows.
2. Run the installer and keep the default options.
3. Open **PowerShell** (Start menu → type "PowerShell") and check it worked:

```powershell
node -v
```

It should print `v22…` or higher.

### 2. Unzip Kyra

Unzip `kyra.zip` somewhere permanent, for example `C:\Kyra`. (Not in Downloads — your farm database will live inside this folder.)

### 3. Start Kyra

Double-click **`Start Kyra.bat`** in the Kyra folder.

The first time, it installs Kyra's components (needs internet) and prepares the app — a few minutes. After that it starts in seconds. When Kyra is ready, your browser opens at **<http://localhost:3000>**; click **Create account**.

Keep the black window open while you use Kyra; close it to stop Kyra. If anything goes wrong, the window stays open and says what to do.

When you unzip a newer version of Kyra over this folder, the same double-click updates and rebuilds automatically.

**Without the .bat file (PowerShell):** `cd C:\Kyra`, then `npm run launch`.

### Try the demo first (optional)

Double-click **`Start Kyra Demo.bat`** (or run `npm run demo`). The first time it also creates the sample farm (about a minute). Your browser opens **<http://127.0.0.1:3001/signin>** when the demo is ready:

- Owner login: `demo@kyra.demo` / `demo-farm-2026`
- Worker login: `worker@kyra.demo` / `demo-farm-2026`

The demo keeps its data in `data\demo-db`, completely apart from your real farm (`data\kyra-db`). A yellow banner on every page says it is sample data. Start the demo over with:

```powershell
npm run demo -- --reset
```

### 4. First steps in Kyra

1. **Create account** (top right of the home page).
2. **Create your farm** — name and time zone.
3. Follow the **Getting started** checklist on the Today page: add blocks → add or import crops → add planting batches → write a crop guide → add a task.
4. The **Guide** link (top right) explains everything and is searchable.

---

## Using Kyra on phones and other computers

Your records live in the database on the computer running Kyra. Any device that can **reach that computer** can sign in and see the same records.

**On the same Wi-Fi (e.g. phones on the farm):**

```powershell
npm run start:lan
```

Then find the PC's address:

```powershell
ipconfig
```

Look for "IPv4 Address", e.g. `192.168.1.20`. On the phone, open `http://192.168.1.20:3000`. If Windows asks about the firewall, allow access on **private** networks only.

**Field mode without signal:** Field mode keeps working if signal drops while it is open. To open it from scratch with no signal (after the phone closed the browser), the phone must reach Kyra over **HTTPS** — browsers only allow offline pages on secure sites. On the home Wi-Fi address (`http://192.168…`) Field mode still saves changes on the phone and sends them later, as long as the page stays open. Once Kyra is online with HTTPS, use the browser's "Add to Home screen".

**Away from the farm (from anywhere):** Kyra must be hosted online. That is not set up yet — see "Going online" below.

---

## Gemini assistant (optional)

1. Create a key at <https://aistudio.google.com/app/apikey>.
2. Open `C:\Kyra\.env.local` in Notepad and set:

   ```
   GEMINI_API_KEY=your-key-here
   ```

3. Stop Kyra (`Ctrl + C`) and start it again.

The key stays on the computer running Kyra; browsers never see it. When someone asks a question, the question and a text summary of that farm's records are sent to Google to answer. Google's Gemini API may charge for use depending on your plan — check your Google AI Studio billing settings. Without a key, everything else works and the Assistant page explains that it is not set up.

You can change the model with `GEMINI_MODEL` (default `gemini-2.5-flash`).

---

## Weather, map and photo check

- **Weather** needs the farm's location: Team & settings → Location (or "Use my location" on a phone at the farm). It uses Open-Meteo, which is free without a key for non-commercial use. Forecasts are cached for an hour; if the service is down, Kyra shows the last forecast and says how old it is.
- **Map pictures** come from OpenStreetMap and need internet. Drawing by typed coordinates works without them.
- **Photo check** uses the same Gemini key as the assistant. The photo is shrunk on the phone, sent to Google for an answer, and not stored by Kyra. The owner can switch it off in Team & settings.

## Backups

**Excel backup (anyone, any time):** Workbook → **Download Excel**. Contains all crops, batches and blocks.

**Full farm backup (owner, any time, no need to stop Kyra):** Team & settings → Your data → **Download full backup (.json)**. Restore it from **Your farms → Restore a farm from a backup** — on this Kyra or any other, including an online one. It always becomes a new farm, so nothing existing is overwritten.

**Whole database backup (whoever runs Kyra):** stop Kyra first, then:

```powershell
npm run backup
```

This writes a file into `C:\Kyra\backups\`. Copy it somewhere else too (USB stick, cloud drive).

**Restore a backup** (stop Kyra first). The current database is kept, renamed, never deleted:

```powershell
npm run restore -- backups\kyra-backup-2026-11-13-20-26-17.tar.gz
```

The database itself is the folder `C:\Kyra\data\kyra-db`. **Never delete the `data` folder** — it holds your farm records.

## Forgotten password

There is no email reset yet. Whoever runs Kyra can set a new password (stop Kyra first):

```powershell
npm run reset-password -- someone@example.com "a new long password"
```

## Updating Kyra to a new version

1. Stop Kyra and run `npm run backup`.
2. Unzip the new version **over** the old folder. Keep `data\` and `.env.local`.
3. Double-click `Start Kyra.bat`. It notices the new version, reinstalls and rebuilds as needed. Database updates (migrations) are applied automatically.

---

## Settings (`.env.local`)

| Setting | What it does |
|---|---|
| `DATABASE_URL` | Empty = built-in database in `./data/kyra-db`. Set to a PostgreSQL connection string (e.g. Supabase) to store data there instead. |
| `KYRA_DATA_DIR` | Folder for the built-in database. |
| `KYRA_DEFAULT_LANGUAGE` | `fr` (default) or `en`: the language for anyone who hasn't used the FR \| EN switch. |
| `KYRA_SECURE_COOKIES` | `true` only when Kyra is served over HTTPS. |
| `KYRA_ALLOW_SIGNUP` | `false` stops new sign-ups; invited people can still join. |
| `KYRA_SIGNUP_LIMIT` | New accounts allowed from one address per hour (default 20). |
| `GEMINI_API_KEY` | Turns on the assistant. Secret — never share or commit it. |
| `GEMINI_MODEL` | Gemini model name. |
| `KYRA_WEATHER_URL` | Forecast endpoint (default: free Open-Meteo). |
| `KYRA_CLIMATE_URL` | Historical-temperature endpoint for the climate section (default: free Open-Meteo archive). |
| `KYRA_MAP_TILES`, `KYRA_MAP_ATTRIBUTION` | Map picture provider (default: OpenStreetMap). |

`.env.local` holds secrets. Do not email it or put it in the ZIP/Git.

## Going online (not done yet)

To use Kyra from anywhere you need:

1. **A PostgreSQL database online** — e.g. a Supabase project. Copy its connection string (Project Settings → Database → Connection string, "Session" pooler) into `DATABASE_URL`. Kyra creates its tables automatically on first start and turns on row-level security, so Supabase's public API cannot read them.
2. **A host for the app** that runs Node.js (e.g. a small VPS, Render, Railway or Fly.io) with the same environment variables, served over **HTTPS**, with `KYRA_SECURE_COOKIES=true`.
3. Move existing records: on this computer, Team & settings → **Download full backup (.json)**; on the online Kyra, **Your farms → Restore a farm from a backup**. Everything comes across. Step-by-step guide: **`DEPLOY.md`** — including **Netlify** (ready to deploy: `netlify.toml` is included). A `Dockerfile` is included for hosts that use Docker.

These all need accounts and may cost money, so they have not been set up.

---

## For developers

```powershell
npm run dev          # development server with hot reload on http://localhost:3000
npm run typecheck    # TypeScript
npm run lint         # ESLint
npm test             # unit + integration tests (in-memory PostgreSQL)
npx playwright install chromium   # once, for browser tests
npm run test:e2e     # browser tests against a fresh, empty database (run npm run build first)
npm run check        # typecheck + lint + tests + build
```

Run integration/browser tests against a real PostgreSQL server (empty databases only):

```powershell
$env:TEST_DATABASE_URL="postgresql://postgres:pw@localhost:5432/kyra_test"; npm test
```

```powershell
$env:E2E_DATABASE_URL="postgresql://postgres:pw@localhost:5432/kyra_e2e"; npm run test:e2e
```

Project layout:

```
db/migrations/        SQL migrations (run automatically on start)
src/domain/           pure logic: dates, stages, permissions, workbook columns, guide text
src/server/           database, auth, farm services, Excel import/export, Gemini
src/app/              pages and server actions (Next.js App Router)
src/components/       UI components (workbook grid, forms, …)
tests/integration/    service tests on real PostgreSQL (embedded or external)
tests/e2e/            Playwright browser journeys (incl. every page of a full sample farm: accessibility + phone width)
scripts/              migrate, backup, restore, reset-password
```

See `ARCHITECTURE.md` for design and security notes, and `CHANGELOG.md` for what's in this version.
