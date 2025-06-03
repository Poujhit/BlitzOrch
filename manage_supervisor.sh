#!/bin/bash

# Simple Supervisor management script

# Function to clear logs
clear_logs() {
    echo "Clearing logs..."
    rm -f pep_server.log pep_server_error.log supervisord.log
    rm -f pep_server.log.* pep_server_error.log.* supervisord.log.*
    echo "Logs clearelod."
}

# Function to start supervisord
start() {
    echo "Starting Supervisor..."
    supervisord -c supervisord.conf
}

# Function to stop supervisord
stop() {
    echo "Stopping Supervisor..."
    supervisorctl -c supervisord.conf shutdown
}

# Function to restart PEP server
restart_pep() {
    echo "Restarting PEP server..."
    supervisorctl -c supervisord.conf restart pep-server
}

# Function to get status
status() {
    supervisorctl -c supervisord.conf status
}

# Function to show logs
logs() {
    supervisorctl -c supervisord.conf tail -f pep-server
}

# Main script
case "${1:-}" in
    start)
        start
        ;;
    start-clean)
        clear_logs
        start
        ;;
    stop)
        stop
        ;;
    restart-pep)
        restart_pep
        ;;
    status)
        status
        ;;
    logs)
        logs
        ;;
    clear-logs)
        clear_logs
        ;;
    *)
        echo "Usage: $0 {start|start-clean|stop|restart-pep|status|logs|clear-logs}"
        exit 1
        ;;
esac 