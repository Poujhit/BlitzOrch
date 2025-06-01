#!/bin/bash

# Script to view all BlitzOrch logs in real-time
# This will show logs from the main server and Python subprocesses

echo "===================================="
echo "BlitzOrch Consolidated Log Viewer"
echo "===================================="
echo ""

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
            -l "tail -f logs/pep_server.log" \
            -l "tail -f logs/supervisord.log" \
            -l "journalctl -f -u blitzorch 2>/dev/null || echo 'No systemd service logs'" \
            -s 2
    else
        echo "Installing multitail for better log viewing experience..."
        echo "For now, using basic tail. Install multitail with: sudo apt-get install multitail"
        echo ""
        
        # Basic approach - tail the main PEP server log
        if [ -f "logs/pep_server.log" ]; then
            echo "Tailing PEP server logs (includes subprocess output):"
            tail -f logs/pep_server.log
        else
            echo "No logs found yet. Make sure the server is running."
            echo "Watching for log file creation..."
            while [ ! -f "logs/pep_server.log" ]; do
                sleep 1
            done
            tail -f logs/pep_server.log
        fi
    fi
}

# Set up trap to clean up on exit
trap 'echo ""; echo "Log monitoring stopped."; exit 0' INT

# Start tailing logs
tail_logs 