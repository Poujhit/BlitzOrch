# Backend Dockerfile for BlitzOrch
FROM ubuntu:22.04

# Avoid prompts from apt
ENV DEBIAN_FRONTEND=noninteractive

# Install build dependencies and runtime dependencies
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
            ca-certificates && \
        rm -rf /var/lib/apt/lists/* && \
        break || \
        (echo "Attempt $i failed, retrying in 10 seconds..." && sleep 10); \
    done

# Install Go 1.24 with architecture detection
RUN ARCH=$(dpkg --print-architecture) && \
    case "$ARCH" in \
        amd64) GO_ARCH="amd64" ;; \
        arm64) GO_ARCH="arm64" ;; \
        *) echo "Unsupported architecture: $ARCH" && exit 1 ;; \
    esac && \
    wget https://go.dev/dl/go1.24.2.linux-${GO_ARCH}.tar.gz \
    && tar -C /usr/local -xzf go1.24.2.linux-${GO_ARCH}.tar.gz \
    && rm go1.24.2.linux-${GO_ARCH}.tar.gz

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

# # Clean up Go installation and build dependencies after build
# RUN rm -rf internal/ cmd/ go.mod go.sum /usr/local/go /go && \
#     apt-get remove -y git build-essential wget && \
#     apt-get autoremove -y && \
#     apt-get clean && \
#     rm -rf /var/lib/apt/lists/*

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

# Update supervisord config for container - this is what will make the supervisor run in the foreground and a blocking process so commenting it.
# RUN sed -i 's|nodaemon=false|nodaemon=true|g' supervisord.conf

# Create simple startup script
RUN echo '#!/bin/bash' > start.sh && \
    echo 'set -e' >> start.sh && \
    echo '' >> start.sh && \
    echo 'echo "Starting BlitzOrch Backend..."' >> start.sh && \
    echo '' >> start.sh && \
    echo '# Start Go orchestrator (it will start supervisord internally)' >> start.sh && \
    echo 'exec ./orchestrator' >> start.sh

RUN chmod +x start.sh

# Expose port 8000 for the orchestrator
EXPOSE 8000

# Set environment variables with correct port
ENV HTTP_PORT=8000
ENV SQLITE_DB_PATH=/app/data/workflows.db
ENV PEP_LOG_LEVEL=INFO
ENV INSTALL_DEPENDENCIES=true
ENV ORCHESTRATOR_DEPS_ENDPOINT=http://localhost:8000/api/dependencies
ENV ORCHESTRATOR_FRONTEND_URL=http://localhost:3000
ENV DOCKER_MODE=true

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3 \
    CMD curl -f http://localhost:8000/health || exit 1

# Start the application
CMD ["./start.sh"] 