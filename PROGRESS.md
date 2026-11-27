# Kyra — progress file (for resuming in a new session)

Working copy: /home/user/kyra (no git). Last delivered ZIP: dist/kyra-1.5.0.zip (rescheduling, versioned guides, first part of the new look).
Next version: 1.6.0. Standing rules: starts empty, no invented growing advice, Gemini optional, no payments,
no paid services, no deploy. ZIP = clean source, no secrets/data/node_modules.

## Brief in force ("Make the plantation plan reliable")
1. P1 scheduling bug: moving a batch's dates leaves existing open schedule tasks on the old date.
   One shared reschedule workflow (batch editor, workbook, block reassignment): preview = save calculation,
   update open auto tasks in place, keep done/standalone/manually-moved tasks, surface unclear ones,
   show obsolete steps, one transaction, stale-preview detection. Verify Today, Tasks, field snapshot.
2. P2 versioned crop guide: draft/publish, block/batch override, confirmed stage (observation, who, when),
   guide version saved on work records, source labels. No invented history.
3. P3 tests: two batches same crop; preview cases; guide v1/v2; offline field flow incl. conflict.
Then: typecheck, lint, tests, build, e2e; report honestly; 5-minute demo; ZIP.

## Status
- [x] 1.4.0 delivered.
- [~] UI redesign (user asked: Heirloom standard, simpler, animations). DONE: globals.css tokens/motion,
      Inter font, sidebar shell (layout.tsx, FarmNav.tsx), PageHeader, shorter descriptions, Today page,
      TaskItem. NOT DONE: crop illustrations, schedule timeline look, workbook look, dashboard, landing.
      e2e not yet rerun after redesign.
- [x] P1 done: db/migrations/0006_reschedule.sql, src/server/reschedule.ts (withReschedule: snapshot →
      change → diff → preview/apply in one tx), saveWorkbook + assignBlock use it, ReschedulePreviewDialog
      in Workbook/BatchEditor/PlaceBatch, obsolete badge in TaskItem, phone conflict via task revision.
      tests/integration/reschedule.test.ts (6 tests) pass. e2e for the dialog NOT yet written.
- [x] P2 server + UI: 0007_guides.sql, src/server/guide-core.ts + guides.ts (draft/publish, overrides,
      confirmStage, guide_version_id on logs/harvests/applications/tasks), StageEditor (draft/publish/sources),
      StageConfirm, crop page (?block= override, history), batch page (guide in use, confirm, batch override).
      tests/integration/guides.test.ts (8) pass. e2e NOT yet updated ("Save guide" button is gone).
- [x] P3: tests/e2e/plan.spec.ts (reschedule dialog, guide versions + confirm stage, phone conflict),
      reschedule.test.ts and guides.test.ts. e2e: 27 tests pass on the built-in database.
- [x] docs (CHANGELOG 1.5.0, README, ARCHITECTURE, guide sections "moving" and "versions"), version 1.5.0
- [x] PG16: 169 vitest + 25 e2e (2 sample-farm tests skipped there). dist/kyra-1.5.0.zip built and verified
      from a clean unzip (demo launch 41 s, 169 vitest, 27 e2e).
- [ ] UI redesign remainder: crop illustrations, workbook grid, charts, landing page

## Handy
- Tests: `npx vitest run`, `npx next build && npx playwright test --trace off`.
- Schedule keys: tasks.source_key = `sched:<batchId>:<itemKey>` (cropbook.ts scheduleFor / scheduleKey).

- [x] 1.7.3: home growth slider (GrowthScrubber.tsx), accessible BarChart (title/desc, Show the numbers table, useId gradients), mobile workbook grid (globals.css @media 640px, wb-* classes).
