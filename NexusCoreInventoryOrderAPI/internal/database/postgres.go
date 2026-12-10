package database

import (
"context"
"errors"
"fmt"
"log/slog"
"time"

"github.com/fikriandarlan/NexusCoreInventoryOrderAPI/migrations"
"github.com/golang-migrate/migrate/v4"
_ "github.com/golang-migrate/migrate/v4/database/pgx/v5"
"github.com/golang-migrate/migrate/v4/source/iofs"
"github.com/jackc/pgx/v5/pgxpool"
)

func NewPostgresPool(ctx context.Context, databaseURL string) (*pgxpool.Pool, error) {
poolConfig, err := pgxpool.ParseConfig(databaseURL)
if err != nil {
return nil, fmt.Errorf("failed to parse database url: %w", err)
}

poolConfig.MaxConns = 25
poolConfig.MinConns = 5
poolConfig.MaxConnLifetime = 30 * time.Minute
poolConfig.MaxConnIdleTime = 5 * time.Minute

pool, err := pgxpool.NewWithConfig(ctx, poolConfig)
if err != nil {
return nil, fmt.Errorf("failed to create pgx pool: %w", err)
}

pingCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
defer cancel()

if err := pool.Ping(pingCtx); err != nil {
return nil, fmt.Errorf("failed to ping postgres: %w", err)
}

return pool, nil
}

func RunMigrations(databaseURL string, logger *slog.Logger) error {
sourceDriver, err := iofs.New(migrations.FS, ".")
if err != nil {
return fmt.Errorf("failed to create iofs source: %w", err)
}

// golang-migrate pgx/v5 driver expects "pgx5://" scheme
migrateURL := "pgx5://" + databaseURL[len("postgres://"):]

m, err := migrate.NewWithSourceInstance("iofs", sourceDriver, migrateURL)
if err != nil {
return fmt.Errorf("failed to initialize migrate instance: %w", err)
}
defer m.Close()

if err := m.Up(); err != nil && !errors.Is(err, migrate.ErrNoChange) {
return fmt.Errorf("failed to apply migrations: %w", err)
}

logger.Info("database migrations applied successfully")
return nil
}
