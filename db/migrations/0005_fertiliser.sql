-- Kyra 1.4: fertiliser products, the owner's own rates on feeding steps, and recorded applications.

-- The farm's own fertiliser products (nothing preloaded). Analysis as printed on the bag:
-- N, P2O5 and K2O in % by weight.
CREATE TABLE fertilisers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id uuid NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  form text NOT NULL DEFAULT 'granular' CHECK (form IN ('granular','liquid','organic','foliar','other')),
  n_pct numeric(5,2) NOT NULL DEFAULT 0 CHECK (n_pct BETWEEN 0 AND 100),
  p_pct numeric(5,2) NOT NULL DEFAULT 0 CHECK (p_pct BETWEEN 0 AND 100),
  k_pct numeric(5,2) NOT NULL DEFAULT 0 CHECK (k_pct BETWEEN 0 AND 100),
  other_nutrients text,
  unit text NOT NULL DEFAULT 'kg' CHECK (unit IN ('kg','L')),
  density_kg_l numeric(6,3) CHECK (density_kg_l IS NULL OR density_kg_l > 0),
  notes text,
  revision integer NOT NULL DEFAULT 1,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, farm_id),
  CHECK (n_pct + p_pct + k_pct <= 100)
);
CREATE UNIQUE INDEX fertilisers_name_key ON fertilisers (farm_id, lower(name)) WHERE archived_at IS NULL;

-- The owner's own product and rate for a feeding step (optional). Kyra multiplies, it never suggests a rate.
--   rate_basis 'plant' → g (or mL) per plant · 'm2' → g (or mL) per m² · 'ha' → kg (or L) per hectare
ALTER TABLE crop_feed_plan ADD COLUMN fertiliser_id uuid;
ALTER TABLE crop_feed_plan ADD COLUMN rate numeric(12,3) CHECK (rate IS NULL OR rate > 0);
ALTER TABLE crop_feed_plan ADD COLUMN rate_basis text CHECK (rate_basis IS NULL OR rate_basis IN ('plant','m2','ha'));
ALTER TABLE crop_feed_plan ADD CONSTRAINT crop_feed_plan_fertiliser_fk FOREIGN KEY (fertiliser_id, farm_id) REFERENCES fertilisers(id, farm_id);
ALTER TABLE crop_feed_plan ADD CONSTRAINT crop_feed_plan_rate_complete CHECK ((rate IS NULL) = (rate_basis IS NULL) AND (rate IS NULL OR fertiliser_id IS NOT NULL));

-- What was actually applied, where and when.
CREATE TABLE fertiliser_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id uuid NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  applied_on date NOT NULL,
  fertiliser_id uuid NOT NULL,
  planting_id uuid,
  block_id uuid,
  amount numeric(14,3) NOT NULL CHECK (amount > 0),
  unit text NOT NULL CHECK (unit IN ('kg','g','t','L','mL')),
  area_m2 numeric(14,2) CHECK (area_m2 IS NULL OR area_m2 > 0),
  area_source text CHECK (area_source IS NULL OR area_source IN ('entered','spacing','block')),
  method text NOT NULL DEFAULT 'side_dress' CHECK (method IN ('base','side_dress','broadcast','fertigation','foliar','other')),
  schedule_key text,
  notes text,
  idempotency_key text,
  recorded_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (planting_id IS NOT NULL OR block_id IS NOT NULL),
  CHECK ((area_m2 IS NULL) = (area_source IS NULL)),
  FOREIGN KEY (fertiliser_id, farm_id) REFERENCES fertilisers(id, farm_id),
  FOREIGN KEY (planting_id, farm_id) REFERENCES plantings(id, farm_id),
  FOREIGN KEY (block_id, farm_id) REFERENCES blocks(id, farm_id)
);
CREATE INDEX fertiliser_applications_farm_idx ON fertiliser_applications (farm_id, applied_on DESC);
CREATE INDEX fertiliser_applications_planting_idx ON fertiliser_applications (farm_id, planting_id);
CREATE INDEX fertiliser_applications_schedule_idx ON fertiliser_applications (farm_id, schedule_key) WHERE schedule_key IS NOT NULL;
CREATE UNIQUE INDEX fertiliser_applications_idem_key ON fertiliser_applications (farm_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

ALTER TABLE fertilisers ENABLE ROW LEVEL SECURITY;
ALTER TABLE fertiliser_applications ENABLE ROW LEVEL SECURITY;
