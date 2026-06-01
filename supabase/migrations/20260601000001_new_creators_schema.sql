-- Replace old YouTube-centric creators table with new schema matching famerank_master CSV.
-- Cascades to rankings and votes (foreign keys on creator_id), then recreates them.

DROP TABLE IF EXISTS votes    CASCADE;
DROP TABLE IF EXISTS rankings CASCADE;
DROP TABLE IF EXISTS creators CASCADE;

-- ─── creators ────────────────────────────────────────────────────────────────
CREATE TABLE creators (
  id                  uuid        PRIMARY KEY DEFAULT uuid_generate_v4(),
  stage_name          text        NOT NULL,
  real_name           text,
  primary_platform    text,
  country             text,
  gender              text,
  est_following       text,                   -- human-readable, e.g. "8M"
  est_following_int   bigint,                 -- numeric for sorting/filtering
  wikipedia_url       text,
  wikipedia_confirmed boolean     NOT NULL DEFAULT false,
  category            text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),

  UNIQUE (stage_name, real_name)              -- safe upsert key
);

CREATE INDEX ON creators (category);
CREATE INDEX ON creators (country);
CREATE INDEX ON creators (gender);
CREATE INDEX ON creators (wikipedia_confirmed);
CREATE INDEX ON creators (est_following_int DESC);

CREATE TRIGGER creators_set_updated_at
  BEFORE UPDATE ON creators
  FOR EACH ROW EXECUTE PROCEDURE set_updated_at();   -- function created in initial migration

-- ─── rankings ────────────────────────────────────────────────────────────────
CREATE TABLE rankings (
  id                     uuid          PRIMARY KEY DEFAULT uuid_generate_v4(),
  creator_id             uuid          NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
  category               text,
  subcategory            text,
  country                text,
  gender                 text,
  rank_position          integer       NOT NULL,
  previous_rank_position integer,
  rank_score             numeric(12,4) NOT NULL,
  period                 text          NOT NULL CHECK (period IN ('weekly', 'monthly', 'alltime')),
  created_at             timestamptz   NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX rankings_unique_scope
  ON rankings (creator_id, period, COALESCE(category,''), COALESCE(country,''), COALESCE(gender,''));

CREATE INDEX ON rankings (period, rank_position);
CREATE INDEX ON rankings (creator_id);
CREATE INDEX ON rankings (category, period, rank_position);
CREATE INDEX ON rankings (country, period, rank_position);

-- ─── votes ───────────────────────────────────────────────────────────────────
CREATE TABLE votes (
  id          uuid        PRIMARY KEY DEFAULT uuid_generate_v4(),
  creator_id  uuid        NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
  voter_ip    text        NOT NULL,   -- SHA-256 hash of raw IP only
  vote_type   text        NOT NULL CHECK (vote_type IN ('up', 'down')),
  category    text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX ON votes (creator_id);
CREATE INDEX ON votes (voter_ip);
CREATE UNIQUE INDEX votes_one_per_ip
  ON votes (creator_id, voter_ip, COALESCE(category, ''));
