package middleware

import (
"fmt"
"net/http"
"strconv"
"time"

"github.com/fikriandarlan/NexusCoreInventoryOrderAPI/pkg/response"
"github.com/redis/go-redis/v9"
)

func RateLimit(client *redis.Client, maxRequests int, window time.Duration) func(http.Handler) http.Handler {
return func(next http.Handler) http.Handler {
return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
key := fmt.Sprintf("nexuscore:ratelimit:%s", r.RemoteAddr)
ctx := r.Context()

count, err := client.Incr(ctx, key).Result()
if err == nil {
if count == 1 {
_ = client.Expire(ctx, key, window).Err()
}
w.Header().Set("X-RateLimit-Limit", strconv.Itoa(maxRequests))
remaining := maxRequests - int(count)
if remaining < 0 {
remaining = 0
}
w.Header().Set("X-RateLimit-Remaining", strconv.Itoa(remaining))

if int(count) > maxRequests {
response.Error(w, http.StatusTooManyRequests, "Rate limit exceeded. Please try again later.", nil)
return
}
}

next.ServeHTTP(w, r)
})
}
}
