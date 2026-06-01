-- Stores per-platform follower counts fetched from external APIs.
-- weighted_count applies a platform weight multiplier (e.g. 1.5× for YouTube).

CREATE TABLE platform_followers (
  id             uuid          PRIMARY KEY DEFAULT uuid_generate_v4(),
  creator_id     uuid          NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
  platform       text          NOT NULL,
  follower_count bigint        NOT NULL,
  weighted_count numeric(15,2) NOT NULL,
  source         text          NOT NULL,
  fetched_at     timestamptz   NOT NULL DEFAULT now(),

  UNIQUE (creator_id, platform)
);

CREATE INDEX ON platform_followers (creator_id);
CREATE INDEX ON platform_followers (platform);
