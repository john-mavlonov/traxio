INSERT INTO system_settings (setting_key, setting_value)
VALUES ('domain_check_interval_min', '10')
ON CONFLICT (setting_key) DO NOTHING;
