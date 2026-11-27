-- Kyra 1.6: week board (time estimates), beds and the crop map, seed lots with a stock ledger,
-- titled observations with a photo, and the climate summary used for maturity estimates.

-- How long the job is expected to take, in minutes. NULL = not estimated (never guessed).
ALTER TABLE tasks ADD COLUMN estimate_minutes integer CHECK (estimate_minutes IS NULL OR estimate_minutes BETWEEN 1 AND 6000);

-- Beds: a block can be divided into numbered beds; a planting takes a run of them.
ALTER TABLE blocks ADD COLUMN bed_count integer CHECK (bed_count IS NULL OR bed_count BETWEEN 1 AND 500);
-- bed_span: how many beds the planting needs (asked for by the grower; default 1 when placed).
-- bed_from: the first bed it sits in. NULL = not placed on a bed yet.
ALTER TABLE plantings ADD COLUMN bed_span integer CHECK (bed_span IS NULL OR bed_span BETWEEN 1 AND 500);
ALTER TABLE plantings ADD COLUMN bed_from integer CHECK (bed_from IS NULL OR bed_from BETWEEN 1 AND 500);
ALTER TABLE plantings ADD CONSTRAINT plantings_bed_needs_block CHECK (bed_from IS NULL OR block_id IS NOT NULL);

-- A planting moved to another block (workbook, batch editor, block finder) leaves its old beds behind.
CREATE FUNCTION kyra_clear_beds_on_block_change() RETURNS trigger LANGUAGE plpgsql AS $kyra$
BEGIN
  IF NEW.block_id IS DISTINCT FROM OLD.block_id AND NEW.bed_from IS NOT DISTINCT FROM OLD.bed_from THEN
    NEW.bed_from := NULL;
  END IF;
  RETURN NEW;
END
$kyra$;
CREATE TRIGGER plantings_clear_beds BEFORE UPDATE ON plantings FOR EACH ROW EXECUTE FUNCTION kyra_clear_beds_on_block_change();

-- Observations: a short title and one small photo (shrunk on the phone before upload).
ALTER TABLE field_logs ADD COLUMN title text CHECK (title IS NULL OR length(title) BETWEEN 1 AND 160);
ALTER TABLE field_logs ADD COLUMN photo bytea;
ALTER TABLE field_logs ADD COLUMN photo_mime text CHECK (photo_mime IS NULL OR photo_mime IN ('image/jpeg','image/png','image/webp'));
ALTER TABLE field_logs ADD CONSTRAINT field_logs_photo_complete CHECK ((photo IS NULL) = (photo_mime IS NULL));
ALTER TABLE field_logs ADD CONSTRAINT field_logs_photo_size CHECK (photo IS NULL OR octet_length(photo) <= 1500000);

-- Seed lots: what was bought, from whom, and when it stops being good. Nothing is preloaded.
CREATE TABLE seed_lots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id uuid NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  crop_id uuid NOT NULL,
  supplier text,
  lot_number text,
  unit text NOT NULL DEFAULT 'seeds' CHECK (unit IN ('seeds','g')),
  purchased_on date,
  expires_on date,
  organic boolean NOT NULL DEFAULT false,
  treated boolean NOT NULL DEFAULT false,
  pelleted boolean NOT NULL DEFAULT false,
  notes text,
  archived_at timestamptz,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, farm_id),
  FOREIGN KEY (crop_id, farm_id) REFERENCES crops(id, farm_id)
);
CREATE INDEX seed_lots_crop_idx ON seed_lots (farm_id, crop_id);

-- The ledger: every change to a lot's stock. The balance is always the sum of the changes.
--   purchase   seeds received            (+)
--   seeding    used for a planting       (−)  source_key 'task:<taskId>' when ticking a sowing task did it
--   adjustment a count correction        (±)
CREATE TABLE seed_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id uuid NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  lot_id uuid NOT NULL,
  moved_on date NOT NULL,
  kind text NOT NULL CHECK (kind IN ('purchase','seeding','adjustment')),
  change numeric(14,2) NOT NULL CHECK (change <> 0),
  planting_id uuid,
  source_key text,
  note text,
  recorded_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (lot_id, farm_id) REFERENCES seed_lots(id, farm_id) ON DELETE CASCADE,
  FOREIGN KEY (planting_id, farm_id) REFERENCES plantings(id, farm_id)
);
CREATE INDEX seed_movements_lot_idx ON seed_movements (farm_id, lot_id, moved_on);
CREATE UNIQUE INDEX seed_movements_source_key ON seed_movements (farm_id, lot_id, source_key) WHERE source_key IS NOT NULL;

-- Last year's daily temperatures at the farm, summarised by month, for maturity estimates.
CREATE TABLE climate_cache (
  farm_id uuid PRIMARY KEY REFERENCES farms(id) ON DELETE CASCADE,
  provider text NOT NULL,
  latitude double precision NOT NULL,
  longitude double precision NOT NULL,
  fetched_at timestamptz NOT NULL,
  payload jsonb NOT NULL
);

ALTER TABLE seed_lots ENABLE ROW LEVEL SECURITY;
ALTER TABLE seed_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE climate_cache ENABLE ROW LEVEL SECURITY;
