package postgres

import (
"context"
"errors"
"fmt"

"github.com/fikriandarlan/NexusCoreInventoryOrderAPI/internal/domain"
"github.com/google/uuid"
"github.com/jackc/pgx/v5"
"github.com/jackc/pgx/v5/pgconn"
"github.com/jackc/pgx/v5/pgxpool"
)

type userRepository struct {
db *pgxpool.Pool
}

func NewUserRepository(db *pgxpool.Pool) domain.UserRepository {
return &userRepository{db: db}
}

func (r *userRepository) Create(ctx context.Context, user *domain.User) error {
query := `
INSERT INTO users (full_name, email, password_hash, role)
VALUES ($1, $2, $3, $4)
RETURNING id, created_at, updated_at
`
err := r.db.QueryRow(ctx, query,
user.FullName,
user.Email,
user.PasswordHash,
user.Role,
).Scan(&user.ID, &user.CreatedAt, &user.UpdatedAt)

if err != nil {
var pgErr *pgconn.PgError
if errors.As(err, &pgErr) && pgErr.Code == "23505" {
return domain.ErrEmailAlreadyExists
}
return fmt.Errorf("failed to create user: %w", err)
}
return nil
}

func (r *userRepository) GetByEmail(ctx context.Context, email string) (*domain.User, error) {
query := `
SELECT id, full_name, email, password_hash, role, created_at, updated_at
FROM users
WHERE email = $1
`
var u domain.User
err := r.db.QueryRow(ctx, query, email).Scan(
&u.ID, &u.FullName, &u.Email, &u.PasswordHash, &u.Role, &u.CreatedAt, &u.UpdatedAt,
)
if err != nil {
if errors.Is(err, pgx.ErrNoRows) {
return nil, domain.ErrUserNotFound
}
return nil, fmt.Errorf("failed to get user by email: %w", err)
}
return &u, nil
}

func (r *userRepository) GetByID(ctx context.Context, id uuid.UUID) (*domain.User, error) {
query := `
SELECT id, full_name, email, password_hash, role, created_at, updated_at
FROM users
WHERE id = $1
`
var u domain.User
err := r.db.QueryRow(ctx, query, id).Scan(
&u.ID, &u.FullName, &u.Email, &u.PasswordHash, &u.Role, &u.CreatedAt, &u.UpdatedAt,
)
if err != nil {
if errors.Is(err, pgx.ErrNoRows) {
return nil, domain.ErrUserNotFound
}
return nil, fmt.Errorf("failed to get user by id: %w", err)
}
return &u, nil
}
