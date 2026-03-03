#!/bin/bash
set -e

# Get the directory where the script is located
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
# Get the project root directory (assuming script is in scripts/)
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

# Change to project root
cd "$PROJECT_ROOT"

echo "🏗️  Building BlitzOrch Docker image with ARM64 optimizations for M2..."

# Enable BuildKit for cache mount features (faster rebuilds)
export DOCKER_BUILDKIT=1

# Build the Docker image with ARM64 platform for M2 compatibility
# Note: Removed --no-cache to leverage BuildKit cache mounts for faster rebuilds
# Use --no-cache only when you need a completely fresh build
docker build \
    --platform linux/arm64 \
    --progress=plain \
    -t blitzorch:latest .

echo "✅ Build completed successfully!"

echo "🚀 Starting BlitzOrch container for testing..."

# Stop and remove any existing container with the same name
docker rm -f blitzorch-test 2>/dev/null || true

# Run the container in detached mode for better control
docker run \
    --platform linux/arm64 \
    --rm \
    -d \
    -p 8000:8000 \
    --name blitzorch-test \
    blitzorch:latest

echo "📋 Container started: blitzorch-test"
echo "🔍 Checking container health..."

# Wait for container to initialize
sleep 10

# Check if container is still running
if docker ps --filter "name=blitzorch-test" --format "{{.Names}}" | grep -q blitzorch-test; then
    echo "✅ Container is running!"
    
    # Test the health endpoint
    echo "🩺 Testing health endpoint..."
    for i in {1..10}; do
        if curl -sf http://localhost:8000/health; then
            echo ""
            echo "✅ Health check passed!"
            break
        else
            echo "⏳ Waiting for health check (attempt $i/10)..."
            sleep 3
        fi
    done
    
    echo "📊 Checking container logs for errors..."
    docker logs blitzorch-test 2>&1 | grep -i error || echo "No errors found in logs"
    
    echo "🛑 Stopping test container..."
    docker stop blitzorch-test
    
else
    echo "❌ Container failed to start or crashed"
    echo "📋 Container logs:"
    docker logs blitzorch-test 2>&1 || echo "No logs available"
    exit 1
fi

echo "🎉 Build and test completed successfully on M2!"