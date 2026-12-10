package database

import (
"context"
"fmt"
"time"

"github.com/redis/go-redis/v9"
)

func NewRedisClient(ctx context.Context, addr, password string) (*redis.Client, error) {
client := redis.NewClient(&redis.Options{
Addr:         addr,
Password:     password,
DB:           0,
DialTimeout:  5 * time.Second,
ReadTimeout:  3 * time.Second,
WriteTimeout: 3 * time.Second,
})

pingCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
defer cancel()

if err := client.Ping(pingCtx).Err(); err != nil {
return nil, fmt.Errorf("failed to connect to redis: %w", err)
}

return client, nil
}
