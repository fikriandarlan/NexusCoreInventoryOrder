package redis

import (
"context"
"encoding/json"
"fmt"
"time"

"github.com/fikriandarlan/NexusCoreInventoryOrderAPI/internal/domain"
goredis "github.com/redis/go-redis/v9"
)

const productCachePrefix = "nexuscore:products:"

type productCacheRepository struct {
client *goredis.Client
}

func NewProductCacheRepository(client *goredis.Client) domain.ProductCacheRepository {
return &productCacheRepository{client: client}
}

func (r *productCacheRepository) GetProducts(ctx context.Context, cacheKey string) ([]domain.Product, error) {
val, err := r.client.Get(ctx, productCachePrefix+cacheKey).Result()
if err != nil {
return nil, err
}

var products []domain.Product
if err := json.Unmarshal([]byte(val), &products); err != nil {
return nil, fmt.Errorf("failed to unmarshal cached products: %w", err)
}
return products, nil
}

func (r *productCacheRepository) SetProducts(ctx context.Context, cacheKey string, products []domain.Product, ttl time.Duration) error {
bytes, err := json.Marshal(products)
if err != nil {
return fmt.Errorf("failed to marshal products for cache: %w", err)
}
return r.client.Set(ctx, productCachePrefix+cacheKey, bytes, ttl).Err()
}

func (r *productCacheRepository) InvalidateAll(ctx context.Context) error {
var cursor uint64
for {
keys, nextCursor, err := r.client.Scan(ctx, cursor, productCachePrefix+"*", 100).Result()
if err != nil {
return fmt.Errorf("failed to scan product cache keys: %w", err)
}
if len(keys) > 0 {
if err := r.client.Del(ctx, keys...).Err(); err != nil {
return fmt.Errorf("failed to delete product cache keys: %w", err)
}
}
cursor = nextCursor
if cursor == 0 {
break
}
}
return nil
}
