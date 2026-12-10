package main

import (
"context"
"errors"
"log/slog"
"net/http"
"os"
"os/signal"
"syscall"
"time"

"github.com/fikriandarlan/NexusCoreInventoryOrderAPI/internal/config"
"github.com/fikriandarlan/NexusCoreInventoryOrderAPI/internal/database"
httphandler "github.com/fikriandarlan/NexusCoreInventoryOrderAPI/internal/handler/http"
appmiddleware "github.com/fikriandarlan/NexusCoreInventoryOrderAPI/internal/handler/http/middleware"
"github.com/fikriandarlan/NexusCoreInventoryOrderAPI/internal/repository/postgres"
rediscache "github.com/fikriandarlan/NexusCoreInventoryOrderAPI/internal/repository/redis"
"github.com/fikriandarlan/NexusCoreInventoryOrderAPI/internal/service"
"github.com/fikriandarlan/NexusCoreInventoryOrderAPI/pkg/response"
"github.com/go-chi/chi/v5"
"github.com/go-chi/chi/v5/middleware"
"github.com/go-chi/cors"
"github.com/go-playground/validator/v10"
)

func main() {
logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{
Level: slog.LevelInfo,
}))
slog.SetDefault(logger)

cfg, err := config.Load()
if err != nil {
logger.Error("failed to load configuration", "error", err)
os.Exit(1)
}

ctx := context.Background()

pgPool, err := database.NewPostgresPool(ctx, cfg.DatabaseURL())
if err != nil {
logger.Error("postgres connection failed", "error", err)
os.Exit(1)
}
defer pgPool.Close()
logger.Info("connected to PostgreSQL successfully")

if err := database.RunMigrations(cfg.DatabaseURL(), logger); err != nil {
logger.Error("database migration failed", "error", err)
os.Exit(1)
}

redisClient, err := database.NewRedisClient(ctx, cfg.RedisAddr(), cfg.RedisPassword)
if err != nil {
logger.Error("redis connection failed", "error", err)
os.Exit(1)
}
defer redisClient.Close()
logger.Info("connected to Redis successfully")

validate := validator.New()

userRepo := postgres.NewUserRepository(pgPool)
inventoryRepo := postgres.NewInventoryRepository(pgPool)
orderRepo := postgres.NewOrderRepository(pgPool)
productCacheRepo := rediscache.NewProductCacheRepository(redisClient)

authService := service.NewAuthService(userRepo, cfg)
inventoryService := service.NewInventoryService(inventoryRepo, productCacheRepo, logger)
orderService := service.NewOrderService(orderRepo, productCacheRepo, logger)

if err := authService.SeedDefaultAdmin(ctx, "Super Admin", "admin@nexuscore.com", "Admin123!"); err != nil {
logger.Warn("failed to seed default admin", "error", err)
} else {
logger.Info("default admin account verified", "email", "admin@nexuscore.com")
}

if err := inventoryService.SeedDefaultCatalog(ctx); err != nil {
logger.Warn("failed to seed default catalog", "error", err)
} else {
logger.Info("default inventory catalog verified")
}

authHandler := httphandler.NewAuthHandler(authService, validate)
inventoryHandler := httphandler.NewInventoryHandler(inventoryService, validate)
orderHandler := httphandler.NewOrderHandler(orderService, validate)

r := chi.NewRouter()
r.Use(middleware.RequestID)
r.Use(middleware.RealIP)
r.Use(middleware.Recoverer)
r.Use(middleware.Timeout(30 * time.Second))

r.Use(cors.Handler(cors.Options{
AllowedOrigins:   []string{"http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:3000", "http://127.0.0.1:3000"},
AllowedMethods:   []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"},
AllowedHeaders:   []string{"Accept", "Authorization", "Content-Type"},
ExposedHeaders:   []string{"X-Cache", "X-RateLimit-Remaining"},
AllowCredentials: true,
MaxAge:           300,
}))

r.Use(appmiddleware.RateLimit(redisClient, 200, time.Minute))

r.Route("/api/v1", func(r chi.Router) {
r.Get("/health", func(w http.ResponseWriter, r *http.Request) {
pgStatus := "up"
if err := pgPool.Ping(r.Context()); err != nil {
pgStatus = "down"
}
redisStatus := "up"
if err := redisClient.Ping(r.Context()).Err(); err != nil {
redisStatus = "down"
}

response.Success(w, http.StatusOK, "NexusCore Inventory & Order API is healthy", map[string]interface{}{
"service":  cfg.AppName,
"env":      cfg.AppEnv,
"postgres": pgStatus,
"redis":    redisStatus,
"time":     time.Now().UTC(),
})
})

authHandler.RegisterRoutes(r, cfg.JWTSecret)
inventoryHandler.RegisterRoutes(r, cfg.JWTSecret)
orderHandler.RegisterRoutes(r, cfg.JWTSecret)
})

srv := &http.Server{
Addr:         ":" + cfg.AppPort,
Handler:      r,
ReadTimeout:  15 * time.Second,
WriteTimeout: 15 * time.Second,
IdleTimeout:  60 * time.Second,
}

go func() {
logger.Info("starting HTTP server", "port", cfg.AppPort)
if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
logger.Error("server error", "error", err)
os.Exit(1)
}
}()

quit := make(chan os.Signal, 1)
signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
<-quit

logger.Info("shutting down server gracefully...")
shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
defer cancel()

if err := srv.Shutdown(shutdownCtx); err != nil {
logger.Error("forced server shutdown", "error", err)
}
logger.Info("server stopped cleanly")
}