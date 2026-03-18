# Getting Started

BlitzOrch consists of a central orchestrator server and distributed workers that execute your DAG nodes.

## What is BlitzOrch?

BlitzOrch relies on a simple premise: **Workflows as Data**. You define your workflow as a JSON/YAML DAG (Directed Acyclic Graph), and the orchestrator distributes execution across connected workers.

## Local Setup

To run BlitzOrch locally, you need:
1. **NATS Server:** The messaging backbone.
2. **PostgreSQL / Redis:** For persistence and caching (depending on your setup).
3. **Orchestrator Server:** The Go-based API and streaming server.
4. **Worker Node:** The execution environment (Python or Go) that listens for node tasks.

```bash
# 1. Start infrastructure
docker-compose up -d nats postgres

# 2. Run the Orchestrator
cd server && go run cmd/server/main.go

# 3. Start a Worker
cd worker && python src/worker.py
```

Once running, the UI runs locally on port `3000` while the orchestrator API defaults to port `8080`.
