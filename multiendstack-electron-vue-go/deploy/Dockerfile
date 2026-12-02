FROM golang:1.27.4-bookworm AS builder
WORKDIR /src
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/cmd ./cmd
COPY backend/internal ./internal
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -o /out/server ./cmd/server
FROM debian:bookworm-slim AS assets
COPY dist/backend/ /artifacts/
RUN mkdir /static && if [ -d /artifacts/static ]; then cp -a /artifacts/static/. /static/; fi
FROM debian:bookworm-slim
WORKDIR /app
RUN mkdir -p /app/data /app/backend && chown -R 10001:10001 /app
ENV MULTIENDSTACK_BIND_ADDRESS=0.0.0.0 SERVER_PORT=8080 MULTIENDSTACK_DB_FILE=/app/data/multiendstack-go.sqlite MULTIENDSTACK_STATIC_DIR=/app/backend/static
COPY --from=builder --chown=10001:10001 /out/server /app/backend/server
COPY --from=assets --chown=10001:10001 /static/ /app/backend/static/
USER 10001:10001
EXPOSE 8080
ENTRYPOINT ["/app/backend/server"]
