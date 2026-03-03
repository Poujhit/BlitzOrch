# BlitzOrch Phase 2.5 — Backend Orchestration Platform

> Transform BlitzOrch from a workflow executor into a **full-stack backend orchestration platform** for building APIs, workflows, and data pipelines.

---

## Current State (Phase 1–2)

| Component | Status |
|---|---|
| DAG workflow engine (Go) | ✅ |
| Node types: Python, HTTP, Transform, Conditional, Delay | ✅ |
| Synchronous + SSE streaming execution | ✅ |
| JWT auth, SQLite/GORM persistence | ✅ |
| NATS-based Python worker pool | ✅ |
| Dependency management, Schema discovery | ✅ |
| Callback system, Initial context injection | ✅ |
| Visual workflow canvas (React) | ✅ |
| LLM-generated Python nodes (agentic) | ✅ |

---

## Phase 2.5 Feature Categories

### 1. 🌐 Workflow-as-API (Core Differentiator)

Turn any workflow into an instant REST API endpoint — **the killer feature**.

| Feature | Description | Priority |
|---|---|---|
| **API Endpoint Generation** | Auto-generate REST endpoints from workflows (`POST /api/v1/{workflow_id}`) with OpenAPI spec | 🔴 Critical |
| **API Gateway Layer** | Rate limiting, throttling, API key auth, CORS, request validation | 🔴 Critical |
| **Input Schema Validation** | JSON Schema validation on API inputs, auto-derived from `initial_context` types | 🔴 Critical |
| **Response Shaping** | Configure which node outputs make it into the API response, with field mapping | 🟡 High |
| **Versioned APIs** | Version workflows independently, route traffic between versions (A/B, canary) | 🟡 High |
| **Webhook Triggers** | Inbound webhooks that trigger workflows with payload mapping | 🟡 High |
| **API Documentation** | Auto-generated Swagger/OpenAPI docs per published workflow | 🟡 High |
| **API Keys & Usage Tracking** | Per-key rate limits, usage analytics, quota management | 🟢 Medium |

---

### 2. ⚡ Advanced Workflow Capabilities

Make the DAG engine production-grade.

| Feature | Description | Priority |
|---|---|---|
| **Retry Policies** | Per-node retry with exponential backoff, max attempts, retry conditions | 🔴 Critical |
| **Error Handling Nodes** | Try/catch/finally blocks, fallback branches, error routing | 🔴 Critical |
| **Loops & Iteration** | ForEach node (iterate over arrays), While loops with break conditions | 🔴 Critical |
| **Sub-Workflows** | Invoke other workflows as nodes, with input/output mapping | 🟡 High |
| **Parallel Fan-out/Fan-in** | Dynamic parallelism: spawn N parallel branches from array, aggregate results | 🟡 High |
| **Workflow Templates** | Reusable workflow templates with parameterization | 🟡 High |
| **Timeouts** | Per-node and per-workflow timeout with configurable behavior (fail/skip/fallback) | 🟡 High |
| **Workflow Variables** | Global variables scoped to a workflow run, modifiable by any node | 🟢 Medium |
| **Checkpointing** | Save/restore workflow state for long-running pipelines | 🟢 Medium |

---

### 3. 🔌 New Node Types

Expand the node library for common backend patterns.

| Node Type | Description | Priority |
|---|---|---|
| **Database Query** | Execute SQL (Postgres, MySQL, SQLite) with parameterized queries | 🔴 Critical |
| **Redis** | GET/SET/PUBLISH/SUBSCRIBE with connection pooling | 🟡 High |
| **Email (SMTP)** | Send emails with templates, attachments | 🟡 High |
| **Queue Publish/Subscribe** | Publish to / consume from RabbitMQ, Kafka, NATS topics | 🟡 High |
| **File I/O** | Read/write S3, GCS, or local filesystem | 🟡 High |
| **GraphQL** | Execute GraphQL queries/mutations | 🟢 Medium |
| **gRPC** | Call gRPC services with proto reflection | 🟢 Medium |
| **Cache** | In-memory or Redis cache with TTL, used across workflow runs | 🟢 Medium |
| **JavaScript/TypeScript** | Execute JS/TS code via V8 isolates or Deno | 🟢 Medium |
| **Shell/Bash** | Execute shell commands with sandboxing | 🟢 Medium |
| **LLM Call** | Direct LLM invocation (OpenAI, Anthropic, Ollama) with prompt templates | 🟡 High |
| **Vector DB** | Query Pinecone, Weaviate, ChromaDB for RAG pipelines | 🟢 Medium |

---

### 4. 📊 Data Pipeline Features

Make BlitzOrch competitive for ETL and data processing.

| Feature | Description | Priority |
|---|---|---|
| **Scheduled Workflows (Cron)** | Cron-based triggers with timezone support, missed run handling | 🔴 Critical |
| **Event-Driven Triggers** | File change, database change (CDC), queue message, time-based | 🟡 High |
| **Data Streaming** | Stream data between nodes for large payloads instead of buffering everything in memory | 🟡 High |
| **Batch Processing** | Process data in configurable batch sizes with backpressure | 🟡 High |
| **Schema Registry** | Define, version, and validate data schemas flowing between nodes | 🟢 Medium |
| **Data Lineage** | Track data origin and transformations across pipeline stages | 🟢 Medium |
| **Dead Letter Queue** | Failed records go to DLQ for replay/inspection | 🟢 Medium |

---

### 5. 🔐 Enterprise & Multi-Tenancy

Production-readiness features.

| Feature | Description | Priority |
|---|---|---|
| **Workspaces / Projects** | Multi-tenant isolation with separate workflows, secrets, and quotas | 🔴 Critical |
| **RBAC** | Role-based access: Admin / Editor / Viewer / API-consumer per workspace | 🔴 Critical |
| **Secrets Management** | Encrypted secret store, injectable into node configs (e.g., `{{secrets.DB_PASS}}`) | 🔴 Critical |
| **Environment Variables** | Per-workspace env vars with dev/staging/prod environments | 🟡 High |
| **Audit Logging** | Who did what, when — immutable log of all changes and executions | 🟡 High |
| **SSO/OAuth2** | Login via Google, GitHub, SAML for enterprise | 🟢 Medium |
| **Team Collaboration** | Shared workflows, comments, edit history | 🟢 Medium |

---

### 6. 📈 Observability & Monitoring

Deep insights into every run.

| Feature | Description | Priority |
|---|---|---|
| **Execution Dashboard** | Rich historical view: success rates, P50/P95 latencies, throughput graphs | 🔴 Critical |
| **Distributed Tracing** | OpenTelemetry integration, trace spans per node, export to Jaeger/Zipkin | 🟡 High |
| **Alerting** | Slack, email, webhook alerts on failure thresholds, SLA breaches | 🟡 High |
| **Structured Logging** | JSON structured logs with correlation IDs, exportable to ELK/Loki | 🟡 High |
| **Metrics Export** | Prometheus-compatible `/metrics` endpoint | 🟡 High |
| **Live Debugger** | Step-through execution: pause at breakpoints, inspect data between nodes | 🟢 Medium |
| **Replay & Time Travel** | Re-execute a failed run from the point of failure with modified inputs | 🟢 Medium |

---

### 7. 🧩 Plugin & Extension System

Make BlitzOrch extensible beyond built-in nodes.

| Feature | Description | Priority |
|---|---|---|
| **Custom Node SDK** | Go SDK to build custom node types as plugins (shared libs or gRPC) | 🟡 High |
| **Node Marketplace** | Community-contributed node packages, installable via CLI/UI | 🟢 Medium |
| **Middleware Hooks** | Pre/post execution hooks for logging, transformation, validation | 🟡 High |
| **Custom Auth Providers** | Plug in custom auth backends (LDAP, custom JWT issuers) | 🟢 Medium |

---

### 8. 🛠️ Developer Experience

First-class DX to compete with best-in-class tools.

| Feature | Description | Priority |
|---|---|---|
| **CLI Tool (`blitz`)** | `blitz init`, `blitz deploy`, `blitz run`, `blitz logs`, `blitz test` | 🔴 Critical |
| **Workflow-as-Code (SDK)** | Python & TypeScript SDKs to define workflows programmatically | 🔴 Critical |
| **Local Dev Server** | `blitz dev` — hot-reload workflows, mock external services | 🟡 High |
| **Testing Framework** | Unit test individual nodes, integration test full workflows with assertions | 🟡 High |
| **Import/Export** | YAML/JSON workflow definitions, portable between instances | 🟡 High |
| **Git Integration** | Version control workflows, deploy from Git branches, GitOps support | 🟢 Medium |
| **IDE Extension** | VS Code extension for workflow authoring with IntelliSense | 🟢 Medium |

---

### 9. 🚀 Scalability & Infrastructure

Scale beyond single-node.

| Feature | Description | Priority |
|---|---|---|
| **Horizontal Scaling** | Stateless orchestrator nodes behind a load balancer | 🟡 High |
| **Persistent State Backend** | Swap SQLite for Postgres/Redis for production | 🟡 High |
| **Worker Auto-scaling** | Scale Python workers based on queue depth | 🟡 High |
| **Multi-Language Workers** | Node.js, Go, Rust workers alongside Python | 🟢 Medium |
| **Kubernetes Operator** | CRD-based deployment: `kubectl apply -f workflow.yaml` | 🟢 Medium |

---

## Recommended Phase 2.5 Scope

Focus on the features that transform BlitzOrch from "workflow runner" to "orchestration platform":

### Must-Have (Phase 2.5a)
1. **Workflow-as-API** — endpoint generation, schema validation, API keys
2. **Retry & Error Handling** — retry policies, error routing, timeouts
3. **Scheduled Workflows (Cron)** — cron triggers with UI management
4. **Secrets Management** — encrypted store, `{{secrets.X}}` syntax
5. **Loops (ForEach)** — iterate over arrays with parallel option
6. **Database Query Node** — SQL execution with connection management
7. **CLI Tool** — `blitz run`, `blitz deploy`, `blitz logs`
8. **Execution Dashboard** — historical metrics, success rates, latencies

### Should-Have (Phase 2.5b)
1. **Sub-Workflows** — composable workflow nesting
2. **Webhook Triggers** — inbound webhook → workflow
3. **LLM Call Node** — direct AI model invocation
4. **RBAC + Workspaces** — multi-tenant access control
5. **Workflow-as-Code SDK** — Python/TS programmatic workflow definitions
6. **Audit Logging** — immutable change & execution log
7. **Prometheus Metrics** — `/metrics` endpoint for monitoring

### Nice-to-Have (Phase 2.5c)
1. Plugin SDK, Marketplace
2. Git integration, GitOps
3. Kubernetes Operator
4. Data lineage, Schema registry
5. Live debugger, Time travel replay
6. SSO/OAuth2

---

## Competitive Positioning

| vs. | BlitzOrch Advantage |
|---|---|
| **Airflow** | Instant APIs from workflows, visual canvas, sub-second latency, zero infrastructure |
| **Prefect** | Built-in API gateway, Go performance, visual-first design |
| **Temporal** | Much simpler model, no proto generation, instant setup |
| **n8n / Make** | Code-first flexibility, Python execution, self-hosted, no vendor lock |
| **FastAPI** | Workflow orchestration built-in, visual debugging, node reuse |
| **AWS Step Functions** | No cloud lock-in, local dev, open source, much lower cost |
