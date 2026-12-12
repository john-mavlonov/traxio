ALTER TABLE traxio.clicks ADD COLUMN IF NOT EXISTS x_requested_with String DEFAULT '';
ALTER TABLE traxio.clicks ADD COLUMN IF NOT EXISTS mobile_operator LowCardinality(String) DEFAULT '';
