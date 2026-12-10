package postgres

import (
"context"
"errors"
"fmt"
"sort"

"github.com/fikriandarlan/NexusCoreInventoryOrderAPI/internal/domain"
"github.com/google/uuid"
"github.com/jackc/pgx/v5"
"github.com/jackc/pgx/v5/pgxpool"
)

type orderRepository struct {
db *pgxpool.Pool
}

func NewOrderRepository(db *pgxpool.Pool) domain.OrderRepository {
return &orderRepository{db: db}
}

func (r *orderRepository) CreateOrderWithStockDeduction(ctx context.Context, order *domain.Order) error {
tx, err := r.db.Begin(ctx)
if err != nil {
return fmt.Errorf("failed to begin transaction: %w", err)
}
defer func() { _ = tx.Rollback(ctx) }()

// Urutkan item berdasarkan ProductID untuk mencegah deadlock saat concurrent checkout
sort.Slice(order.Items, func(i, j int) bool {
return order.Items[i].ProductID.String() < order.Items[j].ProductID.String()
})

var totalAmount int64

// 1. Kunci baris produk (Pessimistic Lock), validasi stok, dan hitung harga aktual dari DB
for i := range order.Items {
item := &order.Items[i]

var name, sku string
var price int64
var currentStock int
var isActive bool

lockQuery := `
SELECT name, sku, price, stock, is_active
FROM products
WHERE id = $1
FOR UPDATE
`
err := tx.QueryRow(ctx, lockQuery, item.ProductID).Scan(&name, &sku, &price, &currentStock, &isActive)
if err != nil {
if errors.Is(err, pgx.ErrNoRows) {
return fmt.Errorf("%w: %s", domain.ErrProductNotFound, item.ProductID)
}
return fmt.Errorf("failed to lock product row: %w", err)
}

if !isActive {
return fmt.Errorf("%w: %s", domain.ErrProductInactive, name)
}
if currentStock < item.Quantity {
return fmt.Errorf("%w: %s (available: %d, requested: %d)", domain.ErrInsufficientStock, name, currentStock, item.Quantity)
}

item.ProductName = name
item.ProductSKU = sku
item.UnitPrice = price
item.Subtotal = price * int64(item.Quantity)
totalAmount += item.Subtotal
}

order.TotalAmount = totalAmount
order.Status = "PENDING"

// 2. Simpan header order
insertOrderQuery := `
INSERT INTO orders (user_id, order_number, total_amount, status, notes)
VALUES ($1, $2, $3, $4, $5)
RETURNING id, created_at, updated_at
`
err = tx.QueryRow(ctx, insertOrderQuery,
order.UserID, order.OrderNumber, order.TotalAmount, order.Status, order.Notes,
).Scan(&order.ID, &order.CreatedAt, &order.UpdatedAt)
if err != nil {
return fmt.Errorf("failed to insert order: %w", err)
}

// 3. Simpan order_items, kurangi stok produk, dan catat audit log stock_movements
for i := range order.Items {
item := &order.Items[i]
item.OrderID = order.ID

insertItemQuery := `
INSERT INTO order_items (order_id, product_id, quantity, unit_price, subtotal)
VALUES ($1, $2, $3, $4, $5)
RETURNING id
`
if err := tx.QueryRow(ctx, insertItemQuery,
item.OrderID, item.ProductID, item.Quantity, item.UnitPrice, item.Subtotal,
).Scan(&item.ID); err != nil {
return fmt.Errorf("failed to insert order item: %w", err)
}

deductStockQuery := `
UPDATE products
SET stock = stock - $1, updated_at = NOW()
WHERE id = $2
`
if _, err := tx.Exec(ctx, deductStockQuery, item.Quantity, item.ProductID); err != nil {
return fmt.Errorf("failed to deduct product stock: %w", err)
}

auditQuery := `
INSERT INTO stock_movements (product_id, reference_id, movement_type, quantity_change, notes)
VALUES ($1, $2, 'OUT', $3, $4)
`
auditNote := fmt.Sprintf("Order %s checkout", order.OrderNumber)
if _, err := tx.Exec(ctx, auditQuery, item.ProductID, order.ID, -item.Quantity, auditNote); err != nil {
return fmt.Errorf("failed to record stock movement: %w", err)
}
}

return tx.Commit(ctx)
}

func (r *orderRepository) GetOrderByID(ctx context.Context, id uuid.UUID) (*domain.Order, error) {
orderQuery := `
SELECT id, user_id, order_number, total_amount, status, COALESCE(notes, ''), created_at, updated_at
FROM orders
WHERE id = $1
`
var o domain.Order
err := r.db.QueryRow(ctx, orderQuery, id).Scan(
&o.ID, &o.UserID, &o.OrderNumber, &o.TotalAmount, &o.Status, &o.Notes, &o.CreatedAt, &o.UpdatedAt,
)
if err != nil {
if errors.Is(err, pgx.ErrNoRows) {
return nil, domain.ErrOrderNotFound
}
return nil, fmt.Errorf("failed to get order: %w", err)
}

itemsQuery := `
SELECT oi.id, oi.order_id, oi.product_id, p.name, p.sku, oi.quantity, oi.unit_price, oi.subtotal
FROM order_items oi
JOIN products p ON oi.product_id = p.id
WHERE oi.order_id = $1
`
rows, err := r.db.Query(ctx, itemsQuery, id)
if err != nil {
return nil, fmt.Errorf("failed to get order items: %w", err)
}
defer rows.Close()

o.Items = make([]domain.OrderItem, 0)
for rows.Next() {
var item domain.OrderItem
if err := rows.Scan(
&item.ID, &item.OrderID, &item.ProductID, &item.ProductName, &item.ProductSKU,
&item.Quantity, &item.UnitPrice, &item.Subtotal,
); err != nil {
return nil, err
}
o.Items = append(o.Items, item)
}

return &o, rows.Err()
}

func (r *orderRepository) ListOrdersByUserID(ctx context.Context, userID uuid.UUID) ([]domain.Order, error) {
query := `
SELECT id, user_id, order_number, total_amount, status, COALESCE(notes, ''), created_at, updated_at
FROM orders
WHERE user_id = $1
ORDER BY created_at DESC
`
return r.queryOrders(ctx, query, userID)
}

func (r *orderRepository) ListAllOrders(ctx context.Context) ([]domain.Order, error) {
query := `
SELECT id, user_id, order_number, total_amount, status, COALESCE(notes, ''), created_at, updated_at
FROM orders
ORDER BY created_at DESC
`
return r.queryOrders(ctx, query)
}

func (r *orderRepository) queryOrders(ctx context.Context, query string, args ...interface{}) ([]domain.Order, error) {
rows, err := r.db.Query(ctx, query, args...)
if err != nil {
return nil, fmt.Errorf("failed to list orders: %w", err)
}
defer rows.Close()

orders := make([]domain.Order, 0)
for rows.Next() {
var o domain.Order
if err := rows.Scan(
&o.ID, &o.UserID, &o.OrderNumber, &o.TotalAmount, &o.Status, &o.Notes, &o.CreatedAt, &o.UpdatedAt,
); err != nil {
return nil, err
}
orders = append(orders, o)
}
return orders, rows.Err()
}

func (r *orderRepository) UpdateOrderStatus(ctx context.Context, orderID uuid.UUID, newStatus string) (*domain.Order, error) {
tx, err := r.db.Begin(ctx)
if err != nil {
return nil, fmt.Errorf("failed to begin transaction: %w", err)
}
defer func() { _ = tx.Rollback(ctx) }()

var currentStatus, orderNumber string
lockOrderQuery := `SELECT status, order_number FROM orders WHERE id = $1 FOR UPDATE`
if err := tx.QueryRow(ctx, lockOrderQuery, orderID).Scan(&currentStatus, &orderNumber); err != nil {
if errors.Is(err, pgx.ErrNoRows) {
return nil, domain.ErrOrderNotFound
}
return nil, fmt.Errorf("failed to lock order: %w", err)
}

if currentStatus == "CANCELLED" || currentStatus == "COMPLETED" {
return nil, fmt.Errorf("%w: cannot transition from %s to %s", domain.ErrInvalidOrderStatus, currentStatus, newStatus)
}

// Jika dibatalkan, kembalikan stok semua item di order ini dan catat movement 'RETURN'
if newStatus == "CANCELLED" {
itemsRows, err := tx.Query(ctx, `SELECT product_id, quantity FROM order_items WHERE order_id = $1 ORDER BY product_id ASC`, orderID)
if err != nil {
return nil, fmt.Errorf("failed to fetch order items for cancellation: %w", err)
}

type itemRestore struct {
productID uuid.UUID
quantity  int
}
var toRestore []itemRestore
for itemsRows.Next() {
var ir itemRestore
if err := itemsRows.Scan(&ir.productID, &ir.quantity); err != nil {
itemsRows.Close()
return nil, err
}
toRestore = append(toRestore, ir)
}
itemsRows.Close()

for _, ir := range toRestore {
if _, err := tx.Exec(ctx, `UPDATE products SET stock = stock + $1, updated_at = NOW() WHERE id = $2`, ir.quantity, ir.productID); err != nil {
return nil, fmt.Errorf("failed to restore stock: %w", err)
}
auditNote := fmt.Sprintf("Order %s cancelled - stock returned", orderNumber)
if _, err := tx.Exec(ctx, `
INSERT INTO stock_movements (product_id, reference_id, movement_type, quantity_change, notes)
VALUES ($1, $2, 'RETURN', $3, $4)
`, ir.productID, orderID, ir.quantity, auditNote); err != nil {
return nil, fmt.Errorf("failed to record return stock movement: %w", err)
}
}
}

updateQuery := `
UPDATE orders
SET status = $1, updated_at = NOW()
WHERE id = $2
`
if _, err := tx.Exec(ctx, updateQuery, newStatus, orderID); err != nil {
return nil, fmt.Errorf("failed to update order status: %w", err)
}

if err := tx.Commit(ctx); err != nil {
return nil, fmt.Errorf("failed to commit order status update: %w", err)
}

return r.GetOrderByID(ctx, orderID)
}
