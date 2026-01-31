# syntax=docker/dockerfile:1.4
# Backend Dockerfile for BlitzOrch - Optimized for faster builds

# ============================================
# Stage 1: Go Builder
# ============================================
FROM golang:1.25.6-bookworm AS go-builder

WORKDIR /build

# Copy go mod files first (changes less frequently = better caching)
COPY server/go.mod server/go.sum ./server/

# Download dependencies with cache mount
WORKDIR /build/server
RUN --mount=type=cache,target=/go/pkg/mod \
  go mod download

# Copy source code
COPY server/ ./

# Build with cache mount for faster rebuilds
# Note: CGO_ENABLED=1 required for go-sqlite3
RUN --mount=type=cache,target=/go/pkg/mod \
  --mount=type=cache,target=/root/.cache/go-build \
  go build -ldflags="-s -w" -o ../orchestrator ./cmd/blitzorch

# ============================================
# Stage 2: Final Runtime Image
# ============================================
FROM python:3.11-slim-bookworm AS runtime

# Avoid prompts from apt
ENV DEBIAN_FRONTEND=noninteractive

# Install only runtime dependencies (minimal)
RUN apt-get update && \
  apt-get install -y --no-install-recommends \
  curl \
  sqlite3 \
  ca-certificates && \
  rm -rf /var/lib/apt/lists/* && \
  apt-get clean

# Create application directory
WORKDIR /app

# Copy Go binary from builder stage
COPY --from=go-builder /build/orchestrator ./orchestrator

# Copy Python runner scripts from builder stage (Go code expects them at locations relative to binary or config)
# We place them in the expected structure
COPY --from=go-builder /build/server/internal/executor/runner.py /app/server/internal/executor/runner.py
COPY --from=go-builder /build/server/internal/executor/worker_runner.py /app/server/internal/executor/worker_runner.py

# Copy configuration and scripts
# Copy scripts
COPY scripts/ ./scripts/

# Create necessary directories
RUN mkdir -p logs data pep_io_tasks

# Create simple startup script
RUN printf '%s\n' '#!/bin/bash' 'set -e' 'echo "Starting BlitzOrch Backend..."' 'exec ./orchestrator' > start.sh && \
  chmod +x start.sh

# Expose port 8000 for the orchestrator
EXPOSE 8000

# Set environment variables
ENV HTTP_PORT=8000 \
  SQLITE_DB_PATH=/app/data/workflows.db \
  PEP_LOG_LEVEL=INFO \
  INSTALL_DEPENDENCIES=true \
  ORCHESTRATOR_DEPS_ENDPOINT=http://localhost:8000/api/dependencies \
  ORCHESTRATOR_FRONTEND_URL=http://localhost:3000 \
  DOCKER_MODE=true

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3 \
  CMD curl -f http://localhost:8000/health || exit 1

# Start the application
CMD ["./start.sh"]