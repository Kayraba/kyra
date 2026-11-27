-- Kyra 1.5: versioned growing guides, stage confirmations, and the guide version kept with work records.

-- A guide version is a frozen copy of the stages. Drafts are never shown to workers.
-- scope 'crop' = the crop's own guide; 'block' = an override for that crop in one block;
-- 'batch' = an override for one planting batch.
CREATE TABLE guide_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id uuid NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  crop_id uuid NOT NULL,
  scope text NOT NULL DEFAULT 'crop' CHECK (scope IN ('crop','block','batch')),
  block_id uuid,
  planting_id uuid,
  version integer NOT NULL CHECK (version >= 1),
  status text NOT NULL CHECK (status IN ('draft','published')),
  -- [{id, name, startsDay, instructions, workerChecks, askOwnerWhen, source, sourceNote}]
  stages jsonb NOT NULL DEFAULT '[]',
  note text,
  -- true for the copy made of a guide that existed before versions: who published it and when is not known.
  migrated boolean NOT NULL DEFAULT false,
  -- false for a guide copied from the crop library that the owner has not published a version of yet
  reviewed boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  published_by uuid REFERENCES users(id) ON DELETE SET NULL,
  published_at timestamptz,
  UNIQUE (id, farm_id),
  FOREIGN KEY (crop_id, farm_id) REFERENCES crops(id, farm_id) ON DELETE CASCADE,
  FOREIGN KEY (block_id, farm_id) REFERENCES blocks(id, farm_id),
  FOREIGN KEY (planting_id, farm_id) REFERENCES plantings(id, farm_id),
  CHECK ((scope = 'crop' AND block_id IS NULL AND planting_id IS NULL) OR (scope = 'block' AND block_id IS NOT NULL AND planting_id IS NULL) OR (scope = 'batch' AND planting_id IS NOT NULL AND block_id IS NULL))
);
CREATE UNIQUE INDEX guide_versions_number ON guide_versions (farm_id, crop_id, scope, COALESCE(block_id, planting_id, crop_id), version);
CREATE UNIQUE INDEX guide_versions_one_draft ON guide_versions (farm_id, crop_id, scope, COALESCE(block_id, planting_id, crop_id)) WHERE status = 'draft';

-- Existing guides become version 1 as they are. No publish date or author is made up for them.
INSERT INTO guide_versions (farm_id, crop_id, scope, version, status, stages, migrated, note)
SELECT s.farm_id, s.crop_id, 'crop', 1, 'published',
       jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'startsDay', s.starts_day, 'instructions', s.instructions,
                                    'workerChecks', s.worker_checks, 'askOwnerWhen', s.ask_owner_when, 'source', NULL, 'sourceNote', NULL)
                 ORDER BY s.starts_day, s.position),
       true, 'The guide as it was when versions were introduced.'
  FROM crop_stages s GROUP BY s.farm_id, s.crop_id;

-- What the owner or a manager saw in the field: the stage a batch is really in.
CREATE TABLE stage_confirmations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id uuid NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  planting_id uuid NOT NULL,
  stage_id text NOT NULL,
  stage_name text NOT NULL,
  guide_version_id uuid,
  observation text NOT NULL CHECK (length(observation) BETWEEN 1 AND 2000),
  confirmed_on date NOT NULL,
  confirmed_by uuid REFERENCES users(id) ON DELETE SET NULL,
  -- set when someone goes back to the calendar estimate; the record itself is kept
  withdrawn_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (planting_id, farm_id) REFERENCES plantings(id, farm_id),
  FOREIGN KEY (guide_version_id, farm_id) REFERENCES guide_versions(id, farm_id)
);
CREATE INDEX stage_confirmations_batch ON stage_confirmations (farm_id, planting_id, created_at DESC);

-- Which published guide version applied when the work was recorded. NULL on older records: not known.
ALTER TABLE field_logs ADD COLUMN guide_version_id uuid;
ALTER TABLE harvests ADD COLUMN guide_version_id uuid;
ALTER TABLE fertiliser_applications ADD COLUMN guide_version_id uuid;
ALTER TABLE tasks ADD COLUMN done_guide_version_id uuid;

ALTER TABLE guide_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE stage_confirmations ENABLE ROW LEVEL SECURITY;
