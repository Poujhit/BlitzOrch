# BlitzOrch Simple Docker Setup

## Quick Start

### 1. Build the image

```bash
docker build -t blitzorch .
```

### 2. Run with default settings

```bash
docker run -d -p 8000:8000 -p 3000:3000 --name blitzorch blitzorch
```

### 3. Run with custom environment variables

```bash
docker run -d \
  -p 8000:8000 \
  -p 3000:3000 \
  --name blitzorch \
  -e HTTP_PORT=8000 \
  -e SQLITE_DB_PATH=/app/data/workflows.db \
  -e PEP_LOG_LEVEL=DEBUG \
  -e INSTALL_DEPENDENCIES=true \
  -e ORCHESTRATOR_DEPS_ENDPOINT=http://localhost:8000/api/dependencies \
  -v blitzorch_data:/app/data \
  blitzorch
```

### 4. Run with environment file

Create a `.env` file:

```bash
# .env file
HTTP_PORT=8000
SQLITE_DB_PATH=/app/data/workflows.db
PEP_LOG_LEVEL=INFO
INSTALL_DEPENDENCIES=true
ORCHESTRATOR_DEPS_ENDPOINT=http://localhost:8000/api/dependencies
```

Then run:

```bash
docker run -d \
  -p 8000:8000 \
  -p 3000:3000 \
  --name blitzorch \
  --env-file .env \
  -v blitzorch_data:/app/data \
  blitzorch
```

## Access the application

- Frontend: http://localhost:3000
- Backend API: http://localhost:8000
- Health check: http://localhost:8000/health

### Dynamic API URL Configuration

The frontend automatically detects the correct API URL:

- **Development**: Uses `http://localhost:8000`
- **Docker/Production**: Uses the current hostname with port 8000
- **Custom Environment**: Set `VITE_API_BASE_URL` environment variable

#### Environment Variable Override

Create a `.env` file in the `frontend/` directory:

```bash
# frontend/.env
VITE_API_BASE_URL=https://your-api-domain.com
```

Then rebuild the frontend:

```bash
cd frontend && npm run build
```

## Available Environment Variables

| Variable                     | Default                                  | Description                      |
| ---------------------------- | ---------------------------------------- | -------------------------------- |
| `HTTP_PORT`                  | `8000`                                   | Port for the Go orchestrator     |
| `SQLITE_DB_PATH`             | `/app/data/workflows.db`                 | SQLite database file path        |
| `PEP_LOG_LEVEL`              | `INFO`                                   | Python Execution Plane log level |
| `INSTALL_DEPENDENCIES`       | `true`                                   | Auto-install Python dependencies |
| `ORCHESTRATOR_DEPS_ENDPOINT` | `http://localhost:8000/api/dependencies` | Dependencies API endpoint        |

## Common Commands

```bash
# Build
docker build -t blitzorch .

# Run with volume for data persistence
docker run -d -p 8000:8000 -p 3000:3000 -v blitzorch_data:/app/data --name blitzorch blitzorch

# View logs
docker logs -f blitzorch

# Stop
docker stop blitzorch

# Remove
docker rm blitzorch

# Shell access
docker exec -it blitzorch bash

# Check supervisor status
docker exec blitzorch supervisorctl status
```

## Troubleshooting

### Port conflicts

If ports 8000 or 3000 are already in use:

```bash
docker run -d -p 8080:8000 -p 3001:3000 --name blitzorch blitzorch
```

### View PEP logs

```bash
docker exec blitzorch cat /app/logs/pep_server.log
```

### Restart PEP server

```bash
docker exec blitzorch ./manage_supervisor.sh restart-pep
```
