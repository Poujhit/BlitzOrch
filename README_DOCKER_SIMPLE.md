# BlitzOrch Docker Setup

This guide explains how to deploy BlitzOrch using separate Docker images for frontend and backend.

## Architecture

- **Backend Image**: `poujhit112313/blitzorch` - Go orchestrator + Python PEP + SQLite
- **Frontend Image**: `poujhit112313/blitzorch-frontend` - React app served with nginx

## Quick Start

### 1. Build images locally

```bash
# Build backend image
docker build -t blitzorch:local .

# Build frontend image
docker build -t blitzorch-frontend:local ./frontend
```

### 2. Run with default settings

```bash
# Run backend (API + PEP)
docker run -d -p 8000:8000 --name blitzorch-backend blitzorch:local

# Run frontend
docker run -d -p 3000:80 --name blitzorch-frontend blitzorch-frontend:local
```

### 3. Run with Docker network (recommended)

```bash
# Create network
docker network create blitzorch-net

# Run backend
docker run -d \
  --network blitzorch-net \
  --name blitzorch-backend \
  -p 8000:8000 \
  -v blitzorch_data:/app/data \
  blitzorch:local

# Run frontend
docker run -d \
  --network blitzorch-net \
  --name blitzorch-frontend \
  -p 3000:80 \
  blitzorch-frontend:local
```

### 4. Using production images

```bash
# Pull and run backend
docker run -d -p 8000:8000 --name blitzorch-backend poujhit112313/blitzorch:latest

# Pull and run frontend
docker run -d -p 3000:80 --name blitzorch-frontend poujhit112313/blitzorch-frontend:latest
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

### Backend Environment Variables

| Variable                     | Default                                  | Description                      |
| ---------------------------- | ---------------------------------------- | -------------------------------- |
| `HTTP_PORT`                  | `8000`                                   | Port for the Go orchestrator     |
| `SQLITE_DB_PATH`             | `/app/data/workflows.db`                 | SQLite database file path        |
| `PEP_LOG_LEVEL`              | `INFO`                                   | Python Execution Plane log level |
| `INSTALL_DEPENDENCIES`       | `true`                                   | Auto-install Python dependencies |
| `ORCHESTRATOR_DEPS_ENDPOINT` | `http://localhost:8000/api/dependencies` | Dependencies API endpoint        |

### Frontend Environment Variables

| Variable            | Default | Description                  |
| ------------------- | ------- | ---------------------------- |
| `VITE_API_BASE_URL` | auto    | API base URL (auto-detected) |

## Common Commands

```bash
# Build both images
docker build -t blitzorch:local .
docker build -t blitzorch-frontend:local ./frontend

# Run with volume for data persistence
docker run -d -p 8000:8000 -v blitzorch_data:/app/data --name blitzorch-backend blitzorch:local
docker run -d -p 3000:80 --name blitzorch-frontend blitzorch-frontend:local

# View logs
docker logs -f blitzorch-backend
docker logs -f blitzorch-frontend

# Stop
docker stop blitzorch-backend blitzorch-frontend

# Remove
docker rm blitzorch-backend blitzorch-frontend

# Shell access
docker exec -it blitzorch-backend bash
docker exec -it blitzorch-frontend sh

# Check supervisor status (backend only)
docker exec blitzorch-backend supervisorctl status
```

## Troubleshooting

### Port conflicts

If ports 8000 or 3000 are already in use:

```bash
docker run -d -p 8080:8000 --name blitzorch-backend blitzorch:local
docker run -d -p 3001:80 --name blitzorch-frontend blitzorch-frontend:local
```

### View PEP logs (backend)

```bash
docker exec blitzorch-backend cat /app/logs/pep_server.log
```

### Restart PEP server (backend)

```bash
docker exec blitzorch-backend ./manage_supervisor.sh restart-pep
```

### Frontend not connecting to backend

Check that the frontend can reach the backend:

```bash
# From frontend container
docker exec blitzorch-frontend wget -qO- http://blitzorch-backend:8000/health
```
