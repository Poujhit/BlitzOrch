# Local Testing Guide for BlitzOrch

This guide explains how to build and test the BlitzOrch Docker image locally before pushing to GitHub.

## 1. Build the Docker Image Locally

### Basic Build

```bash
# Build the image with a tag
docker build -t blitzorch:local .
```

### Build with Verbose Output

```bash
# Build with more verbose output to see what's happening
docker build -t blitzorch:local . --progress=plain --no-cache
```

### Build for Specific Platform

```bash
# Build for AMD64 only (faster)
docker build -t blitzorch:local . --platform linux/amd64
```

## 2. Run the Container Locally

### Basic Run

```bash
# Basic run (ports 8000 for API, 3000 for frontend)
docker run -d -p 8000:8000 -p 3000:3000 --name blitzorch-test blitzorch:local
```

### Run with Data Persistence

```bash
# Run with volume for data persistence
docker run -d \
  -p 8000:8000 \
  -p 3000:3000 \
  -v blitzorch_data:/app/data \
  --name blitzorch-test \
  blitzorch:local
```

### Run with Custom Environment Variables

```bash
# Run with custom environment variables
docker run -d \
  -p 8000:8000 \
  -p 3000:3000 \
  -e LOG_LEVEL=DEBUG \
  -e SQLITE_DB_PATH=/app/data/workflows.db \
  -e HTTP_PORT=8000 \
  --name blitzorch-test \
  blitzorch:local
```

### Run with Custom Ports

```bash
# If default ports are in use
docker run -d \
  -p 8080:8000 \
  -p 3001:3000 \
  --name blitzorch-test \
  blitzorch:local
```

## 3. Test the Application

### Quick Health Checks

```bash
# Check if containers are running
docker ps

# Test the health endpoint
curl http://localhost:8000/health

# Test the frontend
curl http://localhost:3000

# Test Executor status
curl http://localhost:8000/executor/status
```

### Test Dynamic API URLs

The frontend now automatically detects the correct API URL:

```bash
# Test that frontend calls the correct API in Docker
# 1. Start the container
docker run -d -p 8000:8000 -p 3000:3000 --name blitzorch-test blitzorch:local

# 2. Open browser to http://localhost:3000
# 3. Check browser developer tools > Network tab
# 4. API calls should go to http://localhost:8000 (same host, port 8000)

# Test with custom domain (simulating production)
# Add to /etc/hosts: 127.0.0.1 myapp.local
echo "127.0.0.1 myapp.local" | sudo tee -a /etc/hosts

# Run container accessible via custom domain
docker run -d -p 8000:8000 -p 3000:3000 --name blitzorch-test blitzorch:local

# Open http://myapp.local:3000 in browser
# API calls should now go to http://myapp.local:8000
```

### Test API Endpoints

```bash
# Register a user
curl -X POST http://localhost:8000/auth/register \
  -H "Content-Type: application/json" \
  -d '{"username":"test","email":"test@example.com","password":"password123"}'

# Login
curl -X POST http://localhost:8000/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"test","password":"password123"}'

# List workflows (requires auth token)
curl -X GET http://localhost:8000/workflows \
  -H "Authorization: Bearer YOUR_TOKEN_HERE"

# Create a speedrun (schema discovery)
curl -X POST http://localhost:8000/nodes/speedrun \
  -H "Authorization: Bearer YOUR_TOKEN_HERE" \
  -H "Content-Type: application/json" \
  -d '{
    "node_type": "python",
    "python_code": "def main(inputs):\n    return {\"msg\": \"hello\"}",
    "test_inputs": {}
  }'
```

### Test Frontend in Browser

- Open http://localhost:3000 in your browser
- Check if React app loads properly
- Test navigation and API calls
- Verify responsive design

## 4. Debug and Monitor

### View Logs

```bash
# View all container logs
docker logs -f blitzorch-test

# View last 50 lines
docker logs --tail 50 blitzorch-test

# View logs with timestamps
docker logs -f -t blitzorch-test
```

### Container Shell Access

```bash
# Get a shell inside the container
docker exec -it blitzorch-test bash

# Check processes inside container
docker exec blitzorch-test ps aux

# Check disk usage
docker exec blitzorch-test df -h

# Check memory usage
docker exec blitzorch-test free -h
```

### Service-Specific Debugging

#### Nginx (Frontend)

```bash
# Check nginx status
docker exec blitzorch-test nginx -t

# Test nginx locally inside container
docker exec blitzorch-test curl http://localhost:3000

# View nginx error logs
docker exec blitzorch-test cat /var/log/nginx/error.log

# Reload nginx config
docker exec blitzorch-test nginx -s reload
```

# Restart Go process (if needed)
docker exec blitzorch-test pkill orchestrator
```

#### Python Worker Pool

```bash
# View Executor logs
docker exec blitzorch-test cat /app/logs/executor.log

# Check if python processes are running
docker exec blitzorch-test ps aux | grep python
```

#### Go Orchestrator

```bash
# Check if Go app is running
docker exec blitzorch-test ps aux | grep orchestrator

# Test database connection
docker exec blitzorch-test sqlite3 /app/data/workflows.db ".tables"

# Check Go app environment
docker exec blitzorch-test env | grep -E "(HTTP_PORT|SQLITE)"

#### Worker Pool Diagnostics

```bash
# Check worker pool status
curl http://localhost:8000/debug/workers

# Test worker connectivity
curl -X POST http://localhost:8000/debug/workers/test
```

## 5. Performance Testing

### Load Testing

```bash
# Simple load test with curl
for i in {1..10}; do
  curl -s http://localhost:8000/health &
done
wait

# Test with Apache Bench (if installed)
ab -n 100 -c 10 http://localhost:8000/health
```

### Resource Monitoring

```bash
# Monitor container resource usage
docker stats blitzorch-test

# Check container resource limits
docker inspect blitzorch-test | grep -A 10 "Memory"
```

## 6. Clean Up After Testing

### Stop and Remove Container

```bash
# Stop the container
docker stop blitzorch-test

# Remove the container
docker rm blitzorch-test

# Stop and remove in one command
docker rm -f blitzorch-test
```

### Clean Up Images and Volumes

```bash
# Remove the test image
docker rmi blitzorch:local

# Remove the volume
docker volume rm blitzorch_data

# Clean up all unused Docker resources
docker system prune -a
```

## 7. Automated Test Script

Create a `test-local.sh` file:

```bash
#!/bin/bash
set -e

echo "🚀 Starting BlitzOrch Local Test..."

# Build
echo "📦 Building Docker image..."
docker build -t blitzorch:local . --progress=plain

# Clean up any existing test container
echo "🧹 Cleaning up existing test container..."
docker rm -f blitzorch-test 2>/dev/null || true

# Start container
echo "🔄 Starting container..."
docker run -d -p 8000:8000 -p 3000:3000 --name blitzorch-test blitzorch:local

# Wait for startup
echo "⏳ Waiting 15 seconds for startup..."
sleep 15

# Test endpoints
echo "🔍 Testing endpoints..."
HEALTH_STATUS=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:8000/health)
FRONTEND_STATUS=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:3000)

if [ "$HEALTH_STATUS" = "200" ]; then
    echo "✅ API Health OK (Status: $HEALTH_STATUS)"
else
    echo "❌ API Health Failed (Status: $HEALTH_STATUS)"
fi

if [ "$FRONTEND_STATUS" = "200" ]; then
    echo "✅ Frontend OK (Status: $FRONTEND_STATUS)"
else
    echo "❌ Frontend Failed (Status: $FRONTEND_STATUS)"
fi

# Show logs
echo "📋 Container logs (last 20 lines):"
docker logs --tail 20 blitzorch-test

# Show container status
echo "📊 Container status:"
docker ps --filter name=blitzorch-test

echo "🎯 Test complete! Container is running at:"
echo "   Frontend: http://localhost:3000"
echo "   API: http://localhost:8000"
echo ""
echo "To stop and clean up:"
echo "   docker rm -f blitzorch-test"
```

Make it executable and run:

```bash
chmod +x test-local.sh
./test-local.sh
```

## 8. Troubleshooting Common Issues

### Build Issues

```bash
# If build fails due to network issues
docker build -t blitzorch:local . --network=host

# If npm install fails
docker build -t blitzorch:local . --build-arg BUILDKIT_INLINE_CACHE=1
```

### Runtime Issues

```bash
# If container exits immediately
docker logs blitzorch-test

# If ports are already in use
docker run -d -p 8001:8000 -p 3001:3000 --name blitzorch-test blitzorch:local

# If database issues
docker exec blitzorch-test ls -la /app/data/
```

### Permission Issues

```bash
# If permission denied errors
docker exec --user root blitzorch-test chown -R blitzorch:blitzorch /app/data
```

## 9. Integration with Development

### Development Workflow

1. Make code changes
2. Run `./test-local.sh`
3. Verify functionality
4. Commit and push to trigger GitHub Actions
5. Monitor GitHub Actions build

### Hot Reload for Development

For active development, consider running components separately:

```bash
# Frontend development server
cd frontend && npm run dev

# Backend with live reload
go run cmd/orchestrator-server/main.go
```

Then use Docker only for final testing before deployment.
