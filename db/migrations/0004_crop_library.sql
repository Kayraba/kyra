-- Kyra 1.2: crop profiles, nursery, feeding plans, planned revenue, generated tasks.

-- Crop profile fields (all optional; filled from the library or by the owner).
ALTER TABLE crops ADD COLUMN nursery_days integer CHECK (nursery_days IS NULL OR nursery_days BETWEEN 0 AND 365);
ALTER TABLE crops ADD COLUMN harvest_weeks integer CHECK (harvest_weeks IS NULL OR harvest_weeks BETWEEN 1 AND 520);
ALTER TABLE crops ADD COLUMN yield_per_plant numeric(12,3) CHECK (yield_per_plant IS NULL OR yield_per_plant >= 0);
ALTER TABLE crops ADD COLUMN yield_unit text;
ALTER TABLE crops ADD COLUMN planned_price_minor bigint CHECK (planned_price_minor IS NULL OR planned_price_minor >= 0);
-- Key factors, care tips, problems, harvest tips and picture, as shown on the crop page.
ALTER TABLE crops ADD COLUMN germination_pct integer CHECK (germination_pct IS NULL OR germination_pct BETWEEN 1 AND 100);
ALTER TABLE crops ADD COLUMN profile jsonb;
-- Which library entry the crop came from (null = written by the farm).
ALTER TABLE crops ADD COLUMN library_key text;
-- Seed buying status for the season's order list.
ALTER TABLE crops ADD COLUMN seed_status text NOT NULL DEFAULT 'to_order' CHECK (seed_status IN ('to_order','ordered','received','have'));

-- Date the batch was sown in the nursery (before transplanting). Day counts start here.
ALTER TABLE plantings ADD COLUMN sown_on date;
ALTER TABLE plantings ADD CONSTRAINT plantings_sown_before_planted CHECK (sown_on IS NULL OR planted_on IS NULL OR sown_on <= planted_on);

-- Feeding plan per crop: what to feed and when, counted in days from sowing.
CREATE TABLE crop_feed_plan (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id uuid NOT NULL,
  crop_id uuid NOT NULL,
  position integer NOT NULL,
  day integer NOT NULL CHECK (day BETWEEN -60 AND 3650),
  repeat_every_days integer CHECK (repeat_every_days IS NULL OR repeat_every_days BETWEEN 3 AND 365),
  repeat_until_day integer CHECK (repeat_until_day IS NULL OR repeat_until_day BETWEEN 0 AND 3650),
  stage text,
  feed text NOT NULL CHECK (length(feed) BETWEEN 1 AND 200),
  how text,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (crop_id, farm_id) REFERENCES crops(id, farm_id) ON DELETE CASCADE
);
CREATE INDEX crop_feed_plan_crop_idx ON crop_feed_plan (crop_id, day);

-- Tasks created from a schedule carry a key so the same step is never added twice.
ALTER TABLE tasks ADD COLUMN source_key text;
CREATE UNIQUE INDEX tasks_source_key ON tasks (farm_id, source_key) WHERE source_key IS NOT NULL;

ALTER TABLE crop_feed_plan ENABLE ROW LEVEL SECURITY;
