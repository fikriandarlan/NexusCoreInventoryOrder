package http

import (
"encoding/json"
"errors"
"net/http"

"github.com/fikriandarlan/NexusCoreInventoryOrderAPI/internal/domain"
"github.com/fikriandarlan/NexusCoreInventoryOrderAPI/internal/handler/http/middleware"
"github.com/fikriandarlan/NexusCoreInventoryOrderAPI/pkg/response"
"github.com/go-chi/chi/v5"
"github.com/go-playground/validator/v10"
"github.com/google/uuid"
)

type OrderHandler struct {
service  domain.OrderService
validate *validator.Validate
}

func NewOrderHandler(service domain.OrderService, validate *validator.Validate) *OrderHandler {
return &OrderHandler{
service:  service,
validate: validate,
}
}

func (h *OrderHandler) RegisterRoutes(r chi.Router, jwtSecret string) {
r.Route("/orders", func(r chi.Router) {
r.Use(middleware.Authenticate(jwtSecret))

r.Post("/", h.CreateOrder)
r.Get("/", h.ListOrders)
r.Get("/{id}", h.GetOrderByID)
r.Patch("/{id}/cancel", h.CancelOrder)

r.Group(func(r chi.Router) {
r.Use(middleware.RequireRole("admin"))
r.Patch("/{id}/status", h.UpdateOrderStatus)
})
})
}

func (h *OrderHandler) CreateOrder(w http.ResponseWriter, r *http.Request) {
claims, ok := middleware.GetUserFromContext(r.Context())
if !ok {
response.Error(w, http.StatusUnauthorized, "Unauthorized", nil)
return
}
userID, err := uuid.Parse(claims.UserID)
if err != nil {
response.Error(w, http.StatusBadRequest, "Invalid user ID in token", nil)
return
}

var req domain.CreateOrderRequest
if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
response.Error(w, http.StatusBadRequest, "Invalid JSON request body", err.Error())
return
}
if err := h.validate.Struct(req); err != nil {
response.Error(w, http.StatusUnprocessableEntity, "Validation failed", response.FormatValidationErrors(err))
return
}

order, err := h.service.CreateOrder(r.Context(), userID, req)
if err != nil {
switch {
case errors.Is(err, domain.ErrProductNotFound):
response.Error(w, http.StatusNotFound, err.Error(), nil)
case errors.Is(err, domain.ErrInsufficientStock),
errors.Is(err, domain.ErrProductInactive),
errors.Is(err, domain.ErrEmptyOrderItems),
errors.Is(err, domain.ErrDuplicateOrderProducts):
response.Error(w, http.StatusBadRequest, err.Error(), nil)
default:
response.Error(w, http.StatusInternalServerError, "Failed to create order", err.Error())
}
return
}

response.Success(w, http.StatusCreated, "Order created successfully", order)
}

func (h *OrderHandler) ListOrders(w http.ResponseWriter, r *http.Request) {
claims, ok := middleware.GetUserFromContext(r.Context())
if !ok {
response.Error(w, http.StatusUnauthorized, "Unauthorized", nil)
return
}
userID, err := uuid.Parse(claims.UserID)
if err != nil {
response.Error(w, http.StatusBadRequest, "Invalid user ID in token", nil)
return
}

orders, err := h.service.ListOrders(r.Context(), userID, claims.Role)
if err != nil {
response.Error(w, http.StatusInternalServerError, "Failed to retrieve orders", err.Error())
return
}

response.Success(w, http.StatusOK, "Orders retrieved successfully", orders)
}

func (h *OrderHandler) GetOrderByID(w http.ResponseWriter, r *http.Request) {
claims, ok := middleware.GetUserFromContext(r.Context())
if !ok {
response.Error(w, http.StatusUnauthorized, "Unauthorized", nil)
return
}
userID, err := uuid.Parse(claims.UserID)
if err != nil {
response.Error(w, http.StatusBadRequest, "Invalid user ID in token", nil)
return
}

orderID, err := uuid.Parse(chi.URLParam(r, "id"))
if err != nil {
response.Error(w, http.StatusBadRequest, "Invalid order UUID", nil)
return
}

order, err := h.service.GetOrderByID(r.Context(), userID, claims.Role, orderID)
if err != nil {
switch {
case errors.Is(err, domain.ErrOrderNotFound):
response.Error(w, http.StatusNotFound, err.Error(), nil)
case errors.Is(err, domain.ErrOrderForbiddenAccess):
response.Error(w, http.StatusForbidden, err.Error(), nil)
default:
response.Error(w, http.StatusInternalServerError, "Failed to retrieve order", err.Error())
}
return
}

response.Success(w, http.StatusOK, "Order retrieved successfully", order)
}

func (h *OrderHandler) CancelOrder(w http.ResponseWriter, r *http.Request) {
claims, ok := middleware.GetUserFromContext(r.Context())
if !ok {
response.Error(w, http.StatusUnauthorized, "Unauthorized", nil)
return
}
userID, err := uuid.Parse(claims.UserID)
if err != nil {
response.Error(w, http.StatusBadRequest, "Invalid user ID in token", nil)
return
}

orderID, err := uuid.Parse(chi.URLParam(r, "id"))
if err != nil {
response.Error(w, http.StatusBadRequest, "Invalid order UUID", nil)
return
}

order, err := h.service.CancelOrder(r.Context(), userID, claims.Role, orderID)
if err != nil {
switch {
case errors.Is(err, domain.ErrOrderNotFound):
response.Error(w, http.StatusNotFound, err.Error(), nil)
case errors.Is(err, domain.ErrOrderForbiddenAccess):
response.Error(w, http.StatusForbidden, err.Error(), nil)
case errors.Is(err, domain.ErrOrderCannotBeCancelled):
response.Error(w, http.StatusBadRequest, err.Error(), nil)
default:
response.Error(w, http.StatusInternalServerError, "Failed to cancel order", err.Error())
}
return
}

response.Success(w, http.StatusOK, "Order cancelled and stock restored", order)
}

func (h *OrderHandler) UpdateOrderStatus(w http.ResponseWriter, r *http.Request) {
orderID, err := uuid.Parse(chi.URLParam(r, "id"))
if err != nil {
response.Error(w, http.StatusBadRequest, "Invalid order UUID", nil)
return
}

var req domain.UpdateOrderStatusRequest
if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
response.Error(w, http.StatusBadRequest, "Invalid JSON request body", err.Error())
return
}
if err := h.validate.Struct(req); err != nil {
response.Error(w, http.StatusUnprocessableEntity, "Validation failed", response.FormatValidationErrors(err))
return
}

order, err := h.service.UpdateOrderStatus(r.Context(), orderID, req.Status)
if err != nil {
switch {
case errors.Is(err, domain.ErrOrderNotFound):
response.Error(w, http.StatusNotFound, err.Error(), nil)
case errors.Is(err, domain.ErrInvalidOrderStatus):
response.Error(w, http.StatusBadRequest, err.Error(), nil)
default:
response.Error(w, http.StatusInternalServerError, "Failed to update order status", err.Error())
}
return
}

response.Success(w, http.StatusOK, "Order status updated successfully", order)
}
