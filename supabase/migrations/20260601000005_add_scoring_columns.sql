-- Add GRS multiplier to creators.
-- Default 0.50 (no Wikipedia presence). wikipedia_confirmed=true → 1.00.
ALTER TABLE creators
  ADD COLUMN IF NOT EXISTS grs_multiplier numeric(4,2) NOT NULL DEFAULT 0.50;

UPDATE creators SET grs_multiplier = 1.00 WHERE wikipedia_confirmed = true;

-- Add scoring output columns to rankings.
ALTER TABLE rankings
  ADD COLUMN IF NOT EXISTS famerank_score   numeric(15,4),
  ADD COLUMN IF NOT EXISTS global_rank      integer,
  ADD COLUMN IF NOT EXISTS normalised_score numeric(8,2),
  ADD COLUMN IF NOT EXISTS data_source      text
    CHECK (data_source IN ('real', 'estimated'));
