ALTER TABLE campaigns
    ADD COLUMN IF NOT EXISTS parameters_json JSONB NOT NULL DEFAULT '[]'::jsonb;
