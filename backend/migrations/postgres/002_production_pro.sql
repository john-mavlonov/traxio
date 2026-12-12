-- TRAXIO PostgreSQL Migration 002: Groups, 2FA, Audit Logs, Secret Admin Path
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS group_name TEXT NOT NULL DEFAULT 'Общие';
ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_secret TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_enabled BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor TEXT NOT NULL DEFAULT 'admin',
    action TEXT NOT NULL,
    entity TEXT NOT NULL DEFAULT '',
    details TEXT NOT NULL DEFAULT '',
    ip TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);

INSERT INTO system_settings (setting_key, setting_value)
VALUES ('admin_path', '/admin')
ON CONFLICT (setting_key) DO NOTHING;
