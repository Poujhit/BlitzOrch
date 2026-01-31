#!/bin/bash
set -e

# Get the directory where the script is located
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
# Get the project root directory (assuming script is in scripts/)
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

# Change to project root
cd "$PROJECT_ROOT"

echo "🏗️  Building BlitzOrch Docker image..."

# Enable BuildKit for cache mount features
export DOCKER_BUILDKIT=1

# Build the Docker image
docker build \
    --platform linux/arm64 \
    --progress=plain \
    -f docker/Dockerfile \
    -t blitzorch:latest .

echo "✅ Build completed!"

# Stop any existing container
docker rm -f blitzorch 2>/dev/null || true

echo "🚀 Starting BlitzOrch backend on port 8000..."

# Run the container (foreground, with logs visible)
docker run \
    --platform linux/arm64 \
    --rm \
    -p 8000:8000 \
    --env-file .env \
    --name blitzorch \
    blitzorch:latest
