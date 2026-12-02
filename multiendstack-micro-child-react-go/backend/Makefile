.PHONY: dev build test check lint

dev:
	go run ./cmd/server

build:
	mkdir -p dist
	go build -trimpath -o dist/server ./cmd/server

test:
	go test ./...

check: test
	go vet ./...

lint:
	golangci-lint run ./...