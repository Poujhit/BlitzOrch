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

## Go Routines Architecture

### Execution Coordinator Go Routines

```mermaid
graph TB
    subgraph "Execution Coordinator Manager"
        EC_MAIN["Main EC Thread\n(Coordinates & Manages)"]

        subgraph "Worker Pool Go Routines"
            EC_W1["EC Worker 1\n(Goroutine)"]
            EC_W2["EC Worker 2\n(Goroutine)"]
            EC_W3["EC Worker 3\n(Goroutine)"]
            EC_WN["EC Worker N\n(Goroutine)"]
        end

        EC_QUEUE["Task Queue Channel\n(chan TaskExecutionRequest)"]
        EC_QUIT["Quit Channel\n(chan struct{})"]
        EC_WG["Wait Group\n(sync.WaitGroup)"]
    end

    subgraph "Python Worker Pool"
        PWP_MAIN["Worker Pool Manager\n(Main Thread)"]

        subgraph "Python Worker Processes"
            PW1["Python Worker 1\n(Process + 3 Goroutines)"]
            PW2["Python Worker 2\n(Process + 3 Goroutines)"]
            PWN["Python Worker N\n(Process + 3 Goroutines)"]
        end
    end

    subgraph "Individual Python Worker Goroutines"
        subgraph "Python Worker 1 Detail"
            PW1_STDOUT["Stdout Handler\n(Goroutine)"]
            PW1_STDERR["Stderr Handler\n(Goroutine)"]
            PW1_MONITOR["Process Monitor\n(Goroutine)"]
            PW1_PROCESS["Python Process\n(worker_runner.py)"]
            PW1_RESULT["Result Channel\n(chan *TaskResult)"]
            PW1_HEALTH["Health Channel\n(chan bool)"]
        end
    end

    %% Connections
    EC_MAIN --> EC_QUEUE
    EC_MAIN --> EC_QUIT
    EC_MAIN --> EC_WG

    EC_W1 --> EC_QUEUE
    EC_W2 --> EC_QUEUE
    EC_W3 --> EC_QUEUE
    EC_WN --> EC_QUEUE

    EC_W1 --> PWP_MAIN
    EC_W2 --> PWP_MAIN
    EC_W3 --> PWP_MAIN
    EC_WN --> PWP_MAIN

    PWP_MAIN --> PW1
    PWP_MAIN --> PW2
    PWP_MAIN --> PWN

    PW1 --> PW1_STDOUT
    PW1 --> PW1_STDERR
    PW1 --> PW1_MONITOR
    PW1 --> PW1_PROCESS

    PW1_STDOUT --> PW1_RESULT
    PW1_STDOUT --> PW1_HEALTH
    PW1_STDERR --> PW1_PROCESS
    PW1_MONITOR --> PW1_PROCESS
```

### Go Routine Communication Patterns

```mermaid
sequenceDiagram
    participant STM as State Manager
    participant EC_Main as EC Main Thread
    participant EC_Worker as EC Worker Goroutine
    participant PWP as Worker Pool
    participant PW_Main as Python Worker Main
    participant PW_Stdout as Python Worker Stdout Goroutine
    participant PW_Monitor as Python Worker Monitor Goroutine
    participant Python_Process as Python Process

    Note over STM,Python_Process: Task Execution Flow with Goroutines

    STM->>EC_Main: ExecuteTask(request)
    EC_Main->>EC_Worker: Send via taskQueue channel

    EC_Worker->>PWP: ExecuteTask(request)
    PWP->>PW_Main: findAvailableWorker()
    PW_Main->>Python_Process: Send JSON via stdin

    Note over PW_Stdout,PW_Monitor: Concurrent Goroutines Monitor Process

    PW_Stdout->>PW_Stdout: handleStdout() - JSON parsing
    PW_Monitor->>PW_Monitor: monitorProcess() - Health check

    Python_Process->>PW_Stdout: JSON response via stdout
    PW_Stdout->>PW_Main: Send via resultChan
    PW_Main->>PWP: Return TaskResult
    PWP->>EC_Worker: Return result

    EC_Worker->>STM: UpdateTaskStatus()

    Note over EC_Worker: Worker continues listening on taskQueue
    Note over PW_Stdout,PW_Monitor: Goroutines continue monitoring
```

### Goroutine Lifecycle Management

```mermaid
stateDiagram-v2
    [*] --> EC_Init: NewManager()

    state EC_Init {
        [*] --> Create_Workers
        Create_Workers --> Start_Goroutines
        Start_Goroutines --> Workers_Running
    }

    EC_Init --> EC_Running

    state EC_Running {
        state "Worker Pool" as WP {
            [*] --> Worker_Idle
            Worker_Idle --> Worker_Busy: Task Available
            Worker_Busy --> Worker_Idle: Task Complete
            Worker_Busy --> Worker_Failed: Task Error
            Worker_Failed --> Worker_Restart: Auto Restart
            Worker_Restart --> Worker_Idle: Success
            Worker_Restart --> Worker_Dead: Max Retries
        }

        state "Python Worker Goroutines" as PWG {
            [*] --> Stdout_Listening
            [*] --> Stderr_Listening
            [*] --> Process_Monitoring

            Stdout_Listening --> Stdout_Processing: Message Received
            Stdout_Processing --> Stdout_Listening: Message Handled

            Process_Monitoring --> Process_Failed: Process Exit
            Process_Failed --> Goroutine_Cleanup
        }
    }

    EC_Running --> EC_Shutdown: Shutdown()

    state EC_Shutdown {
        [*] --> Close_TaskQueue
        Close_TaskQueue --> Signal_Quit
        Signal_Quit --> Wait_Workers
        Wait_Workers --> Cleanup_Resources
        Cleanup_Resources --> [*]
    }

    EC_Shutdown --> [*]
```

### Goroutine Synchronization Patterns

#### Execution Coordinator Workers

```go
// Worker Pool Initialization
ec.wg.Add(poolSize)
for i := range poolSize {
    go ec.worker(i + 1) // Start worker goroutines
}

// Worker Goroutine Pattern
func (ec *Manager) worker(id int) {
    defer ec.wg.Done()
    for {
        select {
        case taskReq := <-ec.taskQueue:
            // Process task
        case <-ec.quit:
            return // Graceful shutdown
        }
    }
}

// Shutdown Synchronization
close(ec.quit)    // Signal all workers to stop
ec.wg.Wait()      // Wait for all workers to finish
```

#### Python Worker Goroutines

```go
// Per-Worker Goroutine Startup
go w.handleStdout()   // JSON message parsing
go w.handleStderr()   // Error logging
go w.monitorProcess() // Process health monitoring

// Channel Communication
type PythonWorker struct {
    resultChan chan *TaskResult  // Task results
    healthChan chan bool         // Health check responses
    mu         sync.RWMutex      // State protection
}

// Goroutine Communication Pattern
func (w *PythonWorker) handleStdout() {
    for w.stdout.Scan() {
        var msg WorkerMessage
        json.Unmarshal([]byte(line), &msg)

        switch msg.Type {
        case "SUCCESS", "ERROR":
            w.resultChan <- result
        case "PONG":
            w.healthChan <- true
        }
    }
}
```

### Performance Characteristics by Goroutine

| Component             | Goroutines   | CPU Usage      | Memory Usage | Scalability          |
| --------------------- | ------------ | -------------- | ------------ | -------------------- |
| EC Manager            | 1            | Low            | ~10MB        | Single instance      |
| EC Workers            | 5-10         | Medium         | ~5MB each    | Configurable pool    |
| Python Worker Pool    | 1            | Low            | ~5MB         | Manages workers      |
| Python Worker Process | 3 per worker | Low-Medium     | ~50MB each   | 5-10 workers typical |
| **Total per Worker**  | **3**        | **Low-Medium** | **~55MB**    | **Linear scaling**   |

### Goroutine Error Handling

```mermaid
graph TB
    subgraph "Error Recovery Patterns"
        EC_PANIC["EC Worker Panic"]
        PW_PANIC["Python Worker Goroutine Panic"]
        PROCESS_CRASH["Python Process Crash"]

        EC_PANIC --> EC_RECOVER["defer recover()"]
        PW_PANIC --> PW_RECOVER["defer recover()"]
        PROCESS_CRASH --> PW_RESTART["Auto Restart Process"]

        EC_RECOVER --> EC_LOG["Log Error & Continue"]
        PW_RECOVER --> PW_LOG["Log Error & Continue"]
        PW_RESTART --> PW_NEW_GOROUTINES["Start New Goroutines"]

        EC_LOG --> EC_CONTINUE["Worker Continues"]
        PW_LOG --> PW_CONTINUE["Goroutine Continues"]
        PW_NEW_GOROUTINES --> PW_MONITOR["Resume Monitoring"]
    end
```

### Resource Management

#### Channel Buffer Sizes

- `taskQueue`: `poolSize * 2` (prevents blocking)
- `resultChan`: `1` (single result buffer)
- `healthChan`: `1` (latest health status)

#### Goroutine Cleanup

- Graceful shutdown via `quit` channel
- WaitGroup ensures all workers complete
- Python process cleanup via SIGTERM/SIGKILL
- Automatic goroutine cleanup on process exit

This goroutine architecture provides high concurrency, fault tolerance, and efficient resource utilization for the BlitzOrch workflow orchestration system.
