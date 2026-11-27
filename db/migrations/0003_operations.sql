-- Kyra 1.1: money, location/weather, map boundaries, block clearing dates, offline sync keys.

ALTER TABLE farms ADD COLUMN currency text NOT NULL DEFAULT 'EUR' CHECK (currency ~ '^[A-Z]{3}$');
ALTER TABLE farms ADD COLUMN latitude double precision CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90);
ALTER TABLE farms ADD COLUMN longitude double precision CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180);
-- Owner-editable settings: weather alert thresholds, rotation gap, feature switches.
ALTER TABLE farms ADD COLUMN settings jsonb NOT NULL DEFAULT '{}'::jsonb;

-- GeoJSON Polygon geometry (WGS84 lon/lat) drawn on the farm map.
ALTER TABLE blocks ADD COLUMN boundary jsonb;

-- When the block becomes free again. NULL = still occupied (e.g. trees) or not known.
ALTER TABLE plantings ADD COLUMN ends_on date;
ALTER TABLE plantings ADD CONSTRAINT plantings_ends_after CHECK (ends_on IS NULL OR planted_on IS NULL OR ends_on >= planted_on);

-- Offline field mode sends each note with a unique key so a retry never duplicates it.
ALTER TABLE field_logs ADD COLUMN idempotency_key text;
CREATE UNIQUE INDEX field_logs_idem_key ON field_logs (farm_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

CREATE TABLE customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id uuid NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 160),
  contact text,
  notes text,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, farm_id)
);
CREATE UNIQUE INDEX customers_name_key ON customers (farm_id, lower(name)) WHERE archived_at IS NULL;

-- Money is stored as whole minor units (e.g. cents / kuruş) in bigint: never floating point.
CREATE TABLE sales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id uuid NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  number integer NOT NULL,
  customer_id uuid,
  sold_on date NOT NULL,
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  total_minor bigint NOT NULL CHECK (total_minor >= 0),
  paid_minor bigint NOT NULL DEFAULT 0 CHECK (paid_minor >= 0),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','cancelled')),
  notes text,
  idempotency_key text,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, farm_id),
  UNIQUE (farm_id, number),
  CHECK (paid_minor <= total_minor),
  FOREIGN KEY (customer_id, farm_id) REFERENCES customers(id, farm_id)
);
CREATE UNIQUE INDEX sales_idem_key ON sales (farm_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX sales_date_idx ON sales (farm_id, sold_on);

CREATE TABLE sale_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id uuid NOT NULL,
  sale_id uuid NOT NULL,
  position integer NOT NULL,
  crop_id uuid,
  planting_id uuid,
  description text NOT NULL CHECK (length(description) BETWEEN 1 AND 200),
  quantity numeric(14,3) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL CHECK (length(unit) BETWEEN 1 AND 30),
  unit_price_minor bigint NOT NULL CHECK (unit_price_minor >= 0),
  line_total_minor bigint NOT NULL CHECK (line_total_minor >= 0),
  FOREIGN KEY (sale_id, farm_id) REFERENCES sales(id, farm_id) ON DELETE CASCADE,
  FOREIGN KEY (crop_id, farm_id) REFERENCES crops(id, farm_id),
  FOREIGN KEY (planting_id, farm_id) REFERENCES plantings(id, farm_id)
);
CREATE INDEX sale_lines_sale_idx ON sale_lines (sale_id);

CREATE TABLE expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id uuid NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  spent_on date NOT NULL,
  category text NOT NULL CHECK (length(category) BETWEEN 1 AND 60),
  description text NOT NULL CHECK (length(description) BETWEEN 1 AND 200),
  supplier text,
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  crop_id uuid,
  planting_id uuid,
  block_id uuid,
  idempotency_key text,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (crop_id, farm_id) REFERENCES crops(id, farm_id),
  FOREIGN KEY (planting_id, farm_id) REFERENCES plantings(id, farm_id),
  FOREIGN KEY (block_id, farm_id) REFERENCES blocks(id, farm_id)
);
CREATE UNIQUE INDEX expenses_idem_key ON expenses (farm_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX expenses_date_idx ON expenses (farm_id, spent_on);

-- Last forecast per farm, so the page still works when the provider is down.
CREATE TABLE weather_cache (
  farm_id uuid PRIMARY KEY REFERENCES farms(id) ON DELETE CASCADE,
  provider text NOT NULL,
  latitude double precision NOT NULL,
  longitude double precision NOT NULL,
  fetched_at timestamptz NOT NULL,
  payload jsonb NOT NULL
);

ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE sale_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE weather_cache ENABLE ROW LEVEL SECURITY;
