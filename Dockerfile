# syntax=docker/dockerfile:1.4
# Backend Dockerfile for BlitzOrch - Optimized for faster builds

# ============================================
# Stage 1: Go Builder
# ============================================
FROM golang:1.24-bookworm AS go-builder

WORKDIR /build

# Copy go mod files first (changes less frequently = better caching)
COPY go.mod go.sum ./

# Download dependencies with cache mount
RUN --mount=type=cache,target=/go/pkg/mod \
  go mod download

# Copy source code
COPY internal/ ./internal/
COPY cmd/ ./cmd/

# Build with cache mount for faster rebuilds
# Note: CGO_ENABLED=1 required for go-sqlite3
RUN --mount=type=cache,target=/go/pkg/mod \
  --mount=type=cache,target=/root/.cache/go-build \
  go build -ldflags="-s -w" -o orchestrator ./cmd/orchestrator-server

# ============================================
# Stage 2: Python Dependencies
# ============================================
FROM python:3.11-slim-bookworm AS python-deps

WORKDIR /python-deps

# Copy requirements first for caching
COPY python_execution_plane/requirements.txt ./

# Install Python dependencies with cache mount
RUN --mount=type=cache,target=/root/.cache/pip \
  pip install --no-cache-dir -r requirements.txt supervisor

# ============================================
# Stage 3: Final Runtime Image
# ============================================
FROM python:3.11-slim-bookworm AS runtime

# Avoid prompts from apt
ENV DEBIAN_FRONTEND=noninteractive

# Install only runtime dependencies (minimal)
RUN apt-get update && \
  apt-get install -y --no-install-recommends \
  curl \
  sqlite3 \
  ca-certificates \
  supervisor && \
  rm -rf /var/lib/apt/lists/* && \
  apt-get clean

# Create application directory
WORKDIR /app

# Copy Python packages from python-deps stage
COPY --from=python-deps /usr/local/lib/python3.11/site-packages /usr/local/lib/python3.11/site-packages
COPY --from=python-deps /usr/local/bin /usr/local/bin

# Copy Go binary from builder stage
COPY --from=go-builder /build/orchestrator ./orchestrator

# Copy Python runner scripts from builder stage (Go code expects them at /build/internal/...)
COPY --from=go-builder /build/internal/core/execution_coordinator/runner.py /build/internal/core/execution_coordinator/runner.py
COPY --from=go-builder /build/internal/core/execution_coordinator/worker_runner.py /build/internal/core/execution_coordinator/worker_runner.py

# Copy Python execution plane
COPY python_execution_plane/ ./python_execution_plane/

# Copy configuration and scripts
COPY supervisord.conf manage_supervisor.sh run_pep.sh ./
RUN chmod +x manage_supervisor.sh run_pep.sh orchestrator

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