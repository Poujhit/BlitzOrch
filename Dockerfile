# Single-stage build for BlitzOrch application
FROM ubuntu:22.04

# Avoid prompts from apt
ENV DEBIAN_FRONTEND=noninteractive

# Install system dependencies
RUN apt-get update && apt-get install -y \
    curl \
    wget \
    git \
    build-essential \
    python3 \
    python3-pip \
    python3-venv \
    supervisor \
    sqlite3 \
    ca-certificates \
    nginx \
    && rm -rf /var/lib/apt/lists/*

# Install Node.js 18
RUN curl -fsSL https://deb.nodesource.com/setup_18.x | bash - \
    && apt-get install -y nodejs

# Install Go 1.24
RUN wget https://go.dev/dl/go1.24.2.linux-amd64.tar.gz \
    && tar -C /usr/local -xzf go1.24.2.linux-amd64.tar.gz \
    && rm go1.24.2.linux-amd64.tar.gz

# Set Go environment
ENV PATH="/usr/local/go/bin:${PATH}"
ENV GOPATH="/go"
ENV PATH="${GOPATH}/bin:${PATH}"

# Create application directory
WORKDIR /app

# Copy and build Go application
COPY go.mod go.sum ./
RUN go mod download

COPY internal/ ./internal/
COPY cmd/ ./cmd/
RUN go build -o orchestrator ./cmd/orchestrator-server

# Clean up Go source code (keep only the binary)
RUN rm -rf internal/ cmd/ go.mod go.sum

# Copy and build React frontend
COPY frontend/ ./frontend/
WORKDIR /app/frontend
RUN npm ci && npm run build

# Move built frontend to nginx web root
RUN rm -rf /var/www/html/* && cp -r dist/* /var/www/html/

# Clean up frontend source
WORKDIR /app
RUN rm -rf frontend/

# Configure nginx for React SPA
RUN cat > /etc/nginx/sites-available/default << 'EOF'
server {
    listen 3000;
    server_name localhost;
    root /var/www/html;
    index index.html;

    # Handle client-side routing (SPA)
    location / {
        try_files $uri $uri/ /index.html;
    }

    # Cache static assets
    location ~* \.(js|css|png|jpg|jpeg|gif|ico|svg)$ {
        expires 1y;
        add_header Cache-Control "public, immutable";
    }

    # Gzip compression
    gzip on;
    gzip_vary on;
    gzip_min_length 1024;
    gzip_types text/plain text/css text/xml text/javascript application/javascript application/xml+rss application/json;
}
EOF

# Install Python dependencies and setup PEP
COPY python_execution_plane/ ./python_execution_plane/
RUN pip3 install --no-cache-dir -r python_execution_plane/requirements.txt
RUN pip3 install supervisor

# Copy supervisor and management scripts
COPY supervisord.conf ./
COPY manage_supervisor.sh ./
COPY run_pep.sh ./
RUN chmod +x manage_supervisor.sh run_pep.sh

# Create necessary directories
RUN mkdir -p logs data pep_io_tasks

# Update supervisord config for container
RUN sed -i 's|nodaemon=false|nodaemon=true|g' supervisord.conf

# Create simple startup script
RUN cat > start.sh << 'EOF'
#!/bin/bash
set -e

echo "Starting BlitzOrch..."

# Start nginx for React frontend
nginx -g 'daemon off;' &

# Start Go orchestrator (it will start supervisord internally)
exec ./orchestrator
EOF

RUN chmod +x start.sh

# Expose ports
EXPOSE 8000 3000

# Set environment variables
ENV HTTP_PORT=8000
ENV SQLITE_DB_PATH=/app/data/workflows.db
ENV PEP_LOG_LEVEL=INFO
ENV INSTALL_DEPENDENCIES=true
ENV ORCHESTRATOR_DEPS_ENDPOINT=http://localhost:8000/api/dependencies

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3 \
    CMD curl -f http://localhost:8000/health || exit 1

# Start the application
CMD ["./start.sh"] 