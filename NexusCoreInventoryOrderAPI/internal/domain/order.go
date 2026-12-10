package domain

import (
"context"
"errors"
"time"

"github.com/google/uuid"
)

var (
ErrOrderNotFound          = errors.New("order not found")
ErrInsufficientStock      = errors.New("insufficient product stock")
ErrProductInactive        = errors.New("product is not active")
ErrEmptyOrderItems        = errors.New("order must contain at least one item")
ErrDuplicateOrderProducts = errors.New("duplicate product IDs in order items are not allowed")
ErrOrderCannotBeCancelled = errors.New("only PENDING orders can be cancelled")
ErrOrderForbiddenAccess   = errors.New("you do not have permission to access this order")
ErrInvalidOrderStatus     = errors.New("invalid order status transition")
)

type Order struct {
ID          uuid.UUID   `json:"id"`
UserID      uuid.UUID   `json:"user_id"`
OrderNumber string      `json:"order_number"`
TotalAmount int64       `json:"total_amount"`
Status      string      `json:"status"`
Notes       string      `json:"notes"`
Items       []OrderItem `json:"items,omitempty"`
CreatedAt   time.Time   `json:"created_at"`
UpdatedAt   time.Time   `json:"updated_at"`
}

type OrderItem struct {
ID          uuid.UUID `json:"id"`
OrderID     uuid.UUID `json:"order_id"`
ProductID   uuid.UUID `json:"product_id"`
ProductName string    `json:"product_name,omitempty"`
ProductSKU  string    `json:"product_sku,omitempty"`
Quantity    int       `json:"quantity"`
UnitPrice   int64     `json:"unit_price"`
Subtotal    int64     `json:"subtotal"`
}

type CreateOrderItemRequest struct {
ProductID uuid.UUID `json:"product_id" validate:"required"`
Quantity  int       `json:"quantity" validate:"required,gt=0"`
}

type CreateOrderRequest struct {
Notes string                   `json:"notes" validate:"max=500"`
Items []CreateOrderItemRequest `json:"items" validate:"required,min=1,dive"`
}

type UpdateOrderStatusRequest struct {
Status string `json:"status" validate:"required,oneof=PAID SHIPPED COMPLETED CANCELLED"`
}

type OrderRepository interface {
CreateOrderWithStockDeduction(ctx context.Context, order *Order) error
GetOrderByID(ctx context.Context, id uuid.UUID) (*Order, error)
ListOrdersByUserID(ctx context.Context, userID uuid.UUID) ([]Order, error)
ListAllOrders(ctx context.Context) ([]Order, error)
UpdateOrderStatus(ctx context.Context, orderID uuid.UUID, newStatus string) (*Order, error)
}

type OrderService interface {
CreateOrder(ctx context.Context, userID uuid.UUID, req CreateOrderRequest) (*Order, error)
GetOrderByID(ctx context.Context, requesterID uuid.UUID, requesterRole string, orderID uuid.UUID) (*Order, error)
ListOrders(ctx context.Context, requesterID uuid.UUID, requesterRole string) ([]Order, error)
CancelOrder(ctx context.Context, requesterID uuid.UUID, requesterRole string, orderID uuid.UUID) (*Order, error)
UpdateOrderStatus(ctx context.Context, orderID uuid.UUID, newStatus string) (*Order, error)
}
