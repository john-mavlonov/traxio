-- TRAXIO ClickHouse OLAP Schema (Production)
CREATE DATABASE IF NOT EXISTS traxio;

CREATE TABLE IF NOT EXISTS traxio.clicks (
    click_id String,
    ts DateTime64(3, 'UTC') DEFAULT now64(3),
    campaign_id String,
    campaign_name LowCardinality(String),
    stream_id String,
    stream_name LowCardinality(String),
    landing_id String DEFAULT '',
    landing_name LowCardinality(String) DEFAULT '',
    offer_id String DEFAULT '',
    offer_name LowCardinality(String) DEFAULT '',
    source_name LowCardinality(String) DEFAULT '',
    domain LowCardinality(String) DEFAULT '',

    ip String,
    country LowCardinality(String) DEFAULT '__unknown__',
    region LowCardinality(String) DEFAULT '__unknown__',
    city LowCardinality(String) DEFAULT '__unknown__',
    isp LowCardinality(String) DEFAULT '__unknown__',
    connection_type LowCardinality(String) DEFAULT '__unknown__',

    device_type LowCardinality(String) DEFAULT '__unknown__',
    device_model LowCardinality(String) DEFAULT '__unknown__',
    os LowCardinality(String) DEFAULT '__unknown__',
    browser LowCardinality(String) DEFAULT '__unknown__',
    language LowCardinality(String) DEFAULT '__unknown__',
    user_agent String DEFAULT '',
    referer String DEFAULT '',
    site LowCardinality(String) DEFAULT '',

    sub_id_1 String DEFAULT '',
    sub_id_2 String DEFAULT '',
    sub_id_3 String DEFAULT '',
    sub_id_4 String DEFAULT '',
    sub_id_5 String DEFAULT '',
    keyword String DEFAULT '',

    is_unique_campaign UInt8 DEFAULT 1,
    is_unique_stream UInt8 DEFAULT 1,
    is_unique_global UInt8 DEFAULT 1,
    is_bot UInt8 DEFAULT 0,
    is_proxy UInt8 DEFAULT 0,
    is_empty_referer UInt8 DEFAULT 0,
    lp_viewed UInt8 DEFAULT 0,
    lp_clicked UInt8 DEFAULT 0,

    verdict LowCardinality(String) DEFAULT 'allowed',
    verdict_reason String DEFAULT '',
    destination String DEFAULT '',
    cost Float64 DEFAULT 0,
    latency_ms Float32 DEFAULT 0
) ENGINE = MergeTree()
PARTITION BY toYYYYMM(ts)
ORDER BY (campaign_id, ts, click_id)
TTL toDateTime(ts) + INTERVAL 90 DAY;

CREATE TABLE IF NOT EXISTS traxio.conversions (
    click_id String,
    tid String DEFAULT '',
    ts DateTime64(3, 'UTC') DEFAULT now64(3),
    campaign_id String DEFAULT '',
    offer_id String DEFAULT '',
    status LowCardinality(String) DEFAULT 'lead', -- registration | lead | sale | deposit | rejected | trash
    payout Float64 DEFAULT 0,
    currency LowCardinality(String) DEFAULT 'USD'
) ENGINE = ReplacingMergeTree(ts)
PARTITION BY toYYYYMM(ts)
ORDER BY (click_id, tid, status);

CREATE TABLE IF NOT EXISTS traxio.lp_clicks (
    click_id String,
    ts DateTime64(3, 'UTC') DEFAULT now64(3),
    campaign_id String DEFAULT '',
    landing_id String DEFAULT '',
    offer_id String DEFAULT ''
) ENGINE = MergeTree()
PARTITION BY toYYYYMM(ts)
ORDER BY (campaign_id, ts, click_id)
TTL toDateTime(ts) + INTERVAL 90 DAY;
