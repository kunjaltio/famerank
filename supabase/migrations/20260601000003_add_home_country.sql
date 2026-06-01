-- Add home_country: the primary country extracted before any slash in the country field.
-- e.g. "New Zealand/India" → "New Zealand", "USA" → "USA"

ALTER TABLE creators ADD COLUMN IF NOT EXISTS home_country text;

UPDATE creators
   SET home_country = trim(split_part(country, '/', 1))
 WHERE country IS NOT NULL;

CREATE INDEX IF NOT EXISTS creators_home_country_idx ON creators (home_country);
