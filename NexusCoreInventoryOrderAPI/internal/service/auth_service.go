package service

import (
"context"
"errors"
"fmt"
"strings"

"github.com/fikriandarlan/NexusCoreInventoryOrderAPI/internal/config"
"github.com/fikriandarlan/NexusCoreInventoryOrderAPI/internal/domain"
"github.com/fikriandarlan/NexusCoreInventoryOrderAPI/pkg/security"
"github.com/google/uuid"
)

type authService struct {
userRepo domain.UserRepository
cfg      *config.Config
}

func NewAuthService(userRepo domain.UserRepository, cfg *config.Config) domain.AuthService {
return &authService{
userRepo: userRepo,
cfg:      cfg,
}
}

func (s *authService) Register(ctx context.Context, req domain.RegisterRequest) (*domain.User, error) {
email := strings.ToLower(strings.TrimSpace(req.Email))

hashedPassword, err := security.HashPassword(req.Password)
if err != nil {
return nil, fmt.Errorf("failed to hash password: %w", err)
}

user := &domain.User{
FullName:     strings.TrimSpace(req.FullName),
Email:        email,
PasswordHash: hashedPassword,
Role:         "user",
}

if err := s.userRepo.Create(ctx, user); err != nil {
return nil, err
}

return user, nil
}

func (s *authService) Login(ctx context.Context, req domain.LoginRequest) (*domain.AuthResponse, error) {
email := strings.ToLower(strings.TrimSpace(req.Email))

user, err := s.userRepo.GetByEmail(ctx, email)
if err != nil {
if errors.Is(err, domain.ErrUserNotFound) {
return nil, domain.ErrInvalidCredentials
}
return nil, err
}

if !security.CheckPasswordHash(req.Password, user.PasswordHash) {
return nil, domain.ErrInvalidCredentials
}

token, err := security.GenerateToken(
user.ID.String(),
user.Email,
user.Role,
s.cfg.JWTSecret,
s.cfg.JWTExpiryHours,
)
if err != nil {
return nil, fmt.Errorf("failed to generate access token: %w", err)
}

return &domain.AuthResponse{
AccessToken: token,
TokenType:   "Bearer",
ExpiresIn:   s.cfg.JWTExpiryHours * 3600,
User:        *user,
}, nil
}

func (s *authService) GetProfile(ctx context.Context, userID uuid.UUID) (*domain.User, error) {
return s.userRepo.GetByID(ctx, userID)
}

func (s *authService) SeedDefaultAdmin(ctx context.Context, fullName, email, plainPassword string) error {
normalizedEmail := strings.ToLower(strings.TrimSpace(email))
_, err := s.userRepo.GetByEmail(ctx, normalizedEmail)
if err == nil {
return nil // Admin sudah ada
}
if !errors.Is(err, domain.ErrUserNotFound) {
return err
}

hashedPassword, err := security.HashPassword(plainPassword)
if err != nil {
return err
}

admin := &domain.User{
FullName:     fullName,
Email:        normalizedEmail,
PasswordHash: hashedPassword,
Role:         "admin",
}
return s.userRepo.Create(ctx, admin)
}
