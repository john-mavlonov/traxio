ALTER TABLE traxio.clicks
    ADD COLUMN IF NOT EXISTS raw_request String DEFAULT '';
