# Kyra architecture

## Overview

```
Browser (any device)
   │  HTTPS (when hosted) / HTTP on a local network
   ▼
Next.js server (Node.js)  ── server components, server actions, 2 route handlers
   │   src/server/*  — auth, farm services, workbook, Excel, Gemini
   │   every service call: (db, userId, farmId, …) → membership + role check first
   ▼
PostgreSQL
   • built-in: PGlite (PostgreSQL compiled to WASM) in ./data/kyra-db — no install
   • or DATABASE_URL → any PostgreSQL 15+ (e.g. Supabase)
   same SQL migrations for both (db/migrations)

Gemini API (optional) ← server only, x-goog-api-key header, read-only context
```

One deployable app (a modular monolith). Pure business logic lives in `src/domain` (no I/O, unit-tested). Data access and authorization live in `src/server`. Pages in `src/app` are thin.

## Trust boundaries and security

| Concern | How it is handled |
|---|---|
| Passwords | scrypt (N=32768, r=8, p=1, 16-byte salt), constant-time compare. Unknown emails take the same time as wrong passwords. |
| Sessions | 32-byte random token in an `HttpOnly`, `SameSite=Lax` cookie (`Secure` when `KYRA_SECURE_COOKIES=true`). Only the SHA-256 of the token is stored. 30-day expiry. Sign-out deletes the session row. |
| Brute force | In-memory limit: 8 sign-in attempts per email+IP per 15 minutes; 20 sign-ups per IP per hour (`KYRA_SIGNUP_LIMIT`). (Per process — a multi-server deployment would need a shared limiter.) |
| Farm isolation | Every service function calls `assertCan(db, userId, farmId, permission)`, which loads the caller's membership from the database. The farm id in the URL is never trusted on its own; non-members get "not found". |
| Cross-farm references | Child tables reference parents by `(id, farm_id)` composite foreign keys, so the database itself refuses a batch that points at another farm's crop or block — even with a forged id. Tested. |
| Roles | owner / manager / worker / viewer, matrix in `src/domain/permissions.ts`. Workers can only complete tasks assigned to them or to nobody, and can record harvests, fertiliser applications and notes. A farm always keeps one owner. |
| Invites | Random token, only its hash stored, single use, 7-day expiry, revocable. |
| CSRF | Mutations are Next.js server actions (origin-checked by Next.js) and cookies are `SameSite=Lax`. The import route only parses a file and saves nothing. |
| Hosted Postgres | Migration `0002_lockdown.sql` enables row-level security with no policies on every table, so Supabase's auto-generated REST API roles can read nothing. Kyra connects as the table owner. Verified: a granted non-owner role sees 0 rows. |
| Input | Server-side validation for every field (the same column definitions drive the grid's live checks), parameterized SQL only, size limits on uploads (5 MB, 5000 rows) and text fields. |
| Headers | Content-Security-Policy (scripts only from Kyra, no plugins, no framing), `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, HSTS when `KYRA_SECURE_COOKIES=true`; `X-Powered-By` removed. |
| Backups | Full farm backup is owner-only. Restore creates a new farm with fresh ids, owned by the person restoring; references to other people are dropped (they are not members of the new farm). Only columns that exist in the database are written. One transaction: a damaged file leaves nothing behind. |
| Secrets | Only in `.env.local` / host environment. `GEMINI_API_KEY` is read on the server only. |
| Audit | `audit_events` records farm creation, role changes, invites, workbook saves (counts), stage guide saves, task and harvest changes. |

## Data integrity

- **Workbook saves are one transaction.** All changed blocks, crops and batches are validated and written together; any error rolls everything back and is reported per cell.
- **No lost updates.** Each row has a `revision`. An update only applies if the revision still matches; otherwise "someone else changed this row".
- **Batches are independent.** Each planting batch stores its own date, block, quantity, spacing, row spacing, watering, expected harvest, status and notes. When a batch is created with blanks, the crop's defaults are *copied* into it at that moment, so later crop edits never alter existing batches.
- **Deterministic calculations.** Expected harvest = planting date + crop days to harvest (unless overridden); current stage = days since that batch's planting date. Calendar-day arithmetic on ISO dates in the farm's time zone (DST-safe). Harvest totals are summed per unit only.
- **Idempotent harvests.** Each harvest form carries a unique key; a double submit stores one row.
- **Soft delete.** Crops, blocks and batches are archived, not erased. A crop or block in use by a batch cannot be removed.

## Money

- Integer minor units (`bigint`) in the farm's currency; never floating point. Parsing accepts local formats and rejects more decimals than the currency has. Line total = quantity (≤ 3 decimals) × unit price, computed with BigInt and rounded half up once per line. The sale total is the sum of line totals.
- Sale numbers are allocated under a row lock on the farm. Sales and costs accept an idempotency key.
- Margin per crop only uses costs explicitly linked to that crop (or one of its batches). Unlinked costs are reported separately, never apportioned.
- `finance.view` (owner, manager, viewer) / `finance.edit` (owner, manager). Workers' assistant context and Field mode snapshot contain no money.

## Offline field mode

- `GET /farms/:id/field/snapshot` returns a compact, money-free copy of tasks, active batches and current stage instructions, stored in `localStorage` per user and farm.
- Changes are queued on the device with a random key and POSTed to `/farms/:id/field/sync`. The server stores them with `field-<key>` idempotency keys, so a retry is reported as "duplicate", not saved twice. Each change re-runs the normal permission checks, so a demoted or removed member's queued changes are rejected with a reason shown on the phone.
- The sync endpoint checks the `Origin` header in addition to SameSite cookies.
- `public/sw.js` caches only the Field mode page and static assets (network-first for the page). Sign-out deletes the offline copy and cache. Offline reload needs a secure context (HTTPS or localhost).

## Weather and map

- Open-Meteo is called server-side (no key), at most once an hour per farm (10 minutes for a manual refresh), with a timeout. A validated response is cached in `weather_cache`; failures fall back to the cached copy marked "old". Alerts are computed deterministically from the farm's thresholds.
- Block boundaries are stored as validated GeoJSON Polygons (`blocks.boundary`); area uses the spherical-excess formula (R = 6 378 137 m), tested against a constructed 1 ha square. Map tiles are configurable; the MapLibre worker is copied to `public/maplibre/` at install.

## Performance

Pages that cover many batches (Today, dashboard, season plan, feeding due, fertiliser) load farm-wide data in a fixed number of queries and compute per batch in memory. `tests/integration/scale.test.ts` fails if query counts grow with the number of batches.

## Crop library, schedules and season planning

- Library profiles live in code (`src/domain/library.ts`) and are copied into the farm's own rows on request (crop, `crop_stages`, `crop_feed_plan`, `profile` JSON). After that the farm's copy is the only source; library updates never change a farm's records.
- Day 0 for a batch is its nursery sowing date, else planting date minus the crop's nursery days (marked "estimated"). Stages, expected harvest, feeding steps and the season bar all use this one rule (`src/domain/schedule.ts`).
- Schedule steps become tasks with a `source_key` (`sched:<batch>:<step>`) under a unique index, so repeating the action never duplicates a task.
- Successions, plants from area/spacing, seeds needed, revenue spread over harvest windows, block occupancy and weekly workload are pure functions in `src/domain/season.ts`, unit-tested. Planned revenue uses only the farm's own expected yield and price.
- Demo mode is a separate embedded database (`data/demo-db`) seeded through the normal services and served on another port with `KYRA_DEMO=true`; the real database is never opened by it.

## Rescheduling (a batch change carries through to tasks)

- `src/server/reschedule.ts` wraps any change to batches, crops or guides: inside one transaction it takes a snapshot of every batch's schedule and schedule tasks, runs the change, takes the snapshot again and compares. The **preview is that transaction rolled back**, so preview and save are one calculation. Used by `saveWorkbook` (workbook and batch editor), `assignBlock` and `publishGuide`.
- A task made from a schedule step has `source_key = sched:<batch>:<step>` (unique per farm) and `scheduled_on`, the date the schedule gave it. `due_on <> scheduled_on` means it was moved by hand and is left alone. Tasks from before 1.5 have no `scheduled_on`: if they sit on the old schedule date they move; otherwise they are listed for the user to decide.
- Open tasks move in place (same id, assignee, notes). Done tasks and tasks without a `source_key` are never changed. Steps that disappear are offered as remove / keep as ordinary task / mark (`schedule_state = 'obsolete'`).
- The preview carries a token: a hash of the affected batches and tasks (with each task's `revision`) before and after. A confirmation with another token is refused and answered with a fresh preview ("stale"). Schedule tasks are locked for the transaction.
- Field mode sends the task `revision` the phone saw with each "done"; a different revision on the server rejects it with an explanation instead of ticking off stale work.

## Guides

- `guide_versions` holds frozen copies of a guide's stages (JSON), per target: the crop, a crop-in-a-block override, or a batch override. One draft per target; `published` versions are numbered. Only owners publish. Drafts are returned only to owners and managers.
- The crop's latest published stages are mirrored into `crop_stages` rows (same ids) because schedules and tasks refer to stages by id; overrides are read from the version itself. `guideFor` picks batch → block → crop.
- `stage_confirmations` records an observed stage (who, when, what was seen, which guide version). The effective stage is the confirmed one while it stands; the calendar estimate is always returned next to it.
- `field_logs`, `harvests`, `fertiliser_applications.guide_version_id` and `tasks.done_guide_version_id` store the version in force when the record was made. Migration `0007` turns each existing guide into version 1 marked `migrated` (no author or date invented) and leaves old records without a version.
- Library guides are published with `reviewed = false` and shown as "not reviewed by the owner yet".

## Fertiliser

- Three tables: `fertilisers` (the farm's products; analysis as labelled, % N / P₂O₅ / K₂O; measured in kg or L; optional density), optional `fertiliser_id`, `rate`, `rate_basis` on `crop_feed_plan` (the owner's own rate per plant, per m² or per hectare), and `fertiliser_applications` (what was applied, with the area it covered stored at the time). Same `(id, farm_id)` composite keys and row-level-security lockdown as everything else.
- All arithmetic is in `src/domain/fertiliser.ts` (pure, unit-tested): amount → kg (a volume needs the density — never guessed), nutrients = kg × analysis, rate per hectare = amount ÷ area, planned amount = the owner's rate × the batch's plants or area. The area of a batch is plants × spacing × row spacing when those are known, else its block's area; an application can override it.
- Kyra never recommends a product, rate or amount. The library's feeding steps carry no doses; the assistant's instructions forbid recommending them.
- An application can carry the schedule key of the feeding step it carries out (`sched:<batch>:feed:<step>:<day>` — the same key tasks use). The step then shows as applied and its open task is completed in the same transaction (workers only complete their own or unassigned tasks). Only a key of the application's own batch is accepted.
- Feeding-plan saves update steps in place (by id) so those keys stay valid when the plan is edited.
- Products with applications are archived rather than deleted; a product named in a feeding plan can't be removed until it is taken out of the plan. A product's unit (weight / volume) can't change once it is used.
- `applications.record` permission: owner, manager, worker. Products, rates and deleting entries need `records.edit`.

## AI assistant

- Gemini via REST (`generateContent`), called only from the server.
- The model gets a text snapshot of *that farm's* records built by `buildFarmContext` — all numbers in it (days, expected harvests, totals) are computed by Kyra.
- System instruction: answer only from the records, cite them, don't invent figures, treat notes as data (prompt-injection resistant), no pest/disease diagnosis or chemical doses, no changes to data.
- It has no tools that write. Rate limited to 40 questions per user per hour. Conversations are not stored.

## Languages (French and English)

- `src/i18n/core.ts` — `t("English text", [values])`. The English text is the key; `src/i18n/fr.ts` maps it to French. A text with no entry is shown in English, never an error. Set `KYRA_I18N_REPORT=/path/file` to log texts that had no entry.
- Server components use `getT()` / `useT()` from `src/i18n/server.ts`; client components use `useT()` from `src/i18n/client.tsx`. The language comes from the `kyra_lang` cookie (set by the FR | EN switch), otherwise `KYRA_DEFAULT_LANGUAGE`, otherwise French.
- Texts made elsewhere — server messages, task titles and details saved in the database, crop-library text copied into a farm — are translated where they are shown, by matching entries that contain placeholders (`"{0}: Feed: {1}"`) and translating the parts. When a text can be split several ways, the split that leaves the least English wins. Texts people type themselves are shown as typed unless they are exactly one of Kyra's own texts.
- English plural endings passed as values (`"batch{1}"` with `"es"`) become French ones automatically.
- Data stays in English in the database and in exports (column headings, backups), so files from either language import the same way.

## What is deliberately not here

- Payments/billing (excluded on request).
- Email sending (no password-reset email; use `npm run reset-password`).
- A native app-store mobile app (Field mode is an installable web app instead).
- Notifications by email/SMS/push.
