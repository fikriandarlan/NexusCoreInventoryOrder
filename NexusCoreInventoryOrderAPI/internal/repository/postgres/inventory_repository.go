package postgres

import (
"context"
"errors"
"fmt"
"strings"

"github.com/fikriandarlan/NexusCoreInventoryOrderAPI/internal/domain"
"github.com/google/uuid"
"github.com/jackc/pgx/v5"
"github.com/jackc/pgx/v5/pgconn"
"github.com/jackc/pgx/v5/pgxpool"
)

type inventoryRepository struct {
db *pgxpool.Pool
}

func NewInventoryRepository(db *pgxpool.Pool) domain.InventoryRepository {
return &inventoryRepository{db: db}
}

func (r *inventoryRepository) CreateCategory(ctx context.Context, cat *domain.Category) error {
query := `
INSERT INTO categories (name, description)
VALUES ($1, $2)
RETURNING id, created_at
`
err := r.db.QueryRow(ctx, query, cat.Name, cat.Description).Scan(&cat.ID, &cat.CreatedAt)
if err != nil {
var pgErr *pgconn.PgError
if errors.As(err, &pgErr) && pgErr.Code == "23505" {
return domain.ErrCategoryAlreadyExists
}
return fmt.Errorf("failed to create category: %w", err)
}
return nil
}

func (r *inventoryRepository) ListCategories(ctx context.Context) ([]domain.Category, error) {
query := `SELECT id, name, COALESCE(description, ''), created_at FROM categories ORDER BY name ASC`
rows, err := r.db.Query(ctx, query)
if err != nil {
return nil, fmt.Errorf("failed to list categories: %w", err)
}
defer rows.Close()

categories := make([]domain.Category, 0)
for rows.Next() {
var c domain.Category
if err := rows.Scan(&c.ID, &c.Name, &c.Description, &c.CreatedAt); err != nil {
return nil, err
}
categories = append(categories, c)
}
return categories, rows.Err()
}

func (r *inventoryRepository) CreateProduct(ctx context.Context, prod *domain.Product) error {
tx, err := r.db.Begin(ctx)
if err != nil {
return fmt.Errorf("failed to begin transaction: %w", err)
}
defer func() { _ = tx.Rollback(ctx) }()

query := `
INSERT INTO products (category_id, sku, name, description, price, stock, is_active)
VALUES ($1, $2, $3, $4, $5, $6, $7)
RETURNING id, created_at, updated_at
`
err = tx.QueryRow(ctx, query,
prod.CategoryID, prod.SKU, prod.Name, prod.Description, prod.Price, prod.Stock, prod.IsActive,
).Scan(&prod.ID, &prod.CreatedAt, &prod.UpdatedAt)

if err != nil {
var pgErr *pgconn.PgError
if errors.As(err, &pgErr) && pgErr.Code == "23505" {
return domain.ErrSKUAlreadyExists
}
return fmt.Errorf("failed to insert product: %w", err)
}

if prod.Stock > 0 {
auditQuery := `
INSERT INTO stock_movements (product_id, movement_type, quantity_change, notes)
VALUES ($1, 'IN', $2, 'Initial product stock')
`
if _, err := tx.Exec(ctx, auditQuery, prod.ID, prod.Stock); err != nil {
return fmt.Errorf("failed to record initial stock movement: %w", err)
}
}

return tx.Commit(ctx)
}

func (r *inventoryRepository) GetProductByID(ctx context.Context, id uuid.UUID) (*domain.Product, error) {
query := `
SELECT p.id, p.category_id, COALESCE(c.name, ''), p.sku, p.name, COALESCE(p.description, ''),
       p.price, p.stock, p.is_active, p.created_at, p.updated_at
FROM products p
LEFT JOIN categories c ON p.category_id = c.id
WHERE p.id = $1
`
var p domain.Product
err := r.db.QueryRow(ctx, query, id).Scan(
&p.ID, &p.CategoryID, &p.CategoryName, &p.SKU, &p.Name, &p.Description,
&p.Price, &p.Stock, &p.IsActive, &p.CreatedAt, &p.UpdatedAt,
)
if err != nil {
if errors.Is(err, pgx.ErrNoRows) {
return nil, domain.ErrProductNotFound
}
return nil, fmt.Errorf("failed to get product by id: %w", err)
}
return &p, nil
}

func (r *inventoryRepository) ListProducts(ctx context.Context, filter domain.ProductFilter) ([]domain.Product, error) {
var conditions []string
var args []interface{}
argIdx := 1

if filter.OnlyActive {
conditions = append(conditions, "p.is_active = TRUE")
}
if filter.CategoryID > 0 {
conditions = append(conditions, fmt.Sprintf("p.category_id = $%d", argIdx))
args = append(args, filter.CategoryID)
argIdx++
}
if strings.TrimSpace(filter.Search) != "" {
conditions = append(conditions, fmt.Sprintf("(p.name ILIKE $%d OR p.sku ILIKE $%d)", argIdx, argIdx))
args = append(args, "%"+strings.TrimSpace(filter.Search)+"%")
argIdx++
}

whereClause := ""
if len(conditions) > 0 {
whereClause = "WHERE " + strings.Join(conditions, " AND ")
}

query := fmt.Sprintf(`
SELECT p.id, p.category_id, COALESCE(c.name, ''), p.sku, p.name, COALESCE(p.description, ''),
       p.price, p.stock, p.is_active, p.created_at, p.updated_at
FROM products p
LEFT JOIN categories c ON p.category_id = c.id
%s
ORDER BY p.created_at DESC
`, whereClause)

rows, err := r.db.Query(ctx, query, args...)
if err != nil {
return nil, fmt.Errorf("failed to list products: %w", err)
}
defer rows.Close()

products := make([]domain.Product, 0)
for rows.Next() {
var p domain.Product
if err := rows.Scan(
&p.ID, &p.CategoryID, &p.CategoryName, &p.SKU, &p.Name, &p.Description,
&p.Price, &p.Stock, &p.IsActive, &p.CreatedAt, &p.UpdatedAt,
); err != nil {
return nil, err
}
products = append(products, p)
}
return products, rows.Err()
}

func (r *inventoryRepository) UpdateProduct(ctx context.Context, prod *domain.Product) error {
query := `
UPDATE products
SET category_id = $1, name = $2, description = $3, price = $4, stock = $5, is_active = $6, updated_at = NOW()
WHERE id = $7
RETURNING updated_at
`
err := r.db.QueryRow(ctx, query,
prod.CategoryID, prod.Name, prod.Description, prod.Price, prod.Stock, prod.IsActive, prod.ID,
).Scan(&prod.UpdatedAt)

if err != nil {
if errors.Is(err, pgx.ErrNoRows) {
return domain.ErrProductNotFound
}
return fmt.Errorf("failed to update product: %w", err)
}
return nil
}

func (r *inventoryRepository) DeleteProduct(ctx context.Context, id uuid.UUID) error {
tag, err := r.db.Exec(ctx, `DELETE FROM products WHERE id = $1`, id)
if err != nil {
return fmt.Errorf("failed to delete product: %w", err)
}
if tag.RowsAffected() == 0 {
return domain.ErrProductNotFound
}
return nil
}
