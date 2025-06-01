#!/bin/bash

# Exit on any error
set -e

# Enable debug output if DEBUG is set
if [ "${DEBUG:-false}" = "true" ]; then
    set -x
fi

# Function to log messages with timestamp
log() {
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1"
}

log "Starting PEP server..."

# Check if .env file exists and source it
if [ -f ".env" ]; then
    log "Loading environment variables from .env file"
    set -o allexport
    source .env
    set +o allexport
else
    log "Warning: .env file not found, using system environment variables"
fi

# Verify Python3 is available
if ! command -v python3 &> /dev/null; then
    log "ERROR: python3 is not installed or not in PATH"
    exit 1
fi

# Verify the PEP server script exists
if [ ! -f "python_execution_plane/pep_server.py" ]; then
    log "ERROR: PEP server script not found at python_execution_plane/pep_server.py"
    exit 1
fi

# Set default environment variables if not already set
export INSTALL_DEPENDENCIES="${INSTALL_DEPENDENCIES:-true}"
export ORCHESTRATOR_DEPS_ENDPOINT="${ORCHESTRATOR_DEPS_ENDPOINT:-http://localhost:8080/api/dependencies}"
export PEP_LOG_LEVEL="${PEP_LOG_LEVEL:-INFO}"

log "Environment variables:"
log "  INSTALL_DEPENDENCIES=$INSTALL_DEPENDENCIES"
log "  ORCHESTRATOR_DEPS_ENDPOINT=$ORCHESTRATOR_DEPS_ENDPOINT"
log "  PEP_LOG_LEVEL=$PEP_LOG_LEVEL"

# Start the PEP server
log "Executing: python3 python_execution_plane/pep_server.py"
exec python3 python_execution_plane/pep_server.py