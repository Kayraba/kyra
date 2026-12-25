# Changelog

## 1.9.0 — 2026-12-25

### Added
- **Posters & print** (menu → Record → Posters & print). Upload the farm's posters and flyers as a PDF or a picture (JPEG, PNG, WebP, up to 5 MB; larger pictures are made smaller on the device). Everyone on the farm can open, print, download or share them; the owner and managers add, rename and remove them.
  - Pictures print from Kyra itself: choose the paper (A5, A4, A3, A2, Letter), portrait or landscape, whole poster or fill-and-trim, a white border, and the number of copies. Only the poster reaches the printer: no menus, no page margins, exactly one sheet per copy.
  - PDFs show in a preview and print through the browser's own PDF printing, so they stay sharp. "Open" and "Download" are there for phones that can't preview PDFs.
  - "Share" sends the file straight to WhatsApp, email and other apps on phones that support it.
  - Files are checked by their content (not their name), stored in the database (works on Netlify), included in farm backups (backup format 5) and visible to members of the farm only.

### Fixed
- **The repository builds again.** The `src/` folder had been flattened and `public/` was missing (no service worker or icon), so `npm run build` could not find any `@/…` import. The folders are back where `tsconfig.json`, the tests and the scripts expect them, and a `.gitignore` keeps `node_modules`, `.next`, local databases and `.env.local` out of git.

## 1.8.0 — 2026-11-27

### Added
- **Deploys on Netlify.** `netlify.toml` and Netlify's Next.js runtime are included; DEPLOY.md has the steps. Works with a Netlify Database (its connection string, `NETLIFY_DB_URL`, is picked up automatically; so is the older Netlify DB's `NETLIFY_DATABASE_URL`) or any PostgreSQL via `DATABASE_URL`.
- `KYRA_DB_POOL_SIZE` to set how many database connections each copy of Kyra keeps (default 10; 2 on serverless hosts).

### Changed
- The database migrations are bundled into the code (`src/server/migrations.generated.ts`, refreshed before every build), so hosts that don't ship the `db/` folder still create the tables.
- Cookies are marked HTTPS-only automatically when the site is reached over HTTPS (`KYRA_SECURE_COOKIES=false` turns this off).
- On a serverless host without a database, Kyra now says it needs `DATABASE_URL` instead of failing to create a local database.
- French: the “Start”/“Open” buttons on the getting-started list read “Commencer”/“Ouvrir”; the open-tasks tab is now called “To do” (“À faire”).
- Includes everything from 1.7.3 (growth slider on the home page, accessible dashboard charts, Workbook on phones).

## 1.7.3 — 2026-11-27

### Added
- **Growth slider on the home page** (“Every batch, stage by stage”): pick a crop and drag the slider, or use the arrow keys, to see it drawn at each of its six stages. It is only an illustration; it gives no growing advice.

### Changed
- **Home page**: the crop library card now says 23 crops; the growth slider also gives phone visitors a picture of Kyra, where the hero illustration is hidden.
- **Dashboard charts are accessible**: every chart has a spoken title and a one-line summary (highest period and total), and a “Show the numbers” toggle under each chart opens the full table for everyone, not only screen readers. Chart ids no longer clash when a page has several charts.
- **Workbook on phones**: taller rows and bigger buttons for fingers, 16 px text so phones don't zoom in while typing, a narrower row number so the name column stays pinned without hiding the cell you're editing, sheet tabs that scroll sideways, a full-width search box and a “swipe sideways” hint. The grid can also be scrolled with the keyboard.


## 1.7.2 — 2026-11-20

### Added
- **Aquaponic feed guide** (Guide → “Aquaponic feed: how to make it and how to use it”, linked from Fertiliser → Products): step by step, making a liquid feed from fish solids, using a bought aquaponic supplement safely, and recording both in Kyra. In French and English.
- The demo farm has a sample “Aquaponic nutrient supplement”, applied three times on Greenhouse 1.

### Fixed
- French plurals on the Products page (“utilisé 3 fois”, “dans 8 étapes du plan”), the farms list and the fertiliser totals.


## 1.7.1 — 2026-11-20

### Changed
- The demo farm now also grows courgette, onion, cabbage and carrot (from the crop library), with sample plantings, harvests, feeding plans and seed lots. An existing demo is rebuilt automatically the next time it starts.


## 1.7.0 — 2026-11-17

### Added
- **French interface, French by default.** Every page, menu, button, form, message, chart, the in-app guide, the 23-crop library (stages, care tips, problems, feeding steps) and the task titles and details Kyra writes for a batch's schedule are translated.
- **FR | EN switch** in the sidebar, the app header, the sign-in and sign-up pages and the home page. The choice is kept on the device for a year; the server's default for everyone else is set with the new optional `KYRA_DEFAULT_LANGUAGE` (`fr` or `en`).
- Dates, numbers and money follow the language (16 nov. 2026, 1 234,50 €).

### Changed
- Messages that showed numbers with English thousands separators ("1,000") now show plain numbers, so they can't be misread as decimals in French.
- Planning-change previews show dates in the reader's language.

### Notes
- Texts people type themselves (crop and block names, notes, product names, customers) are shown exactly as typed in both languages. Crops added from the library keep their English name in the database; they are displayed in French.
- Exports (Excel workbook, CSV, backups) keep their English column headings so they stay compatible with earlier files and imports.


## 1.6.0 — 2026-11-16

### Added
- **Week board** (Tasks → Week board): one Monday-to-Sunday week, a column per day with the forecast, the estimated time for the day and a card per job (crop and batch, block, assignee, time). Tick a card to complete it; other weeks with the arrows; overdue jobs from earlier weeks above the current week.
- **Time estimates on tasks** (minutes). Set when adding a task or on the board card. Kyra never guesses a time; jobs without one are counted separately.
- **Seed inventory by lot**: supplier, lot number, purchase and expiry dates, organic / treated / pelleted, notes. Every lot has a ledger of movements (received, used, corrected) and its balance is always their sum.
  - Ticking a batch's "sow" schedule task takes its seeds (plants ÷ germination rate) from the crop's lots, soonest expiry first; reopening the task puts them back. Expired lots and lots counted in grams are never used automatically.
  - The seed order now shows stock and what is left to buy.
- **Crop map**: blocks divided into numbered beds, every planting drawn on its beds through the year, coloured by plant family.
  - A **score** from four things read from the plan: plantings on beds, family rotation (using the farm's rotation gap), fertility balance (heavy feeder after heavy feeder), and no double-booked beds — each with the count behind it and a list of what to look at.
  - **Find beds**: tries many layouts for plantings without beds and previews the best, with the score before and after. Nothing is saved until Apply; plantings that already have beds are never moved.
  - Moving a batch to another block anywhere clears its old beds.
- **Climate at your farm** (Weather page): last year's temperatures by month from Open-Meteo's historical archive, the day length at the farm's latitude, the frost window, and an **estimate of days to maturity by sowing month** for library crops. The model is written out on the page; it never changes a plan's dates.
- **Field log**: optional title and one photo per note (shrunk on the device, at most 1.4 MB stored), search across title, note, crop, batch and block, filters by type and block. A note about a batch is filed under its block too.
- **Crop library: 16 more crops** (23 in all) — carrot, beetroot, radish, onion, spring onion, kale, cabbage, spinach, Swiss chard, rocket, pak choi, bush bean, garden pea, sweet pepper, courgette, basil — each with stages, care tips, problems and feeding steps (no amounts or product names), its own illustration, plant family, feeder class and warm/cool season. Search and filters on the library page.
- **Season plan grouped by crop**, with succession numbers and totals (plantings, plants, planned harvest, planned revenue) per crop; groups fold away.
- **Confirmations with Undo** when a task is ticked off, and a friendlier "Not found" page.
- **New look, completed**: warm paper-and-evergreen theme, redrawn crop illustrations, animated charts, a proper season Gantt (month grid, today line, lit stage pills) and a new home page.

### Changed
- Full backups are version 4 (beds, seed lots and movements, note titles and photos). Versions 1–3 still restore.
- "Seed order" in the menu is now "Seeds" (inventory first, order below) and sits under Record.
- New optional setting `KYRA_CLIMATE_URL` (historical-weather endpoint; default: free Open-Meteo archive).

### Fixed
- Headings on the dark sign-in panel were unreadable (dark text on dark green) after the first part of the restyle.

### Limits to know about
- The library is 23 hand-written crops, not a seed-company cultivar catalogue.
- Maturity estimates use one year of temperatures and a simple model; treat them as a rough guide.
- The crop map places plantings by whole beds; it does not check bed length against plant counts.


## 1.5.0 — 2026-11-16

### Fixed
- **Crew tasks did not follow a moved batch.** Moving a batch's dates in the batch editor or the workbook changed its schedule but left the open tasks made from it on their old dates (and "add to tasks" skipped them because they already existed). Regression test: `tests/integration/reschedule.test.ts` ("REGRESSION…"), which fails on 1.4.0.

### Added
- **One rescheduling workflow** for batch edits, workbook edits, block reassignment and published guide changes:
  - Before anything is saved, a preview shows what will move (old → new date, who it is assigned to), what stays (done tasks, tasks moved by hand), what needs your decision (older tasks whose date Kyra can't explain), steps that are no longer in the schedule, the block change, the harvest estimate before and after, and new overlap or rotation warnings.
  - The preview is the save itself, rolled back — one calculation. Confirming applies the batch and task changes in a single transaction; if anyone changed the batch or an affected task in between, nothing is saved and a fresh preview is shown.
  - Tasks keep their identity, assignment and notes. Tasks you added yourself are never touched. A step that dropped out of the schedule is marked "no longer in the batch's plan" until someone removes it or keeps it as an ordinary task.
- **Versioned growing guides.** Changes are saved as a draft that workers never see; the owner publishes it as the next version. Earlier versions stay readable. Each stage can say where it comes from (research source, equipment manual, tested on this plantation, idea still being tested).
  - A guide can be overridden for one block or one batch; the batch page says which guide applies.
  - A guide copied from the crop library is marked "not reviewed by the owner yet" until the owner publishes a version.
  - **Confirmed stage:** the calendar gives an estimate; the owner or a manager can confirm the stage they actually saw, with a note. Who, when and what is kept, and the estimate stays visible beside it.
  - Field notes, harvests, fertiliser applications and completed tasks keep the guide version that applied when they were recorded. Older records have none — no history is invented.
- **Field mode:** a task ticked off offline is not applied if the task changed after the phone downloaded it; the phone shows what changed instead.
- **New look (first part):** Inter typeface, a single sidebar with a shorter menu ("More tools" holds the rest), calmer cards and buttons, soft entrance and progress animations (off for people who ask for reduced motion), a Today page with headline numbers and a compact "Growing now" list, shorter page descriptions.

### Changed
- Full backups are version 3 (guide versions, confirmations, and the new task fields). Versions 1 and 2 still restore.
- Guides are no longer replaced in place; stages keep their identity between versions so tasks made from them stay linked.

### Not finished in this version
- The visual refresh has not yet reached the crop illustrations, the workbook grid, the charts or the public home page.


## 1.4.0 — 2026-11-14

### Added
- **Fertiliser** (new page under "Every day"):
  - **Products** — the farm's own fertilisers, composts and feeds with the analysis on the label (N, P₂O₅, K₂O), by weight or by volume (with density for liquids). Nothing is preloaded.
  - **Your rates on the feeding plan** — each feeding step of a crop can carry your product and your rate (g per plant, g per m², kg per hectare; mL / L for liquids). Every batch's schedule then shows the amount for that batch: rate × its plants, or × the ground it covers.
  - **Recording applications** — batch or whole block, product, total amount, method, optional area covered. Kyra shows the N, P₂O₅ and K₂O in it and the rate per hectare before you save. Double-submit safe.
  - **Planned steps** — record against a step from the Fertiliser page, the batch's schedule, the task itself, or Today; the step shows "applied" and its task is ticked off.
  - **Totals** — nutrients per batch, per block and per product for any dates; CSV export; a block summary in Reports; a per-batch summary on the batch page.
  - **What your feeding plans call for** — the next 90 days of planned steps added up per product (a buying list from your own rates).
  - **Field mode** — feeding steps due and a "Fertiliser applied" form that works without signal and is sent exactly once.
  - Workers record applications; owners and managers manage products, rates and corrections; viewers only look. The assistant can read the records but is told never to recommend a product or rate.
- **Start files that look after themselves** (`Start Kyra.bat`, `Start Kyra Demo.bat`, `npm run launch`, `npm run demo`): install and build only when needed, rebuild after unzipping a new version, repair a half-created demo, open the browser only once Kyra answers, say clearly when the port is taken, and keep the window open on errors.
- The demo farm now includes sample fertiliser products, rates and applications.
- `KYRA_SIGNUP_LIMIT` setting (new accounts per address per hour, default 20).

### Fixed
- **The demo could fail to open** — the browser opened before the first start had finished, an interrupted first run left a half-made demo forever, and the window closed before the error could be read.
- **Pages wider than the phone when they held real records** (hidden screen-reader text escaped wide tables; a table could stretch its column) — fixed for every page, and checked by a new test that visits all pages of a full sample farm as owner and as worker.
- **Faint text** — the terracotta accent, workbook row numbers and dimmed schedule rows now meet WCAG AA contrast.
- Editing a crop's feeding plan no longer unlinks tasks already created from it (steps keep their identity), so "add to tasks" can't create duplicates after an edit.
- A feeding step that is also a task is shown once on Today and in Field mode.

### Changed
- Feeding plan editor is a stacked form (works on phones) instead of a wide table.
- Full backups are now version 2 (they include fertiliser records). Version 1 backups still restore; an older Kyra will ask to be updated before restoring a version 2 file.


## 1.3.0 — 2026-11-14

### Added
- **Batch editor** on every batch page with a live summary (day 0, nursery, harvest window, plants that fit the block, seeds needed, planned harvest and revenue) and a spacing sketch; saves through the same checks as the workbook.
- **Full farm backup (.json) and restore** as a new farm — on the same or another Kyra, across database types. Moving a farm online is now download → upload.
- **Delete a farm** (owner, typed confirmation) and **delete my account** (refused while sole owner of a shared farm).
- **Phone navigation:** bottom bar (Today, Field, Tasks, Log) and an accessible menu drawer.
- **Season plan:** click a bar for every stage with dates. **Workbook:** name column stays visible when scrolling sideways.
- Loading skeletons, friendly error pages, `/api/health` endpoint.
- New home page; `Dockerfile` and `DEPLOY.md` for hosting.

### Improved
- **Speed at scale:** schedules, Today, feeding and the dashboard load all schedule data in three queries instead of three per batch (regression test checks query counts stay flat from 10 to 200 batches).
- **Security headers:** Content-Security-Policy (scripts only from Kyra), Cross-Origin-Opener-Policy, HSTS when served over HTTPS.


## 1.2.0 — 2026-11-14

### Added
- **Crop library** with infographic-style profiles for cucumber, habanero pepper, tomato, African eggplant, aubergine, okra and lettuce: stages with drawn illustrations, key factors, care tips, common problems, harvest tips, crop charts table, typical germination. "Add to my farm" copies the crop, its stages and its feeding plan; nothing is preloaded.
- **Feeding plans** per crop (days from sowing, repeats), editable; dated per batch.
- **Nursery tracking:** "Sown in nursery" per batch; nursery days, harvest weeks, germination %, expected yield per plant and planned price per crop. Stages and harvest estimates count from sowing (planting minus nursery days when no sowing date).
- **Batch schedule** from nursery to harvest (sow, transplant, feeding steps, stages, harvest start) and one-click, duplicate-safe "add to tasks".
- **Season plan:** every planting with crop picture, stage-coloured calendar bar, spacing, nursery, harvest dates, planned harvest/revenue and sales; **succession planner** with preview, plants from block area and spacing, seeds per planting.
- **Dashboard:** plantings, planned revenue (by harvest month), sales, open tasks; revenue by month with peak warning; block occupancy by month; crop distribution; 26-week workload graph by kind of work.
- **Seed order list** with order status; **weekly task view** and moving tasks to another day; placing unassigned batches into blocks; map blocks coloured by crop; feeding due this week on Today.
- **Demo mode:** `Start Kyra Demo.bat` / `npm run demo` — separate database, sample farm, demo logins, banner on every page.

### Changed
- New logo (field rows toward a low sun) and line icons throughout instead of emoji.
- Pasting from Excel with a heading row now matches columns by heading, in any order.
- Navigation: Dashboard, Season plan and Seed order added; "Crop guides" is now "Crops & library".


## 1.1.0 — 2026-11-14

### Added
- **Sales & costs:** customers; sales with line items (crop or batch), exact integer money in the farm currency, local number formats (1.234,50 / 1,234.50) with a live "read as" preview; payments with overpayment protection; cancel; printable receipt; costs linked to batch/crop/block; margin per crop (unlinked costs kept separate); CSV exports. Double-submit safe. Workers can't see money; viewers can read it.
- **Planning:** year timeline per block; overlap warnings; rotation warnings by plant family with a farm setting (years, 0 = off); "find a free block" with reasons. New "Block free from" column on Planting batches.
- **Farm map:** MapLibre + OpenStreetMap; draw by clicking, by GPS at each corner, or by typing coordinates; geodesic area; "use measured area" for the block; GeoJSON export/import.
- **Weather:** Open-Meteo 10-day forecast, cached per farm for an hour, last forecast kept when the provider is down, alerts for frost/heat/rain/wind at owner-set thresholds, alerts on Today.
- **Field mode (offline):** phone page with tasks, stage instructions, harvest and note forms; offline queue with per-change keys (applied once), permission re-check at sync, service worker for offline reload (HTTPS/localhost), installable web app manifest; sign-out clears the offline copy.
- **Reports:** harvest by crop, yield per hectare by block, tasks due/done/on time/overdue, batches by status, money summary; CSV exports with Excel-friendly encoding and formula-injection guard.
- **Yield estimates:** from the farm's own finished batches (median per planted unit, observed range, leave-one-out error with 4+ batches); "not enough data" below 3 batches.
- **Photo check:** Gemini vision with consent, on-device shrinking, possibilities-only answers with no chemicals or doses, "send to owner" into the field log, farm-level switch.
- Farm currency, location and settings; grouped navigation; farmer's guide sections for every new feature.

### Fixed / hardened
- Forms no longer depend on `crypto.randomUUID`, which is missing on plain-http LAN addresses.
- Migrations run in one transaction with a PostgreSQL advisory lock (safe when two servers start together).
- Currency codes are checked against the real ISO list.
- Map worker shipped to `public/` (bundlers can't serve it), so block shapes render.
- Camera and location allowed for Kyra's own pages (photo check, GPS drawing).

### Still not included
- Payments to Kyra (excluded on request), online hosting, password-reset email, push/SMS/email notifications, a native app-store app.


## 1.0.0 — 2026-11-13

Complete rebuild.

### Included
- Email + password accounts with server-side sessions; sign-up and sign-in on the home page; change password; admin password reset script.
- Farms with owner / manager / worker / viewer roles, one-time invite links, role changes, leave/remove (a farm always keeps an owner).
- Excel-style workbook with three sheets — Crops, Planting batches, Blocks & fields:
  multi-row editing across sheets with one all-or-nothing save, paste from Excel/Sheets (with heading detection and quoted multi-line cells), keyboard navigation, undo, search, sort, duplicate/remove rows, live cell validation with help text, conflict detection, unsaved-changes warning.
- Excel `.xlsx` export; `.xlsx`/`.csv` import that only loads rows into the grid for review (nothing saved until Save).
- Independent planting batches of the same crop; crop defaults copied on creation.
- Crop guides: owner-written stages with "what to do", "what workers check", "when to ask the owner"; each batch's current stage on Today and on the batch page.
- Today page: getting-started checklist, tasks due/overdue, active batches with stage instructions and expected harvest, questions for the owner.
- Tasks (assign, link to batch/block, repeat every N days, complete with note), harvests (per batch, per-unit totals, date filter, double-submit safe), field log (incl. questions for the owner).
- Gemini assistant (optional, read-only, server-side).
- Searchable farmer's guide.
- Built-in PostgreSQL (PGlite) or external PostgreSQL/Supabase via `DATABASE_URL`; migrations; row-level-security lockdown for hosted Postgres; backup/restore scripts.
- Tests: 43 unit/integration (also run against PostgreSQL 16), 9 Playwright browser journeys incl. accessibility (axe) and phone layout.

### Not included (yet)
- Payments (excluded on request).
- Online hosting/deployment, Supabase project, live Gemini verification — need accounts/keys.
- Password-reset email, farm maps/polygons, weather, native mobile app and offline sync, sales/expenses, AI forecasts and crop-photo triage.
