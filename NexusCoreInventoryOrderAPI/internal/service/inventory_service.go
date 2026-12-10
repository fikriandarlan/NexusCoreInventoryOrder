package service

import (
"context"
"errors"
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

if cached, err := s.cache.GetProducts(ctx, cacheKey); err == nil {
s.logger.Info("product list served from Redis cache", "cache_key", cacheKey)
return cached, "HIT", nil
}

products, err := s.repo.ListProducts(ctx, filter)
if err != nil {
return nil, "MISS", err
}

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

func (s *inventoryService) SeedDefaultCatalog(ctx context.Context) error {
existingProducts, err := s.repo.ListProducts(ctx, domain.ProductFilter{})
if err != nil {
return fmt.Errorf("failed to check existing products: %w", err)
}
if len(existingProducts) > 0 {
return nil
}

defaultCategories := []domain.CreateCategoryRequest{
{Name: "Servers & Compute", Description: "Enterprise rack servers and high-performance compute nodes"},
{Name: "Networking & Security", Description: "Managed switches, routers, and hardware firewalls"},
}

categoryMap := make(map[string]int)
for _, catReq := range defaultCategories {
cat, err := s.CreateCategory(ctx, catReq)
if err != nil && !errors.Is(err, domain.ErrCategoryAlreadyExists) {
return err
}
if cat != nil {
categoryMap[cat.Name] = cat.ID
}
}

if len(categoryMap) == 0 {
cats, err := s.repo.ListCategories(ctx)
if err != nil {
return err
}
for _, c := range cats {
categoryMap[c.Name] = c.ID
}
}

serverCatID := categoryMap["Servers & Compute"]
networkCatID := categoryMap["Networking & Security"]

defaultProducts := []domain.CreateProductRequest{
{
CategoryID:  &serverCatID,
SKU:         "SRV-DELL-R750",
Name:        "Dell PowerEdge R750 Rack Server",
Description: "2U Dual Intel Xeon Scalable Server, 128GB ECC DDR4, Dual Redundant PSU",
Price:       45000000,
Stock:       12,
},
{
CategoryID:  &serverCatID,
SKU:         "SRV-HPE-DL380",
Name:        "HPE ProLiant DL380 Gen11",
Description: "Enterprise 2U Server with NVMe Storage Bays and iLO 6 Management",
Price:       52000000,
Stock:       8,
},
{
CategoryID:  &networkCatID,
SKU:         "NET-CISCO-9200",
Name:        "Cisco Catalyst 9200L 24-Port Switch",
Description: "Enterprise Layer 3 Managed Gigabit Switch with 4x10G SFP+ Uplinks",
Price:       18500000,
Stock:       25,
},
{
CategoryID:  &networkCatID,
SKU:         "SEC-FORTI-100F",
Name:        "FortiGate 100F Next-Gen Firewall",
Description: "High-Throughput Hardware Firewall with SD-WAN and Threat Protection",
Price:       24000000,
Stock:       15,
},
}

for _, prodReq := range defaultProducts {
if _, err := s.CreateProduct(ctx, prodReq); err != nil && !errors.Is(err, domain.ErrSKUAlreadyExists) {
return err
}
}

return nil
}