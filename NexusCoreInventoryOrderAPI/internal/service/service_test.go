package service_test

import (
"context"
"io"
"log/slog"
"testing"
"time"

"github.com/fikriandarlan/NexusCoreInventoryOrderAPI/internal/config"
"github.com/fikriandarlan/NexusCoreInventoryOrderAPI/internal/domain"
"github.com/fikriandarlan/NexusCoreInventoryOrderAPI/internal/service"
"github.com/google/uuid"
)

// --- Mock Repositories ---

type mockUserRepo struct {
users map[string]*domain.User
}

func newMockUserRepo() *mockUserRepo {
return &mockUserRepo{users: make(map[string]*domain.User)}
}

func (m *mockUserRepo) Create(ctx context.Context, user *domain.User) error {
if _, exists := m.users[user.Email]; exists {
return domain.ErrEmailAlreadyExists
}
user.ID = uuid.New()
user.CreatedAt = time.Now()
user.UpdatedAt = time.Now()
m.users[user.Email] = user
return nil
}

func (m *mockUserRepo) GetByEmail(ctx context.Context, email string) (*domain.User, error) {
u, exists := m.users[email]
if !exists {
return nil, domain.ErrUserNotFound
}
return u, nil
}

func (m *mockUserRepo) GetByID(ctx context.Context, id uuid.UUID) (*domain.User, error) {
for _, u := range m.users {
if u.ID == id {
return u, nil
}
}
return nil, domain.ErrUserNotFound
}

type mockOrderRepo struct {
orders map[uuid.UUID]*domain.Order
}

func newMockOrderRepo() *mockOrderRepo {
return &mockOrderRepo{orders: make(map[uuid.UUID]*domain.Order)}
}

func (m *mockOrderRepo) CreateOrderWithStockDeduction(ctx context.Context, order *domain.Order) error {
order.ID = uuid.New()
order.Status = "PENDING"
order.TotalAmount = 500000
order.CreatedAt = time.Now()
order.UpdatedAt = time.Now()
m.orders[order.ID] = order
return nil
}

func (m *mockOrderRepo) GetOrderByID(ctx context.Context, id uuid.UUID) (*domain.Order, error) {
o, exists := m.orders[id]
if !exists {
return nil, domain.ErrOrderNotFound
}
return o, nil
}

func (m *mockOrderRepo) ListOrdersByUserID(ctx context.Context, userID uuid.UUID) ([]domain.Order, error) {
var list []domain.Order
for _, o := range m.orders {
if o.UserID == userID {
list = append(list, *o)
}
}
return list, nil
}

func (m *mockOrderRepo) ListAllOrders(ctx context.Context) ([]domain.Order, error) {
var list []domain.Order
for _, o := range m.orders {
list = append(list, *o)
}
return list, nil
}

func (m *mockOrderRepo) UpdateOrderStatus(ctx context.Context, orderID uuid.UUID, newStatus string) (*domain.Order, error) {
o, exists := m.orders[orderID]
if !exists {
return nil, domain.ErrOrderNotFound
}
o.Status = newStatus
return o, nil
}

type mockProductCache struct {
invalidated bool
}

func (m *mockProductCache) GetProducts(ctx context.Context, cacheKey string) ([]domain.Product, error) {
return nil, domain.ErrProductNotFound
}
func (m *mockProductCache) SetProducts(ctx context.Context, cacheKey string, products []domain.Product, ttl time.Duration) error {
return nil
}
func (m *mockProductCache) InvalidateAll(ctx context.Context) error {
m.invalidated = true
return nil
}

// --- Tests ---

func TestAuthService_RegisterAndLogin(t *testing.T) {
repo := newMockUserRepo()
cfg := &config.Config{JWTSecret: "test-secret-key", JWTExpiryHours: 1}
authSvc := service.NewAuthService(repo, cfg)
ctx := context.Background()

user, err := authSvc.Register(ctx, domain.RegisterRequest{
FullName: "Test Engineer",
Email:    "engineer@nexuscore.com",
Password: "StrongPassword123",
})
if err != nil {
t.Fatalf("expected no error on register, got %v", err)
}
if user.Role != "user" {
t.Errorf("expected default role 'user', got %s", user.Role)
}

// Duplicate email test
_, err = authSvc.Register(ctx, domain.RegisterRequest{
FullName: "Duplicate Engineer",
Email:    "engineer@nexuscore.com",
Password: "StrongPassword123",
})
if err != domain.ErrEmailAlreadyExists {
t.Errorf("expected ErrEmailAlreadyExists, got %v", err)
}

// Login success test
authResp, err := authSvc.Login(ctx, domain.LoginRequest{
Email:    "engineer@nexuscore.com",
Password: "StrongPassword123",
})
if err != nil {
t.Fatalf("expected successful login, got %v", err)
}
if authResp.AccessToken == "" {
t.Error("expected non-empty JWT access token")
}
}

func TestOrderService_CreateAndCancel(t *testing.T) {
orderRepo := newMockOrderRepo()
cache := &mockProductCache{}
discardLogger := slog.New(slog.NewTextHandler(io.Discard, nil))
orderSvc := service.NewOrderService(orderRepo, cache, discardLogger)

ctx := context.Background()
ownerID := uuid.New()
otherUserID := uuid.New()
productID := uuid.New()

// Reject duplicate products in single order
_, err := orderSvc.CreateOrder(ctx, ownerID, domain.CreateOrderRequest{
Items: []domain.CreateOrderItemRequest{
{ProductID: productID, Quantity: 1},
{ProductID: productID, Quantity: 2},
},
})
if err != domain.ErrDuplicateOrderProducts {
t.Errorf("expected ErrDuplicateOrderProducts, got %v", err)
}

// Valid order creation
order, err := orderSvc.CreateOrder(ctx, ownerID, domain.CreateOrderRequest{
Notes: "Unit test order",
Items: []domain.CreateOrderItemRequest{
{ProductID: productID, Quantity: 2},
},
})
if err != nil {
t.Fatalf("expected order creation success, got %v", err)
}
if !cache.invalidated {
t.Error("expected product cache to be invalidated on order creation")
}

// Forbidden access by different user
_, err = orderSvc.GetOrderByID(ctx, otherUserID, "user", order.ID)
if err != domain.ErrOrderForbiddenAccess {
t.Errorf("expected ErrOrderForbiddenAccess, got %v", err)
}

// Cancel order by owner
cancelled, err := orderSvc.CancelOrder(ctx, ownerID, "user", order.ID)
if err != nil {
t.Fatalf("expected order cancellation success, got %v", err)
}
if cancelled.Status != "CANCELLED" {
t.Errorf("expected status CANCELLED, got %s", cancelled.Status)
}
}
