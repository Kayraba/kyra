-- Kyra initial schema. PostgreSQL 15+ (also runs on the embedded PGlite database).
-- Every farm-owned table carries farm_id, and child rows reference parents with
-- (id, farm_id) composite keys so a record can never point at another farm's data.

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  name text NOT NULL,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT users_email_lower CHECK (email = lower(email))
);
CREATE UNIQUE INDEX users_email_key ON users (email);

CREATE TABLE sessions (
  id text PRIMARY KEY,               -- SHA-256 of the cookie token; raw token never stored
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

CREATE TABLE farms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  location text,
  timezone text NOT NULL DEFAULT 'UTC',
  area_unit text NOT NULL DEFAULT 'm2' CHECK (area_unit IN ('m2','ha','acre')),
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE memberships (
  farm_id uuid NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner','manager','worker','viewer')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (farm_id, user_id)
);
CREATE INDEX memberships_user_idx ON memberships (user_id);

CREATE TABLE invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id uuid NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  role text NOT NULL CHECK (role IN ('manager','worker','viewer')),
  note text,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  accepted_by uuid REFERENCES users(id) ON DELETE SET NULL,
  accepted_at timestamptz,
  revoked_at timestamptz
);
CREATE INDEX invites_farm_idx ON invites (farm_id);

CREATE TABLE blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id uuid NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  area numeric(14,4) CHECK (area IS NULL OR area >= 0),
  area_unit text NOT NULL DEFAULT 'm2' CHECK (area_unit IN ('m2','ha','acre')),
  kind text,
  notes text,
  revision integer NOT NULL DEFAULT 1,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, farm_id)
);
CREATE UNIQUE INDEX blocks_name_key ON blocks (farm_id, lower(name)) WHERE archived_at IS NULL;

-- Reusable crop knowledge, written by the farm (nothing is pre-filled).
CREATE TABLE crops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id uuid NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  variety text NOT NULL DEFAULT '',
  family text,
  days_to_harvest integer CHECK (days_to_harvest IS NULL OR days_to_harvest BETWEEN 1 AND 3650),
  spacing_cm numeric(10,2) CHECK (spacing_cm IS NULL OR spacing_cm > 0),
  row_spacing_cm numeric(10,2) CHECK (row_spacing_cm IS NULL OR row_spacing_cm > 0),
  watering text,
  notes text,
  revision integer NOT NULL DEFAULT 1,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, farm_id)
);
CREATE UNIQUE INDEX crops_name_key ON crops (farm_id, lower(name), lower(variety)) WHERE archived_at IS NULL;

-- The owner's own stage-by-stage instructions for a crop.
CREATE TABLE crop_stages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id uuid NOT NULL,
  crop_id uuid NOT NULL,
  position integer NOT NULL,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  starts_day integer NOT NULL CHECK (starts_day BETWEEN 0 AND 3650),
  instructions text,
  worker_checks text,
  ask_owner_when text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (crop_id, farm_id) REFERENCES crops(id, farm_id) ON DELETE CASCADE
);
CREATE INDEX crop_stages_crop_idx ON crop_stages (crop_id, starts_day);

-- One planting batch = one sowing/planting event. Batches never share mutable fields.
CREATE TABLE plantings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id uuid NOT NULL,
  crop_id uuid NOT NULL,
  block_id uuid,
  batch_code text NOT NULL CHECK (length(batch_code) BETWEEN 1 AND 60),
  planted_on date,
  quantity numeric(14,3) CHECK (quantity IS NULL OR quantity >= 0),
  quantity_unit text,
  spacing_cm numeric(10,2) CHECK (spacing_cm IS NULL OR spacing_cm > 0),
  row_spacing_cm numeric(10,2) CHECK (row_spacing_cm IS NULL OR row_spacing_cm > 0),
  watering text,
  expected_harvest_on date,          -- explicit override; otherwise computed from the crop
  status text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','growing','harvesting','finished','failed')),
  notes text,
  revision integer NOT NULL DEFAULT 1,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, farm_id),
  FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE,
  FOREIGN KEY (crop_id, farm_id) REFERENCES crops(id, farm_id),
  FOREIGN KEY (block_id, farm_id) REFERENCES blocks(id, farm_id)
);
CREATE UNIQUE INDEX plantings_code_key ON plantings (farm_id, lower(batch_code)) WHERE archived_at IS NULL;
CREATE INDEX plantings_crop_idx ON plantings (farm_id, crop_id);

CREATE TABLE tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id uuid NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  details text,
  due_on date,
  assigned_to uuid REFERENCES users(id) ON DELETE SET NULL,
  block_id uuid,
  planting_id uuid,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','done')),
  done_at timestamptz,
  done_by uuid REFERENCES users(id) ON DELETE SET NULL,
  completion_note text,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (block_id, farm_id) REFERENCES blocks(id, farm_id),
  FOREIGN KEY (planting_id, farm_id) REFERENCES plantings(id, farm_id)
);
CREATE INDEX tasks_due_idx ON tasks (farm_id, status, due_on);

CREATE TABLE harvests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id uuid NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  planting_id uuid NOT NULL,
  harvested_on date NOT NULL,
  quantity numeric(14,3) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL CHECK (length(unit) BETWEEN 1 AND 30),
  grade text,
  notes text,
  idempotency_key text,
  recorded_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (planting_id, farm_id) REFERENCES plantings(id, farm_id)
);
CREATE INDEX harvests_planting_idx ON harvests (farm_id, planting_id);
CREATE UNIQUE INDEX harvests_idem_key ON harvests (farm_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

-- Field log: what someone saw or did (watering, scouting, soil, weather damage...)
CREATE TABLE field_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id uuid NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  planting_id uuid,
  block_id uuid,
  logged_on date NOT NULL,
  kind text NOT NULL CHECK (kind IN ('observation','watering','feeding','spraying','problem','question','other')),
  note text NOT NULL CHECK (length(note) BETWEEN 1 AND 4000),
  needs_owner boolean NOT NULL DEFAULT false,
  resolved_at timestamptz,
  recorded_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (block_id, farm_id) REFERENCES blocks(id, farm_id),
  FOREIGN KEY (planting_id, farm_id) REFERENCES plantings(id, farm_id)
);
CREATE INDEX field_logs_farm_idx ON field_logs (farm_id, logged_on DESC);

CREATE TABLE audit_events (
  id bigserial PRIMARY KEY,
  farm_id uuid REFERENCES farms(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity text NOT NULL,
  entity_id text,
  detail jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_farm_idx ON audit_events (farm_id, created_at DESC);
