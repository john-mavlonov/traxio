package config

import "os"

type Config struct {
	Port               string
	PostgresDSN        string
	ClickHouseAddr     string
	ClickHouseDB       string
	ClickHouseUser     string
	ClickHousePassword string
	RedisAddr          string
	JWTSecret          string
	AdminLogin         string
	AdminPassword      string
	StorageDir         string
	GeoIPCityDB        string
	GeoIPASNDB         string
}

func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func Load() *Config {
	return &Config{
		Port:               envOr("PORT", "8080"),
		PostgresDSN:        envOr("POSTGRES_DSN", "postgres://traxio:traxio_secret_change_me@localhost:5432/traxio?sslmode=disable"),
		ClickHouseAddr:     envOr("CLICKHOUSE_ADDR", "localhost:9000"),
		ClickHouseDB:       envOr("CLICKHOUSE_DB", "traxio"),
		ClickHouseUser:     envOr("CLICKHOUSE_USER", "traxio"),
		ClickHousePassword: envOr("CLICKHOUSE_PASSWORD", "traxio_ch_secret"),
		RedisAddr:          envOr("REDIS_ADDR", "localhost:6379"),
		JWTSecret:          envOr("JWT_SECRET", "change_this_jwt_secret_in_production_64chars"),
		AdminLogin:         envOr("ADMIN_LOGIN", "admin"),
		AdminPassword:      envOr("ADMIN_PASSWORD", "admin123"),
		StorageDir:         envOr("STORAGE_DIR", "./storage"),
		GeoIPCityDB:        envOr("GEOIP_CITY_DB", "./storage/geoip/GeoLite2-City.mmdb"),
		GeoIPASNDB:         envOr("GEOIP_ASN_DB", "./storage/geoip/GeoLite2-ASN.mmdb"),
	}
}
