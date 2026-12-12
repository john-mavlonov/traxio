-- TRAXIO PostgreSQL Schema (Production)
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    login TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'admin',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS domains (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    domain TEXT UNIQUE NOT NULL,
    ssl_status TEXT NOT NULL DEFAULT 'active',
    default_campaign_id UUID NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS traffic_sources (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    postback_url TEXT NOT NULL DEFAULT '',
    params_template TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS affiliate_networks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    postback_template TEXT NOT NULL DEFAULT '',
    offer_params TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS offers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    network_id UUID NULL REFERENCES affiliate_networks(id) ON DELETE SET NULL,
    url TEXT NOT NULL,
    country TEXT NOT NULL DEFAULT '',
    payout DOUBLE PRECISION NOT NULL DEFAULT 0,
    daily_cap INT NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS landings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    landing_type TEXT NOT NULL DEFAULT 'local_zip', -- local_zip | redirect | whitepage
    group_name TEXT NOT NULL DEFAULT 'Общие',
    url TEXT NOT NULL DEFAULT '',
    storage_path TEXT NOT NULL DEFAULT '',
    size_bytes BIGINT NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS campaigns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    alias TEXT UNIQUE NOT NULL,
    token TEXT NOT NULL DEFAULT encode(gen_random_bytes(12), 'hex'),
    domain_id UUID NULL REFERENCES domains(id) ON DELETE SET NULL,
    domain_name TEXT NOT NULL DEFAULT '',
    source_id UUID NULL REFERENCES traffic_sources(id) ON DELETE SET NULL,
    source_name TEXT NOT NULL DEFAULT '',
    cost_model TEXT NOT NULL DEFAULT 'cpc', -- cpc | cpm | cpa | revshare
    cost_value DOUBLE PRECISION NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS streams (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    position INT NOT NULL DEFAULT 1,
    name TEXT NOT NULL,
    stream_type TEXT NOT NULL DEFAULT 'regular', -- forced | regular | default
    active BOOLEAN NOT NULL DEFAULT TRUE,
    weight INT NOT NULL DEFAULT 100,
    schema_type TEXT NOT NULL DEFAULT 'landings_offers', -- landings_offers | redirect | action
    action_type TEXT NOT NULL DEFAULT 'redirect_302',
    redirect_url TEXT NOT NULL DEFAULT '',
    landings_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    offers_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    filter_relation TEXT NOT NULL DEFAULT 'AND', -- AND | OR
    filters_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    comment TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_streams_campaign ON streams(campaign_id, position);

CREATE TABLE IF NOT EXISTS custom_filter_options (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    filter_key TEXT NOT NULL,
    label TEXT NOT NULL,
    value TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(filter_key, value)
);

CREATE TABLE IF NOT EXISTS ui_preferences (
    pref_key TEXT PRIMARY KEY,
    pref_value JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS system_settings (
    setting_key TEXT PRIMARY KEY,
    setting_value TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO system_settings (setting_key, setting_value)
VALUES
    ('timezone', 'UTC+3'),
    ('clickhouse_ttl_days', '90')
ON CONFLICT (setting_key) DO NOTHING;
