FROM golang:1.26-alpine AS builder

WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download

COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/tandajaga-api ./cmd/server

FROM alpine:3.21

RUN apk add --no-cache ca-certificates tzdata wget \
    && addgroup -S tandajaga && adduser -S tandajaga -G tandajaga \
    && mkdir -p /data/vault && chown -R tandajaga:tandajaga /data/vault

WORKDIR /app
COPY --from=builder /out/tandajaga-api /app/tandajaga-api

USER tandajaga
EXPOSE 8080

HEALTHCHECK --interval=10s --timeout=3s --retries=5 \
  CMD wget -qO- http://localhost:8080/api/v1/health || exit 1

CMD ["/app/tandajaga-api"]

