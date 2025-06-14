# BlitzOrch System Architecture - Prewarmed Process Pool Direct Mode

## System Overview

BlitzOrch is a high-performance workflow orchestration system built in Go that supports two execution modes:

- **gRPC Mode**: Uses a separate Python Execution Plane (PEP) server with gRPC communication
- **Direct Mode**: Uses prewarmed process pools for Python execution directly within the orchestrator (40-500x performance improvement)

This document focuses on the **Direct Mode with Prewarmed Process Pool** architecture.

## High-Level Architecture Diagram

```mermaid
graph TB
    subgraph "Client Layer"
        FE[Frontend<br/>React/TypeScript<br/>:3000]
        CLI[CLI Client<br/>orchestrator-cli]
        API_CLIENT[External API Clients]
    end

    subgraph "BlitzOrch Orchestrator Server (:8000)"
        subgraph "HTTP API Layer"
            HTTP_SERVER[HTTP Server<br/>Gin Framework]
            MIDDLEWARE[Middleware<br/>Auth, CORS, Logging]
            HANDLERS[API Handlers<br/>Workflow, Task, Status]
        end

        subgraph "Core Business Logic"
            WM[Workflow Manager<br/>Definition & Validation]
            STM[State Manager<br/>Instance & Task State]
            DM[Dependency Manager<br/>Python Dependencies]
            AH[Agent Hook<br/>External Integrations]
        end

        subgraph "Execution Coordinator (Direct Mode)"
            EC[Execution Coordinator<br/>Task Distribution]

            subgraph "Prewarmed Process Pool"
                PE[Python Executor<br/>Pool Manager]
                PWP[Python Worker Pool<br/>5-10 Workers]

                subgraph "Worker Processes"
                    PW1[Python Worker 1<br/>worker_runner.py]
                    PW2[Python Worker 2<br/>worker_runner.py]
                    PW3[Python Worker 3<br/>worker_runner.py]
                    PWN[Python Worker N<br/>worker_runner.py]
                end
            end

            FALLBACK[Direct Execution<br/>Fallback Mechanism]
        end
    end

    subgraph "Data Layer"
        DB[(Database<br/>PostgreSQL<br/>Workflows, Tasks, State)]
    end

    subgraph "File System"
        TASK_IO[Task I/O Directory<br/>./pep_io_tasks/<br/>user/workflow/task/]
        LOGS[Log Files<br/>./logs/]
    end

    subgraph "Python Execution Environment"
        PYTHON_ENV[Python Environment<br/>Dependencies, Modules]
        USER_CODE[User Python Code<br/>Task Functions]
    end

    %% Client connections
    FE --> HTTP_SERVER
    CLI --> HTTP_SERVER
    API_CLIENT --> HTTP_SERVER

    %% Internal flow
    HTTP_SERVER --> MIDDLEWARE
    MIDDLEWARE --> HANDLERS
    HANDLERS --> WM
    HANDLERS --> STM
    HANDLERS --> DM

    WM --> DB
    STM --> WM
    STM --> EC

    EC --> PE
    PE --> PWP
    PWP --> PW1
    PWP --> PW2
    PWP --> PW3
    PWP --> PWN

    PE --> FALLBACK

    %% Data connections
    PW1 --> TASK_IO
    PW2 --> TASK_IO
    PW3 --> TASK_IO
    PWN --> TASK_IO

    PW1 --> PYTHON_ENV
    PW2 --> PYTHON_ENV
    PW3 --> PYTHON_ENV
    PWN --> PYTHON_ENV

    USER_CODE --> PW1
    USER_CODE --> PW2
    USER_CODE --> PW3
    USER_CODE --> PWN

    %% Logging
    EC --> LOGS
    STM --> LOGS
    WM --> LOGS
```

## Component Details

### 1. Frontend Layer (React/TypeScript)

- **Port**: 3000
- **Features**: Workflow designer, execution monitoring, task management
- **Technology**: React, TypeScript, Tailwind CSS, Vite

### 2. HTTP API Server (:8000)

- **Framework**: Gin (Go)
- **Features**: RESTful API, WebSocket support, middleware stack
- **Endpoints**:
  - `/api/workflows/*` - Workflow management
  - `/api/execute/*` - Execution control
  - `/api/status/*` - Status monitoring

### 3. Core Components

#### Workflow Manager

- **Purpose**: Manages workflow definitions, validation, and storage
- **Database**: PostgreSQL integration
- **Features**: DAG validation, task dependency resolution

#### State Manager

- **Purpose**: Maintains in-memory state of workflow instances
- **Features**:
  - Instance lifecycle management
  - Task state tracking
  - Event logging
  - Concurrent access control

#### Execution Coordinator (Direct Mode)

- **Purpose**: Orchestrates task execution using prewarmed process pools
- **Configuration**:
  - Worker pool size: 5-10 workers (configurable)
  - Timeout: 5 minutes (configurable)
  - Memory limit: 512MB per worker
  - CPU limit: 5 minutes per task

#### Dependency Manager

- **Purpose**: Manages Python dependencies and environment setup
- **Features**:
  - pip package installation
  - Environment isolation
  - Dependency caching

## Prewarmed Process Pool Architecture

### Performance Benefits

| Execution Method | Cold Start Time | Warm Execution | Improvement |
| ---------------- | --------------- | -------------- | ----------- |
| Direct Process   | 200-500ms       | 200-500ms      | Baseline    |
| Worker Pool      | 200-500ms       | 1-5ms          | **40-500x** |

### Worker Pool Components

#### Python Worker Pool

```go
type PythonWorkerPool struct {
    config  *WorkerPoolConfig
    workers []*PythonWorker
    mu      sync.RWMutex
    running bool

    // Statistics
    tasksExecuted  int64
    tasksSucceeded int64
    tasksFailed    int64
}
```

**Configuration Options**:

- `WorkerCount`: Number of worker processes (default: 5)
- `PythonInterpreter`: Python command (default: "python3")
- `TaskQueueSize`: Task queue buffer (default: 100)
- `HealthCheckInterval`: Health check frequency (default: 30s)
- `WorkerTimeout`: Task execution timeout (default: 5m)
- `MaxRestartAttempts`: Worker restart limit (default: 3)

#### Python Worker Process

```python
# worker_runner.py - Long-running Python process
class WorkerRunner:
    def __init__(self):
        self.preload_modules()  # Pre-import common modules

    def preload_modules(self):
        import os, json, time
        import importlib.util
        from contextlib import redirect_stdout, redirect_stderr

    def execute_task(self, task_request):
        # Execute user code in isolated context
        # Return results via JSON
```

### Task Execution Flow

```mermaid
sequenceDiagram
    participant Client
    participant HTTP_API
    participant State_Manager
    participant Exec_Coordinator
    participant Worker_Pool
    participant Python_Worker
    participant File_System

    Client->>HTTP_API: POST /api/execute/workflow
    HTTP_API->>State_Manager: CreateWorkflowInstance()
    State_Manager->>State_Manager: Schedule initial tasks
    State_Manager->>Exec_Coordinator: ExecuteTask(request)

    Exec_Coordinator->>Worker_Pool: ExecuteTask(request)
    Worker_Pool->>Worker_Pool: findAvailableWorker()
    Worker_Pool->>Python_Worker: Send task via stdin

    Python_Worker->>File_System: Create task I/O directory
    Python_Worker->>Python_Worker: Execute user Python code
    Python_Worker->>File_System: Write outputs
    Python_Worker->>Worker_Pool: Return results via stdout

    Worker_Pool->>Exec_Coordinator: Task results
    Exec_Coordinator->>State_Manager: UpdateTaskStatus()
    State_Manager->>State_Manager: Schedule next tasks

    State_Manager->>HTTP_API: Instance status update
    HTTP_API->>Client: Response
```

### Worker Lifecycle Management

```mermaid
stateDiagram-v2
    [*] --> Created
    Created --> Starting: Start()
    Starting --> Idle: Success
    Starting --> Failed: Error

    Idle --> Busy: ExecuteTask()
    Busy --> Idle: Task Complete
    Busy --> Failed: Task Error/Timeout

    Failed --> Restarting: RestartAttempt < MaxAttempts
    Restarting --> Idle: Success
    Restarting --> Dead: Max Attempts Reached

    Idle --> Stopping: Stop()
    Busy --> Stopping: Stop()
    Failed --> Stopping: Stop()
    Stopping --> Stopped

    Dead --> [*]
    Stopped --> [*]
```

## File System Organization

```
BlitzOrch/
├── pep_io_tasks/                    # Task I/O sandboxing
│   └── {userID}/
│       └── {workflowID}/
│           └── {taskID}/
│               ├── inputs.json      # Task inputs
│               ├── outputs.json     # Task outputs
│               └── artifacts/       # File artifacts
├── logs/                           # System logs
│   ├── orchestrator.log
│   └── worker-{id}.log
└── python_execution_plane/         # Python environment
    ├── worker_runner.py            # Worker process script
    └── requirements.txt            # Dependencies
```

## Configuration (Direct Mode)

### Environment Variables

```bash
# Execution Mode
ORCHESTRATOR_PYTHON_EXECUTION_MODE=direct
ORCHESTRATOR_ALLOWED_BASE_IO_PATH=./pep_io_tasks
ORCHESTRATOR_PYTHON_INTERPRETER=python3
ORCHESTRATOR_WORKER_POOL_SIZE=10

# Database
ORCHESTRATOR_DATABASE_TYPE=postgres
ORCHESTRATOR_DATABASE_HOST=localhost
ORCHESTRATOR_DATABASE_PORT=5432

# HTTP Server
ORCHESTRATOR_HTTP_SERVER_PORT=8000
ORCHESTRATOR_FRONTEND_URL=http://localhost:3000
```

### Docker Compose (Direct Mode)

```yaml
version: '3.8'
services:
  blitzorch-direct:
    build:
      context: .
      dockerfile: Dockerfile.go-direct
    environment:
      ORCHESTRATOR_PYTHON_EXECUTION_MODE: direct
      ORCHESTRATOR_WORKER_POOL_SIZE: 10
      DIRECT_MODE: true
    ports:
      - '8000:8000'
    volumes:
      - blitzorch_tasks:/app/pep_io_tasks
```

## Performance Characteristics

### Resource Usage

- **Memory per Worker**: ~50-100MB baseline + task memory
- **CPU**: Shared across workers, isolated per task
- **Disk I/O**: Task-specific sandbox directories
- **Network**: HTTP API only (no gRPC overhead)

### Scalability

- **Horizontal**: Multiple orchestrator instances with shared database
- **Vertical**: Configurable worker pool size based on CPU cores
- **Recommended**: 2-3x CPU cores for I/O-bound tasks, 1x CPU cores for CPU-bound

### Monitoring Metrics

```go
type PoolStats struct {
    TotalWorkers   int   `json:"total_workers"`
    IdleWorkers    int   `json:"idle_workers"`
    BusyWorkers    int   `json:"busy_workers"`
    TasksExecuted  int64 `json:"tasks_executed"`
    TasksSucceeded int64 `json:"tasks_succeeded"`
    TasksFailed    int64 `json:"tasks_failed"`
}
```

## Error Handling & Resilience

### Automatic Fallback

- Worker pool failure → Direct subprocess execution
- Worker process crash → Automatic restart (up to 3 attempts)
- Task timeout → Graceful termination and cleanup

### Health Monitoring

- Worker health checks every 30 seconds
- Process memory and CPU monitoring
- Automatic worker replacement on failure

### Graceful Shutdown

1. Stop accepting new tasks
2. Wait for current tasks to complete (with timeout)
3. Terminate all worker processes
4. Clean up resources

## Security Considerations

### Sandboxing

- Task I/O restricted to `./pep_io_tasks/{userID}/{workflowID}/{taskID}/`
- Process isolation between workers
- Resource limits (memory, CPU time)

### Code Execution

- User Python code executed in controlled environment
- No network access from tasks (configurable)
- File system access limited to task sandbox

## Deployment Architecture

### Single Node (Development)

```
┌─────────────────────────────────────┐
│ BlitzOrch Orchestrator              │
│ ├── HTTP Server (:8000)             │
│ ├── Worker Pool (5 workers)         │
│ ├── SQLite Database                 │
│ └── Local File System               │
└─────────────────────────────────────┘
```

### Multi-Node (Production)

```
┌──────────────────┐  ┌──────────────────┐  ┌──────────────────┐
│ Load Balancer    │  │ Orchestrator 1   │  │ Orchestrator 2   │
│                  │  │ ├── HTTP (:8000) │  │ ├── HTTP (:8000) │
│                  │  │ ├── Worker Pool  │  │ ├── Worker Pool  │
│                  │  │ └── Shared DB    │  │ └── Shared DB    │
└──────────────────┘  └──────────────────┘  └──────────────────┘
                               │                       │
                      ┌────────────────────────────────┘
                      │
                ┌──────────────────┐
                │ PostgreSQL       │
                │ (Shared State)   │
                └──────────────────┘
```

This architecture provides high-performance Python task execution with minimal overhead while maintaining reliability and scalability for workflow orchestration workloads.
