package service

import (
"context"
"crypto/rand"
"encoding/hex"
"fmt"
"log/slog"
"strings"
"time"

"github.com/fikriandarlan/NexusCoreInventoryOrderAPI/internal/domain"
"github.com/google/uuid"
)

type orderService struct {
orderRepo domain.OrderRepository
cache     domain.ProductCacheRepository
logger    *slog.Logger
}

func NewOrderService(
orderRepo domain.OrderRepository,
cache domain.ProductCacheRepository,
logger *slog.Logger,
) domain.OrderService {
return &orderService{
orderRepo: orderRepo,
cache:     cache,
logger:    logger,
}
}

func (s *orderService) CreateOrder(ctx context.Context, userID uuid.UUID, req domain.CreateOrderRequest) (*domain.Order, error) {
if len(req.Items) == 0 {
return nil, domain.ErrEmptyOrderItems
}

seen := make(map[uuid.UUID]bool)
items := make([]domain.OrderItem, 0, len(req.Items))
for _, itemReq := range req.Items {
if seen[itemReq.ProductID] {
return nil, domain.ErrDuplicateOrderProducts
}
seen[itemReq.ProductID] = true
items = append(items, domain.OrderItem{
ProductID: itemReq.ProductID,
Quantity:  itemReq.Quantity,
})
}

order := &domain.Order{
UserID:      userID,
OrderNumber: generateOrderNumber(),
Notes:       strings.TrimSpace(req.Notes),
Items:       items,
}

if err := s.orderRepo.CreateOrderWithStockDeduction(ctx, order); err != nil {
return nil, err
}

// Invalidate cache produk karena stok berkurang
if err := s.cache.InvalidateAll(ctx); err != nil {
s.logger.Warn("failed to invalidate product cache after order creation", "error", err)
}

return order, nil
}

func (s *orderService) GetOrderByID(ctx context.Context, requesterID uuid.UUID, requesterRole string, orderID uuid.UUID) (*domain.Order, error) {
order, err := s.orderRepo.GetOrderByID(ctx, orderID)
if err != nil {
return nil, err
}

if requesterRole != "admin" && order.UserID != requesterID {
return nil, domain.ErrOrderForbiddenAccess
}

return order, nil
}

func (s *orderService) ListOrders(ctx context.Context, requesterID uuid.UUID, requesterRole string) ([]domain.Order, error) {
if requesterRole == "admin" {
return s.orderRepo.ListAllOrders(ctx)
}
return s.orderRepo.ListOrdersByUserID(ctx, requesterID)
}

func (s *orderService) CancelOrder(ctx context.Context, requesterID uuid.UUID, requesterRole string, orderID uuid.UUID) (*domain.Order, error) {
order, err := s.orderRepo.GetOrderByID(ctx, orderID)
if err != nil {
return nil, err
}

if requesterRole != "admin" && order.UserID != requesterID {
return nil, domain.ErrOrderForbiddenAccess
}

if order.Status != "PENDING" {
return nil, domain.ErrOrderCannotBeCancelled
}

updatedOrder, err := s.orderRepo.UpdateOrderStatus(ctx, orderID, "CANCELLED")
if err != nil {
return nil, err
}

// Invalidate cache produk karena stok dikembalikan
if err := s.cache.InvalidateAll(ctx); err != nil {
s.logger.Warn("failed to invalidate product cache after order cancellation", "error", err)
}

return updatedOrder, nil
}

func (s *orderService) UpdateOrderStatus(ctx context.Context, orderID uuid.UUID, newStatus string) (*domain.Order, error) {
updatedOrder, err := s.orderRepo.UpdateOrderStatus(ctx, orderID, newStatus)
if err != nil {
return nil, err
}

if newStatus == "CANCELLED" {
if err := s.cache.InvalidateAll(ctx); err != nil {
s.logger.Warn("failed to invalidate product cache after admin status update", "error", err)
}
}

return updatedOrder, nil
}

func generateOrderNumber() string {
b := make([]byte, 3)
_, _ = rand.Read(b)
suffix := strings.ToUpper(hex.EncodeToString(b))
return fmt.Sprintf("ORD-%s-%s", time.Now().UTC().Format("20060102"), suffix)
}
