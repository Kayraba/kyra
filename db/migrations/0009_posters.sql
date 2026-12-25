-- Kyra 1.9: posters and flyers. The farm keeps its own posters (PDF or picture) so anyone on
-- the team can open, print, download or share them. Stored in the database so it works on
-- serverless hosts that have no disk.
CREATE TABLE posters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id uuid NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  -- Paper size it was designed for; the print page starts with it.
  paper text NOT NULL DEFAULT 'A4' CHECK (paper IN ('A5','A4','A3','A2','Letter')),
  file bytea NOT NULL CHECK (octet_length(file) BETWEEN 100 AND 6000000),
  mime text NOT NULL CHECK (mime IN ('application/pdf','image/jpeg','image/png','image/webp')),
  file_name text CHECK (file_name IS NULL OR length(file_name) BETWEEN 1 AND 200),
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  UNIQUE (id, farm_id)
);
CREATE INDEX posters_farm_idx ON posters (farm_id, created_at DESC) WHERE archived_at IS NULL;

ALTER TABLE posters ENABLE ROW LEVEL SECURITY;
