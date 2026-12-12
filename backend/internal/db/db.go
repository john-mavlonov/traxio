package db

import (
	"context"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/ClickHouse/clickhouse-go/v2"
	"github.com/ClickHouse/clickhouse-go/v2/lib/driver"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"
	"golang.org/x/crypto/bcrypt"

	"traxio/internal/config"
)

type Store struct {
	PG    *pgxpool.Pool
	CH    driver.Conn
	Redis *redis.Client
}

func Connect(ctx context.Context, cfg *config.Config) (*Store, error) {
	pgPool, err := pgxpool.New(ctx, cfg.PostgresDSN)
	if err != nil {
		return nil, fmt.Errorf("postgres connect: %w", err)
	}
	if err := pgPool.Ping(ctx); err != nil {
		return nil, fmt.Errorf("postgres ping: %w", err)
	}

	chConn, err := clickhouse.Open(&clickhouse.Options{
		Addr: []string{cfg.ClickHouseAddr},
		Auth: clickhouse.Auth{
			Database: cfg.ClickHouseDB,
			Username: cfg.ClickHouseUser,
			Password: cfg.ClickHousePassword,
		},
		Settings: clickhouse.Settings{
			"max_execution_time": 30,
		},
		DialTimeout: 10 * time.Second,
	})
	if err != nil {
		return nil, fmt.Errorf("clickhouse open: %w", err)
	}
	if err := chConn.Ping(ctx); err != nil {
		return nil, fmt.Errorf("clickhouse ping: %w", err)
	}

	rdb := redis.NewClient(&redis.Options{
		Addr: cfg.RedisAddr,
	})
	if err := rdb.Ping(ctx).Err(); err != nil {
		return nil, fmt.Errorf("redis ping: %w", err)
	}

	s := &Store{PG: pgPool, CH: chConn, Redis: rdb}
	if err := s.RunMigrations(ctx); err != nil {
		log.Printf("migration warning: %v", err)
	}
	if err := s.EnsureAdminUser(ctx, cfg.AdminLogin, cfg.AdminPassword); err != nil {
		return nil, fmt.Errorf("ensure admin: %w", err)
	}
	return s, nil
}

func (s *Store) RunMigrations(ctx context.Context) error {
	pgFiles, _ := filepath.Glob(filepath.Join("migrations", "postgres", "*.sql"))
	for _, f := range pgFiles {
		pgSQL, err := os.ReadFile(f)
		if err == nil {
			if _, err := s.PG.Exec(ctx, string(pgSQL)); err != nil {
				log.Printf("pg migrate %s notice: %v", f, err)
			}
		}
	}
	chFiles, _ := filepath.Glob(filepath.Join("migrations", "clickhouse", "*.sql"))
	for _, f := range chFiles {
		chSQL, err := os.ReadFile(f)
		if err == nil {
			for _, stmt := range strings.Split(string(chSQL), ";") {
				stmt = strings.TrimSpace(stmt)
				if stmt == "" {
					continue
				}
				if err := s.CH.Exec(ctx, stmt); err != nil {
					log.Printf("ch stmt notice (%s): %v", f, err)
				}
			}
		}
	}
	return nil
}

func (s *Store) EnsureAdminUser(ctx context.Context, login, password string) error {
	var exists bool
	if err := s.PG.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM users WHERE login = $1)`, login).Scan(&exists); err != nil {
		return err
	}
	if exists {
		return nil
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return err
	}
	_, err = s.PG.Exec(ctx, `INSERT INTO users (login, password_hash, role) VALUES ($1, $2, 'admin')`, login, string(hash))
	return err
}

func (s *Store) Close() {
	if s.PG != nil {
		s.PG.Close()
	}
	if s.CH != nil {
		_ = s.CH.Close()
	}
	if s.Redis != nil {
		_ = s.Redis.Close()
	}
}
