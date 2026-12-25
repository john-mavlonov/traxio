FROM golang:1.23-alpine AS builder
WORKDIR /src
RUN apk add --no-cache git ca-certificates

COPY go.mod ./
COPY . .
ARG APP_VERSION=v1.0.35
RUN --mount=type=cache,target=/go/pkg/mod \
    --mount=type=cache,target=/root/.cache/go-build \
    go mod tidy && CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w -X traxio/internal/api.AppVersion=${APP_VERSION}" -o /out/traxio-server ./cmd/server

FROM alpine:3.20
WORKDIR /app
RUN apk add --no-cache ca-certificates tzdata
COPY --from=builder /out/traxio-server /app/traxio-server
COPY migrations /app/migrations
RUN mkdir -p /app/storage/landings /app/storage/geoip

EXPOSE 8080
ENTRYPOINT ["/app/traxio-server"]
