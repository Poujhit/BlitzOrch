#!/bin/bash

# Script to view all BlitzOrch logs in real-time
# This will show logs from the main server and Python subprocesses

echo "===================================="
echo "BlitzOrch Consolidated Log Viewer"
echo "===================================="
echo ""

# Get the directory where the script is located
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
# Get the project root directory (assuming script is in scripts/)
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

# Change to project root
cd "$PROJECT_ROOT"

# Create logs directory if it doesn't exist
mkdir -p logs

echo "Starting log monitoring..."
echo "Press Ctrl+C to exit"
echo ""

# Function to tail multiple log files
tail_logs() {
    # Use multitail if available, otherwise fall back to tail
    if command -v multitail &> /dev/null; then
        multitail \
            -l "journalctl -f -u blitzorch 2>/dev/null || echo 'No systemd service logs'" \
            -s 2
    else
        echo "Installing multitail for better log viewing experience..."
        echo "For now, using basic tail. Install multitail with: sudo apt-get install multitail"
        echo ""
        
        # Basic approach - tail the main log dir if possible, or just wait
        echo "Watching for logs..."
        tail -f logs/*.log 2>/dev/null || echo "No logs found yet"
    fi
}

# Set up trap to clean up on exit
trap 'echo ""; echo "Log monitoring stopped."; exit 0' INT

# Start tailing logs
tail_logs 