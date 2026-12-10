package config

import (
"fmt"
"os"
"strconv"

"github.com/joho/godotenv"
)

type Config struct {
AppName        string
AppEnv         string
AppPort        string
DBHost         string
DBPort         string
DBUser         string
DBPassword     string
DBName         string
DBSSLMode      string
RedisHost      string
RedisPort      string
RedisPassword  string
JWTSecret      string
JWTExpiryHours int
}

func Load() (*Config, error) {
_ = godotenv.Load()

expiryHours, err := strconv.Atoi(getEnv("JWT_EXPIRY_HOURS", "24"))
if err != nil {
expiryHours = 24
}

return &Config{
AppName:        getEnv("APP_NAME", "NexusCoreInventoryOrderAPI"),
AppEnv:         getEnv("APP_ENV", "development"),
AppPort:        getEnv("APP_PORT", "8080"),
DBHost:         getEnv("DB_HOST", "localhost"),
DBPort:         getEnv("DB_PORT", "5432"),
DBUser:         getEnv("DB_USER", "nexus_admin"),
DBPassword:     getEnv("DB_PASSWORD", "nexus_secret_pass"),
DBName:         getEnv("DB_NAME", "nexus_inventory_db"),
DBSSLMode:      getEnv("DB_SSLMODE", "disable"),
RedisHost:      getEnv("REDIS_HOST", "localhost"),
RedisPort:      getEnv("REDIS_PORT", "6379"),
RedisPassword:  getEnv("REDIS_PASSWORD", ""),
JWTSecret:      getEnv("JWT_SECRET", "change-me-in-production"),
JWTExpiryHours: expiryHours,
}, nil
}

func (c *Config) DatabaseURL() string {
return fmt.Sprintf(
"postgres://%s:%s@%s:%s/%s?sslmode=%s",
c.DBUser, c.DBPassword, c.DBHost, c.DBPort, c.DBName, c.DBSSLMode,
)
}

func (c *Config) RedisAddr() string {
return fmt.Sprintf("%s:%s", c.RedisHost, c.RedisPort)
}

func getEnv(key, fallback string) string {
if value, exists := os.LookupEnv(key); exists {
return value
}
return fallback
}
