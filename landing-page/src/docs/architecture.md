# Architecture

BlitzOrch uses a decoupled, distributed execution architecture designed to prevent orchestration bottlenecks.

## Orchestrator Server
The central brain is written in Go. It handles:
- Exposing the REST API for creating and queuing workflows.
- Exposing the websocket/SSE streams for real-time frontend tracking.
- Storing workflow history and tracking run states in PostgreSQL.
- Pushing node execution tasks to the unified message bus.

## NATS Worker Model
BlitzOrch leverages **NATS JetStream** as its resilient messaging backbone.
- Tasks are dispatched to specific NATS subjects based on the target execution language (e.g., Python, Go) or worker group.
- Workers (often Python environments) listen to their queues, pull down the nodes, execute them locally, and push the results back via the bus.
- This decoupled model enables infinite horizontal scaling simply by spinning up more listener nodes.

## Streaming
The gap between the worker completing a step and the frontend updating is near zero. As workers push discrete node-completion events (or log chunks) to NATS, the Orchestrator instantly routes them straight to the connected client via SSE streams.
