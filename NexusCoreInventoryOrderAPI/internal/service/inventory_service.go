package service

import (
"context"
"fmt"
"log/slog"
"strings"
"time"

"github.com/fikriandarlan/NexusCoreInventoryOrderAPI/internal/domain"
"github.com/google/uuid"
)

const productCacheTTL = 5 * time.Minute

type inventoryService struct {
repo   domain.InventoryRepository
cache  domain.ProductCacheRepository
logger *slog.Logger
}

func NewInventoryService(
repo domain.InventoryRepository,
cache domain.ProductCacheRepository,
logger *slog.Logger,
) domain.InventoryService {
return &inventoryService{
repo:   repo,
cache:  cache,
logger: logger,
}
}

func (s *inventoryService) CreateCategory(ctx context.Context, req domain.CreateCategoryRequest) (*domain.Category, error) {
cat := &domain.Category{
Name:        strings.TrimSpace(req.Name),
Description: strings.TrimSpace(req.Description),
}
if err := s.repo.CreateCategory(ctx, cat); err != nil {
return nil, err
}
return cat, nil
}

func (s *inventoryService) ListCategories(ctx context.Context) ([]domain.Category, error) {
return s.repo.ListCategories(ctx)
}

func (s *inventoryService) CreateProduct(ctx context.Context, req domain.CreateProductRequest) (*domain.Product, error) {
prod := &domain.Product{
CategoryID:  req.CategoryID,
SKU:         strings.ToUpper(strings.TrimSpace(req.SKU)),
Name:        strings.TrimSpace(req.Name),
Description: strings.TrimSpace(req.Description),
Price:       req.Price,
Stock:       req.Stock,
IsActive:    true,
}

if err := s.repo.CreateProduct(ctx, prod); err != nil {
return nil, err
}

if err := s.cache.InvalidateAll(ctx); err != nil {
s.logger.Warn("failed to invalidate product cache after create", "error", err)
}

return prod, nil
}

func (s *inventoryService) GetProductByID(ctx context.Context, id uuid.UUID) (*domain.Product, error) {
return s.repo.GetProductByID(ctx, id)
}

func (s *inventoryService) ListProducts(ctx context.Context, filter domain.ProductFilter) ([]domain.Product, string, error) {
cacheKey := fmt.Sprintf("list:search=%s:cat=%d:active=%t",
strings.ToLower(strings.TrimSpace(filter.Search)),
filter.CategoryID,
filter.OnlyActive,
)

// 1. Cek di Redis Cache terlebih dahulu
if cached, err := s.cache.GetProducts(ctx, cacheKey); err == nil {
s.logger.Info("product list served from Redis cache", "cache_key", cacheKey)
return cached, "HIT", nil
}

// 2. Cache Miss -> Ambil dari PostgreSQL
products, err := s.repo.ListProducts(ctx, filter)
if err != nil {
return nil, "MISS", err
}

// 3. Simpan ke Redis untuk request berikutnya
if err := s.cache.SetProducts(ctx, cacheKey, products, productCacheTTL); err != nil {
s.logger.Warn("failed to write product list to Redis cache", "error", err)
} else {
s.logger.Info("product list cached to Redis", "cache_key", cacheKey, "count", len(products))
}

return products, "MISS", nil
}

func (s *inventoryService) UpdateProduct(ctx context.Context, id uuid.UUID, req domain.UpdateProductRequest) (*domain.Product, error) {
existing, err := s.repo.GetProductByID(ctx, id)
if err != nil {
return nil, err
}

existing.CategoryID = req.CategoryID
existing.Name = strings.TrimSpace(req.Name)
existing.Description = strings.TrimSpace(req.Description)
existing.Price = req.Price
existing.Stock = req.Stock
existing.IsActive = req.IsActive

if err := s.repo.UpdateProduct(ctx, existing); err != nil {
return nil, err
}

if err := s.cache.InvalidateAll(ctx); err != nil {
s.logger.Warn("failed to invalidate product cache after update", "error", err)
}

return existing, nil
}

func (s *inventoryService) DeleteProduct(ctx context.Context, id uuid.UUID) error {
if err := s.repo.DeleteProduct(ctx, id); err != nil {
return err
}

if err := s.cache.InvalidateAll(ctx); err != nil {
s.logger.Warn("failed to invalidate product cache after delete", "error", err)
}

return nil
}
