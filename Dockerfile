# Single-stage build for BlitzOrch application
FROM ubuntu:22.04

# Avoid prompts from apt
ENV DEBIAN_FRONTEND=noninteractive

# Install system dependencies with robust error handling
RUN apt-get clean && \
    rm -rf /var/lib/apt/lists/* && \
    for i in 1 2 3; do \
        apt-get update --fix-missing && \
        apt-get install -y \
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
            nginx && \
        rm -rf /var/lib/apt/lists/* && \
        break || \
        (echo "Attempt $i failed, retrying in 10 seconds..." && sleep 10); \
    done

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
RUN rm -f *.d.ts && rm -rf dist/ && npm ci && npx vite build --mode production

# Move built frontend to nginx web root
RUN rm -rf /var/www/html/* && cp -r dist/* /var/www/html/

# Clean up frontend source
WORKDIR /app
RUN rm -rf frontend/

# Configure nginx for React SPA
RUN echo 'server {' > /etc/nginx/sites-available/default && \
    echo '    listen 3000;' >> /etc/nginx/sites-available/default && \
    echo '    server_name localhost;' >> /etc/nginx/sites-available/default && \
    echo '    root /var/www/html;' >> /etc/nginx/sites-available/default && \
    echo '    index index.html;' >> /etc/nginx/sites-available/default && \
    echo '' >> /etc/nginx/sites-available/default && \
    echo '    # Handle client-side routing (SPA)' >> /etc/nginx/sites-available/default && \
    echo '    location / {' >> /etc/nginx/sites-available/default && \
    echo '        try_files $uri $uri/ /index.html;' >> /etc/nginx/sites-available/default && \
    echo '    }' >> /etc/nginx/sites-available/default && \
    echo '' >> /etc/nginx/sites-available/default && \
    echo '    # Cache static assets' >> /etc/nginx/sites-available/default && \
    echo '    location ~* \.(js|css|png|jpg|jpeg|gif|ico|svg)$ {' >> /etc/nginx/sites-available/default && \
    echo '        expires 1y;' >> /etc/nginx/sites-available/default && \
    echo '        add_header Cache-Control "public, immutable";' >> /etc/nginx/sites-available/default && \
    echo '    }' >> /etc/nginx/sites-available/default && \
    echo '' >> /etc/nginx/sites-available/default && \
    echo '    # Gzip compression' >> /etc/nginx/sites-available/default && \
    echo '    gzip on;' >> /etc/nginx/sites-available/default && \
    echo '    gzip_vary on;' >> /etc/nginx/sites-available/default && \
    echo '    gzip_min_length 1024;' >> /etc/nginx/sites-available/default && \
    echo '    gzip_types text/plain text/css text/xml text/javascript application/javascript application/xml+rss application/json;' >> /etc/nginx/sites-available/default && \
    echo '}' >> /etc/nginx/sites-available/default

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
RUN echo '#!/bin/bash' > start.sh && \
    echo 'set -e' >> start.sh && \
    echo '' >> start.sh && \
    echo 'echo "Starting BlitzOrch..."' >> start.sh && \
    echo '' >> start.sh && \
    echo '# Start nginx for React frontend' >> start.sh && \
    echo 'nginx -g "daemon off;" &' >> start.sh && \
    echo '' >> start.sh && \
    echo '# Start Go orchestrator (it will start supervisord internally)' >> start.sh && \
    echo 'exec ./orchestrator' >> start.sh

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