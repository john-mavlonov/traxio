INSERT INTO system_settings (setting_key, setting_value) VALUES
    ('update_repo_url', 'https://github.com/john-mavlonov/traxio'),
    ('update_auto_check', 'true'),
    ('update_check_interval_min', '10'),
    ('update_github_token', '')
ON CONFLICT (setting_key) DO NOTHING;
