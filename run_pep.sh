set -o allexport
source .env
set +o allexport
python3 python_execution_plane/pep_server.py