#!/bin/bash

# Setup script for Supervisor and PEP server management

set -e

echo "Installing Supervisor..."
pip3 install supervisor

echo "Making scripts executable..."
chmod +x run_pep.sh
chmod +x manage_supervisor.sh

echo "Setup completed!"
echo ""
echo "Usage:"
echo "  Start Supervisor:     ./manage_supervisor.sh start"
echo "  Check status:         ./manage_supervisor.sh status"
echo "  Restart PEP server:   ./manage_supervisor.sh restart-pep"
echo "  View logs:            ./manage_supervisor.sh logs"
echo "  Stop Supervisor:      ./manage_supervisor.sh stop" 