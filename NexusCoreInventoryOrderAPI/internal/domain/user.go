package domain

import (
"context"
"errors"
"time"

"github.com/google/uuid"
)

var (
ErrUserNotFound       = errors.New("user not found")
ErrEmailAlreadyExists = errors.New("email already registered")
ErrInvalidCredentials = errors.New("invalid email or password")
)

type User struct {
ID           uuid.UUID `json:"id"`
FullName     string    `json:"full_name"`
Email        string    `json:"email"`
PasswordHash string    `json:"-"`
Role         string    `json:"role"`
CreatedAt    time.Time `json:"created_at"`
UpdatedAt    time.Time `json:"updated_at"`
}

type RegisterRequest struct {
FullName string `json:"full_name" validate:"required,min=3,max=100"`
Email    string `json:"email" validate:"required,email,max=150"`
Password string `json:"password" validate:"required,min=6,max=72"`
}

type LoginRequest struct {
Email    string `json:"email" validate:"required,email"`
Password string `json:"password" validate:"required"`
}

type AuthResponse struct {
AccessToken string `json:"access_token"`
TokenType   string `json:"token_type"`
ExpiresIn   int    `json:"expires_in_seconds"`
User        User   `json:"user"`
}

type UserRepository interface {
Create(ctx context.Context, user *User) error
GetByEmail(ctx context.Context, email string) (*User, error)
GetByID(ctx context.Context, id uuid.UUID) (*User, error)
}

type AuthService interface {
Register(ctx context.Context, req RegisterRequest) (*User, error)
Login(ctx context.Context, req LoginRequest) (*AuthResponse, error)
GetProfile(ctx context.Context, userID uuid.UUID) (*User, error)
SeedDefaultAdmin(ctx context.Context, fullName, email, plainPassword string) error
}
