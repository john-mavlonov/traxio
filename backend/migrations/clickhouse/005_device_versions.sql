ALTER TABLE traxio.clicks
  ADD COLUMN IF NOT EXISTS os_version String DEFAULT '',
  ADD COLUMN IF NOT EXISTS browser_version String DEFAULT '';
