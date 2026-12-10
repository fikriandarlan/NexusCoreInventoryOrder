package domain

import (
"context"
"errors"
"time"

"github.com/google/uuid"
)

var (
ErrCategoryNotFound      = errors.New("category not found")
ErrCategoryAlreadyExists = errors.New("category name already exists")
ErrProductNotFound       = errors.New("product not found")
ErrSKUAlreadyExists      = errors.New("product SKU already exists")
)

type Category struct {
ID          int       `json:"id"`
Name        string    `json:"name"`
Description string    `json:"description"`
CreatedAt   time.Time `json:"created_at"`
}

type Product struct {
ID           uuid.UUID `json:"id"`
CategoryID   *int      `json:"category_id"`
CategoryName string    `json:"category_name,omitempty"`
SKU          string    `json:"sku"`
Name         string    `json:"name"`
Description  string    `json:"description"`
Price        int64     `json:"price"`
Stock        int       `json:"stock"`
IsActive     bool      `json:"is_active"`
CreatedAt    time.Time `json:"created_at"`
UpdatedAt    time.Time `json:"updated_at"`
}

type CreateCategoryRequest struct {
Name        string `json:"name" validate:"required,min=2,max=100"`
Description string `json:"description" validate:"max=500"`
}

type CreateProductRequest struct {
CategoryID  *int   `json:"category_id" validate:"omitempty,gt=0"`
SKU         string `json:"sku" validate:"required,min=3,max=50"`
Name        string `json:"name" validate:"required,min=2,max=150"`
Description string `json:"description" validate:"max=1000"`
Price       int64  `json:"price" validate:"required,gt=0"`
Stock       int    `json:"stock" validate:"gte=0"`
}

type UpdateProductRequest struct {
CategoryID  *int   `json:"category_id" validate:"omitempty,gt=0"`
Name        string `json:"name" validate:"required,min=2,max=150"`
Description string `json:"description" validate:"max=1000"`
Price       int64  `json:"price" validate:"required,gt=0"`
Stock       int    `json:"stock" validate:"gte=0"`
IsActive    bool   `json:"is_active"`
}

type ProductFilter struct {
Search     string
CategoryID int
OnlyActive bool
}

type InventoryRepository interface {
CreateCategory(ctx context.Context, cat *Category) error
ListCategories(ctx context.Context) ([]Category, error)

CreateProduct(ctx context.Context, prod *Product) error
GetProductByID(ctx context.Context, id uuid.UUID) (*Product, error)
ListProducts(ctx context.Context, filter ProductFilter) ([]Product, error)
UpdateProduct(ctx context.Context, prod *Product) error
DeleteProduct(ctx context.Context, id uuid.UUID) error
}

type ProductCacheRepository interface {
GetProducts(ctx context.Context, cacheKey string) ([]Product, error)
SetProducts(ctx context.Context, cacheKey string, products []Product, ttl time.Duration) error
InvalidateAll(ctx context.Context) error
}

type InventoryService interface {
CreateCategory(ctx context.Context, req CreateCategoryRequest) (*Category, error)
ListCategories(ctx context.Context) ([]Category, error)

CreateProduct(ctx context.Context, req CreateProductRequest) (*Product, error)
GetProductByID(ctx context.Context, id uuid.UUID) (*Product, error)
ListProducts(ctx context.Context, filter ProductFilter) ([]Product, string, error)
UpdateProduct(ctx context.Context, id uuid.UUID, req UpdateProductRequest) (*Product, error)
DeleteProduct(ctx context.Context, id uuid.UUID) error

SeedDefaultCatalog(ctx context.Context) error
}