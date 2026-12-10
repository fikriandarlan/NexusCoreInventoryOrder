package middleware

import (
"context"
"net/http"
"strings"

"github.com/fikriandarlan/NexusCoreInventoryOrderAPI/pkg/response"
"github.com/fikriandarlan/NexusCoreInventoryOrderAPI/pkg/security"
)

type contextKey string

const UserContextKey contextKey = "auth_user"

func Authenticate(jwtSecret string) func(http.Handler) http.Handler {
return func(next http.Handler) http.Handler {
return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
authHeader := r.Header.Get("Authorization")
if authHeader == "" {
response.Error(w, http.StatusUnauthorized, "Missing Authorization header", nil)
return
}

parts := strings.SplitN(authHeader, " ", 2)
if len(parts) != 2 || !strings.EqualFold(parts[0], "Bearer") {
response.Error(w, http.StatusUnauthorized, "Invalid Authorization header format, expected 'Bearer <token>'", nil)
return
}

claims, err := security.ValidateToken(parts[1], jwtSecret)
if err != nil {
response.Error(w, http.StatusUnauthorized, "Invalid or expired token", err.Error())
return
}

ctx := context.WithValue(r.Context(), UserContextKey, claims)
next.ServeHTTP(w, r.WithContext(ctx))
})
}
}

func RequireRole(allowedRoles ...string) func(http.Handler) http.Handler {
return func(next http.Handler) http.Handler {
return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
claims, ok := GetUserFromContext(r.Context())
if !ok {
response.Error(w, http.StatusUnauthorized, "Unauthorized access", nil)
return
}

for _, role := range allowedRoles {
if claims.Role == role {
next.ServeHTTP(w, r)
return
}
}

response.Error(w, http.StatusForbidden, "Forbidden: insufficient role permissions", nil)
})
}
}

func GetUserFromContext(ctx context.Context) (*security.JWTClaims, bool) {
claims, ok := ctx.Value(UserContextKey).(*security.JWTClaims)
return claims, ok
}
