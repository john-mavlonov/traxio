-- TRAXIO ClickHouse Migration 002: Postback Logs
CREATE TABLE IF NOT EXISTS traxio.postback_logs (
    id String,
    ts DateTime64(3, 'UTC') DEFAULT now64(3),
    direction LowCardinality(String) DEFAULT 'in', -- in | out
    click_id String DEFAULT '',
    campaign_id String DEFAULT '',
    status LowCardinality(String) DEFAULT '',
    payout Float64 DEFAULT 0,
    url String DEFAULT '',
    http_code Int32 DEFAULT 200,
    response_body String DEFAULT ''
) ENGINE = MergeTree()
PARTITION BY toYYYYMM(ts)
ORDER BY (ts, id)
TTL toDateTime(ts) + INTERVAL 90 DAY;
