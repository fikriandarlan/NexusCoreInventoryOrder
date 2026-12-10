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

type AuthHandler struct {
authService domain.AuthService
validate    *validator.Validate
}

func NewAuthHandler(authService domain.AuthService, validate *validator.Validate) *AuthHandler {
return &AuthHandler{
authService: authService,
validate:    validate,
}
}

func (h *AuthHandler) RegisterRoutes(r chi.Router, jwtSecret string) {
r.Route("/auth", func(r chi.Router) {
r.Post("/register", h.Register)
r.Post("/login", h.Login)

r.Group(func(r chi.Router) {
r.Use(middleware.Authenticate(jwtSecret))
r.Get("/me", h.Me)
})
})
}

func (h *AuthHandler) Register(w http.ResponseWriter, r *http.Request) {
var req domain.RegisterRequest
if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
response.Error(w, http.StatusBadRequest, "Invalid JSON request body", err.Error())
return
}

if err := h.validate.Struct(req); err != nil {
response.Error(w, http.StatusUnprocessableEntity, "Validation failed", response.FormatValidationErrors(err))
return
}

user, err := h.authService.Register(r.Context(), req)
if err != nil {
if errors.Is(err, domain.ErrEmailAlreadyExists) {
response.Error(w, http.StatusConflict, err.Error(), nil)
return
}
response.Error(w, http.StatusInternalServerError, "Failed to register user", err.Error())
return
}

response.Success(w, http.StatusCreated, "User registered successfully", user)
}

func (h *AuthHandler) Login(w http.ResponseWriter, r *http.Request) {
var req domain.LoginRequest
if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
response.Error(w, http.StatusBadRequest, "Invalid JSON request body", err.Error())
return
}

if err := h.validate.Struct(req); err != nil {
response.Error(w, http.StatusUnprocessableEntity, "Validation failed", response.FormatValidationErrors(err))
return
}

authResp, err := h.authService.Login(r.Context(), req)
if err != nil {
if errors.Is(err, domain.ErrInvalidCredentials) {
response.Error(w, http.StatusUnauthorized, err.Error(), nil)
return
}
response.Error(w, http.StatusInternalServerError, "Failed to login", err.Error())
return
}

response.Success(w, http.StatusOK, "Login successful", authResp)
}

func (h *AuthHandler) Me(w http.ResponseWriter, r *http.Request) {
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

user, err := h.authService.GetProfile(r.Context(), userID)
if err != nil {
if errors.Is(err, domain.ErrUserNotFound) {
response.Error(w, http.StatusNotFound, err.Error(), nil)
return
}
response.Error(w, http.StatusInternalServerError, "Failed to fetch profile", err.Error())
return
}

response.Success(w, http.StatusOK, "Profile retrieved successfully", user)
}
