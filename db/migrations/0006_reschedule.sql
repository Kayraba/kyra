-- Kyra 1.5: schedule tasks follow their batch.
-- scheduled_on: the date the batch's schedule gave this task when it was created or last moved with
--   the batch. due_on <> scheduled_on means someone moved the task by hand (kept when the batch moves).
--   NULL on tasks from before this version: Kyra can't tell, so they are shown for review, not guessed.
-- schedule_state 'obsolete': the step no longer exists in the batch's schedule; shown as such until
--   someone removes the task or keeps it as an ordinary task.
ALTER TABLE tasks ADD COLUMN scheduled_on date;
ALTER TABLE tasks ADD COLUMN schedule_state text CHECK (schedule_state IS NULL OR schedule_state IN ('obsolete'));
ALTER TABLE tasks ADD COLUMN revision integer NOT NULL DEFAULT 1;
