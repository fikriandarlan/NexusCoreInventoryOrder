# Stage 1: Build binary Go statis
FROM golang:alpine AS builder

WORKDIR /app
RUN apk add --no-cache git ca-certificates

COPY go.mod go.sum ./
RUN go mod download

COPY . .
RUN CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -ldflags="-w -s" -o /app/bin/nexuscore-api ./cmd/api/main.go

# Stage 2: Minimal runtime image
FROM alpine:3.21

WORKDIR /app
RUN apk add --no-cache ca-certificates tzdata && \
    adduser -D -g '' appuser

COPY --from=builder /app/bin/nexuscore-api /app/nexuscore-api

USER appuser
EXPOSE 8080

CMD ["/app/nexuscore-api"]
