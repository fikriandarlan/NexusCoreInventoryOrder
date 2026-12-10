package http

import (
"encoding/json"
"errors"
"net/http"
"strconv"

"github.com/fikriandarlan/NexusCoreInventoryOrderAPI/internal/domain"
"github.com/fikriandarlan/NexusCoreInventoryOrderAPI/internal/handler/http/middleware"
"github.com/fikriandarlan/NexusCoreInventoryOrderAPI/pkg/response"
"github.com/go-chi/chi/v5"
"github.com/go-playground/validator/v10"
"github.com/google/uuid"
)

type InventoryHandler struct {
service  domain.InventoryService
validate *validator.Validate
}

func NewInventoryHandler(service domain.InventoryService, validate *validator.Validate) *InventoryHandler {
return &InventoryHandler{
service:  service,
validate: validate,
}
}

func (h *InventoryHandler) RegisterRoutes(r chi.Router, jwtSecret string) {
// Categories
r.Route("/categories", func(r chi.Router) {
r.Get("/", h.ListCategories)

r.Group(func(r chi.Router) {
r.Use(middleware.Authenticate(jwtSecret))
r.Use(middleware.RequireRole("admin"))
r.Post("/", h.CreateCategory)
})
})

// Products
r.Route("/products", func(r chi.Router) {
r.Get("/", h.ListProducts)
r.Get("/{id}", h.GetProductByID)

r.Group(func(r chi.Router) {
r.Use(middleware.Authenticate(jwtSecret))
r.Use(middleware.RequireRole("admin"))
r.Post("/", h.CreateProduct)
r.Put("/{id}", h.UpdateProduct)
r.Delete("/{id}", h.DeleteProduct)
})
})
}

func (h *InventoryHandler) CreateCategory(w http.ResponseWriter, r *http.Request) {
var req domain.CreateCategoryRequest
if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
response.Error(w, http.StatusBadRequest, "Invalid JSON request body", err.Error())
return
}
if err := h.validate.Struct(req); err != nil {
response.Error(w, http.StatusUnprocessableEntity, "Validation failed", response.FormatValidationErrors(err))
return
}

cat, err := h.service.CreateCategory(r.Context(), req)
if err != nil {
if errors.Is(err, domain.ErrCategoryAlreadyExists) {
response.Error(w, http.StatusConflict, err.Error(), nil)
return
}
response.Error(w, http.StatusInternalServerError, "Failed to create category", err.Error())
return
}

response.Success(w, http.StatusCreated, "Category created successfully", cat)
}

func (h *InventoryHandler) ListCategories(w http.ResponseWriter, r *http.Request) {
categories, err := h.service.ListCategories(r.Context())
if err != nil {
response.Error(w, http.StatusInternalServerError, "Failed to list categories", err.Error())
return
}
response.Success(w, http.StatusOK, "Categories retrieved successfully", categories)
}

func (h *InventoryHandler) CreateProduct(w http.ResponseWriter, r *http.Request) {
var req domain.CreateProductRequest
if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
response.Error(w, http.StatusBadRequest, "Invalid JSON request body", err.Error())
return
}
if err := h.validate.Struct(req); err != nil {
response.Error(w, http.StatusUnprocessableEntity, "Validation failed", response.FormatValidationErrors(err))
return
}

prod, err := h.service.CreateProduct(r.Context(), req)
if err != nil {
if errors.Is(err, domain.ErrSKUAlreadyExists) {
response.Error(w, http.StatusConflict, err.Error(), nil)
return
}
response.Error(w, http.StatusInternalServerError, "Failed to create product", err.Error())
return
}

response.Success(w, http.StatusCreated, "Product created successfully", prod)
}

func (h *InventoryHandler) ListProducts(w http.ResponseWriter, r *http.Request) {
q := r.URL.Query()
catID, _ := strconv.Atoi(q.Get("category_id"))
onlyActive := q.Get("only_active") == "true"

filter := domain.ProductFilter{
Search:     q.Get("search"),
CategoryID: catID,
OnlyActive: onlyActive,
}

products, cacheStatus, err := h.service.ListProducts(r.Context(), filter)
if err != nil {
response.Error(w, http.StatusInternalServerError, "Failed to list products", err.Error())
return
}

w.Header().Set("X-Cache", cacheStatus)
response.Success(w, http.StatusOK, "Products retrieved successfully", products)
}

func (h *InventoryHandler) GetProductByID(w http.ResponseWriter, r *http.Request) {
id, err := uuid.Parse(chi.URLParam(r, "id"))
if err != nil {
response.Error(w, http.StatusBadRequest, "Invalid product UUID", nil)
return
}

prod, err := h.service.GetProductByID(r.Context(), id)
if err != nil {
if errors.Is(err, domain.ErrProductNotFound) {
response.Error(w, http.StatusNotFound, err.Error(), nil)
return
}
response.Error(w, http.StatusInternalServerError, "Failed to get product", err.Error())
return
}

response.Success(w, http.StatusOK, "Product retrieved successfully", prod)
}

func (h *InventoryHandler) UpdateProduct(w http.ResponseWriter, r *http.Request) {
id, err := uuid.Parse(chi.URLParam(r, "id"))
if err != nil {
response.Error(w, http.StatusBadRequest, "Invalid product UUID", nil)
return
}

var req domain.UpdateProductRequest
if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
response.Error(w, http.StatusBadRequest, "Invalid JSON request body", err.Error())
return
}
if err := h.validate.Struct(req); err != nil {
response.Error(w, http.StatusUnprocessableEntity, "Validation failed", response.FormatValidationErrors(err))
return
}

prod, err := h.service.UpdateProduct(r.Context(), id, req)
if err != nil {
if errors.Is(err, domain.ErrProductNotFound) {
response.Error(w, http.StatusNotFound, err.Error(), nil)
return
}
response.Error(w, http.StatusInternalServerError, "Failed to update product", err.Error())
return
}

response.Success(w, http.StatusOK, "Product updated successfully", prod)
}

func (h *InventoryHandler) DeleteProduct(w http.ResponseWriter, r *http.Request) {
id, err := uuid.Parse(chi.URLParam(r, "id"))
if err != nil {
response.Error(w, http.StatusBadRequest, "Invalid product UUID", nil)
return
}

if err := h.service.DeleteProduct(r.Context(), id); err != nil {
if errors.Is(err, domain.ErrProductNotFound) {
response.Error(w, http.StatusNotFound, err.Error(), nil)
return
}
response.Error(w, http.StatusInternalServerError, "Failed to delete product", err.Error())
return
}

response.Success(w, http.StatusOK, "Product deleted successfully", nil)
}
