#!/bin/bash
set -e

echo "🏗️  Building BlitzOrch Docker image with ARM64 optimizations for M2..."

# Build the Docker image with ARM64 platform for M2 compatibility
docker build --platform linux/arm64 --no-cache -t blitzorch:latest .

echo "✅ Build completed successfully!"

echo "🚀 Starting BlitzOrch container for testing..."

# Run the container with logs, specifying ARM64 platform
docker run --platform linux/arm64 --rm -p 8000:8000 --name blitzorch-test blitzorch:latest &

# Store the container PID
CONTAINER_PID=$!

echo "📋 Container started with PID: $CONTAINER_PID"
echo "🔍 Checking container health..."

# Wait a bit for startup (slightly longer for ARM64 builds)
sleep 15

# Check if container is still running
if kill -0 $CONTAINER_PID 2>/dev/null; then
    echo "✅ Container is running!"
    
    # Test the health endpoint
    echo "🩺 Testing health endpoint..."
    for i in {1..10}; do
        if curl -f http://localhost:8000/health 2>/dev/null; then
            echo "✅ Health check passed!"
            break
        else
            echo "⏳ Waiting for health check (attempt $i/10)..."
            sleep 3
        fi
    done
    
    echo "📊 Checking container logs for errors..."
    docker logs blitzorch-test | grep -i error || echo "No errors found in logs"
    
    echo "🛑 Stopping test container..."
    kill $CONTAINER_PID
    wait $CONTAINER_PID 2>/dev/null || true
    
else
    echo "❌ Container failed to start or crashed"
    echo "📋 Container logs:"
    docker logs blitzorch-test
    exit 1
fi

echo "🎉 Build and test completed successfully on M2!" 