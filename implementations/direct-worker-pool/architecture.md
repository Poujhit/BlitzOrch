# Direct Worker Pool Execution - Architecture

## Overview

The Direct Worker Pool execution mode represents a high-performance implementation that maintains a pool of persistent Python worker processes. This architecture dramatically reduces task execution latency by eliminating process startup overhead while maintaining reasonable isolation between tasks.

## System Architecture

```mermaid
graph TB
    subgraph "Orchestrator Server"
        API[HTTP API Handler]
        STM[State Manager]
        EC[Execution Coordinator]
        DE[Direct Executor]
        WP[Worker Pool Manager]
    end

    subgraph "Worker Pool"
        W1[Python Worker 1]
        W2[Python Worker 2]
        W3[Python Worker N]
        WR1[Worker Runner Script 1]
        WR2[Worker Runner Script 2]
        WR3[Worker Runner Script N]
    end

    subgraph "Communication Channels"
        STDIN[Stdin Pipes]
        STDOUT[Stdout Pipes]
        STDERR[Stderr Pipes]
    end

    subgraph "File System"
        FS[Task I/O Directory]
    end

    API --> STM
    STM --> EC
    EC --> DE
    DE --> WP
    WP --> W1
    WP --> W2
    WP --> W3
    W1 --> WR1
    W2 --> WR2
    W3 --> WR3
    WP --> STDIN
    STDIN --> W1
    STDIN --> W2
    STDIN --> W3
    W1 --> STDOUT
    W2 --> STDOUT
    W3 --> STDOUT
    W1 --> STDERR
    W2 --> STDERR
    W3 --> STDERR
    W1 --> FS
    W2 --> FS
    W3 --> FS
```

## Component Details

### Direct Executor with Worker Pool (`PythonExecutor`)

- **Location**: `internal/core/execution_coordinator/direct_python_executor.go`
- **Responsibility**: Orchestrates between traditional subprocess and worker pool execution
- **Key Features**:
  - Automatic fallback to subprocess execution
  - Worker pool health monitoring
  - Resource management across execution modes
  - Performance metrics collection

### Worker Pool Manager (`PythonWorkerPool`)

- **Location**: `internal/core/execution_coordinator/python_worker_pool.go`
- **Responsibility**: Manages lifecycle of Python worker processes
- **Key Features**:
  - Worker process lifecycle management
  - Load balancing across available workers
  - Failed worker restart and recovery
  - Pool statistics and monitoring

### Python Worker (`PythonWorker`)

- **Location**: `internal/core/execution_coordinator/python_worker.go`
- **Responsibility**: Individual persistent Python process management
- **Key Features**:
  - Bidirectional communication via stdin/stdout
  - Process health monitoring
  - Task execution isolation within process
  - Docker-aware Python path configuration

### Worker Runner Script (`worker_runner.py`)

- **Location**: `internal/core/execution_coordinator/worker_runner.py`
- **Responsibility**: Python-side task execution environment
- **Key Features**:
  - JSON-based task communication protocol
  - Dynamic module loading and unloading
  - Execution sandboxing and error handling
  - Memory and resource cleanup between tasks

## Execution Flow

```mermaid
sequenceDiagram
    participant API as HTTP API
    participant STM as State Manager
    participant EC as Execution Coordinator
    participant DE as Direct Executor
    participant WP as Worker Pool
    participant W as Python Worker
    participant WR as Worker Runner
    participant FS as File System

    Note over WP,WR: Pool Initialization (Startup)
    WP->>W: Start Worker Process
    W->>WR: Launch worker_runner.py
    WR->>W: Send READY status
    W->>WP: Worker Available

    Note over API,FS: Task Execution Flow
    API->>STM: Submit Task
    STM->>EC: Execute Task
    EC->>DE: Execute Python Task
    DE->>WP: Find Available Worker
    WP->>W: Assign Task

    DE->>FS: Create Task I/O Directory
    DE->>FS: Write Input JSON
    W->>WR: Send Task JSON via Stdin
    WR->>FS: Read Input JSON
    WR->>WR: Execute User Code
    WR->>FS: Write Output JSON
    WR->>W: Send Result JSON via Stdout
    W->>WP: Task Complete
    WP->>DE: Return Result
    DE->>FS: Read Output JSON (if needed)
    DE->>EC: Return Result
    EC->>STM: Update Task Status
    STM->>API: Return Response

    Note over WR: Worker Remains Active for Next Task
```

## Worker Lifecycle Management

### Worker States

```mermaid
stateDiagram-v2
    [*] --> Starting
    Starting --> Idle: Process Started & Ready
    Starting --> Failed: Startup Failed
    Idle --> Busy: Task Assigned
    Busy --> Idle: Task Completed
    Busy --> Failed: Task Error/Timeout
    Failed --> Starting: Restart Attempt
    Idle --> Dead: Manual Shutdown
    Busy --> Dead: Forced Shutdown
    Failed --> Dead: Max Restarts Exceeded
    Dead --> [*]
```

### Pool Initialization

```go
// Worker pool startup sequence
func (p *PythonWorkerPool) Start() error {
    for i := 0; i < p.config.WorkerCount; i++ {
        worker := NewPythonWorker(
            fmt.Sprintf("worker-%d", i+1),
            p.config.PythonInterpreter,
            p.config.AllowedBaseIOPath,
            3, // max restart attempts
        )

        if err := worker.Start(); err != nil {
            // Cleanup and return error
            return fmt.Errorf("failed to start worker: %w", err)
        }

        p.workers = append(p.workers, worker)
    }
    return nil
}
```

### Worker Communication Protocol

#### Task Request Format (JSON via Stdin)

```json
{
  "type": "task",
  "task_id": "task-123",
  "instance_id": "instance-456",
  "user_code": "def process_data(x): return x * 2",
  "function_name": "process_data",
  "inputs": { "x": 42 },
  "io_path": "/path/to/task/io",
  "timeout_seconds": 300
}
```

#### Task Response Format (JSON via Stdout)

```json
{
  "type": "task_result",
  "task_id": "task-123",
  "instance_id": "instance-456",
  "status": "SUCCESS",
  "output": 84,
  "execution_time_ms": 150,
  "timestamp": 1704067200.123
}
```

#### Health Check Protocol

```json
// Periodic health check (stdin)
{
    "type": "health_check",
    "timestamp": 1704067200.123
}

// Health response (stdout)
{
    "type": "health_response",
    "status": "healthy",
    "worker_id": "worker-1",
    "tasks_executed": 42,
    "timestamp": 1704067200.124
}
```

## Process Isolation and Security

### Within-Process Isolation

- **Module Namespace**: Each task gets isolated module namespace
- **Global State**: Cleanup of global variables between tasks
- **File Handles**: Automatic file descriptor cleanup
- **Memory Management**: Garbage collection after each task

### Security Boundaries

- **Process-Level**: Workers run in separate processes
- **File System**: Sandboxed I/O paths per task
- **Resource Limits**: Memory and CPU limits per worker process
- **Network**: No special network isolation (OS-dependent)

### Memory Management

```python
# worker_runner.py - Memory cleanup between tasks
def cleanup_task_environment():
    # Clean up imported modules (selective)
    modules_to_remove = [m for m in sys.modules.keys()
                        if m.startswith('user_') or m in TEMP_MODULES]
    for module in modules_to_remove:
        del sys.modules[module]

    # Force garbage collection
    gc.collect()

    # Clear global variables (if safe)
    cleanup_globals()
```

## Load Balancing and Task Distribution

### Worker Selection Algorithm

```go
// Simple round-robin with health checking
func (p *PythonWorkerPool) findAvailableWorker() *PythonWorker {
    for _, worker := range p.workers {
        if worker.GetStatus() == WorkerStatusIdle {
            return worker
        }
    }

    // No idle workers, attempt restart failed ones
    for i, worker := range p.workers {
        if worker.GetStatus() == WorkerStatusFailed {
            if p.restartWorker(i) {
                return p.workers[i]
            }
        }
    }

    return nil // No workers available
}
```

### Backpressure and Queue Management

```go
// Task execution with worker availability checking
func (p *PythonWorkerPool) ExecuteTask(ctx context.Context, request *TaskRequest) (*TaskResult, error) {
    worker := p.findAvailableWorker()
    if worker == nil {
        return nil, fmt.Errorf("no workers available")
    }

    // Execute with timeout
    ctx, cancel := context.WithTimeout(ctx, time.Duration(request.TimeoutSeconds)*time.Second)
    defer cancel()

    return worker.ExecuteTask(ctx, request)
}
```

## Error Handling and Recovery

### Worker Failure Detection

- **Process Health**: Monitor worker process state
- **Communication Timeout**: Detect unresponsive workers
- **Task Timeout**: Handle long-running or stuck tasks
- **Resource Exhaustion**: Monitor memory and CPU usage

### Recovery Strategies

```go
// Worker restart logic
func (p *PythonWorkerPool) restartWorker(index int) bool {
    oldWorker := p.workers[index]

    // Stop the failed worker
    oldWorker.Stop()

    // Create replacement worker
    newWorker := NewPythonWorker(
        fmt.Sprintf("worker-%d-restart", index+1),
        p.config.PythonInterpreter,
        p.config.AllowedBaseIOPath,
        3, // restart attempts
    )

    if err := newWorker.Start(); err != nil {
        return false
    }

    p.workers[index] = newWorker
    return true
}
```

### Graceful Degradation

- **Fallback to Subprocess**: Automatic fallback when pool unavailable
- **Partial Pool Operation**: Continue with reduced worker count
- **Task Rescheduling**: Retry failed tasks on healthy workers

## Performance Optimizations

### Process Startup Optimization

```python
# worker_runner.py - Pre-import common modules
import sys
import json
import os
import gc
import traceback
import importlib
import time

# Pre-compile regex patterns
import re
COMMON_PATTERNS = {
    'email': re.compile(r'[^@]+@[^@]+\.[^@]+'),
    'ip': re.compile(r'\d+\.\d+\.\d+\.\d+')
}
```

### Communication Optimization

```go
// Buffered I/O for better performance
func (w *PythonWorker) sendMessage(msg interface{}) error {
    data, err := json.Marshal(msg)
    if err != nil {
        return err
    }

    // Use buffered writer for better performance
    _, err = w.stdinBuf.Write(append(data, '\n'))
    if err != nil {
        return err
    }

    return w.stdinBuf.Flush()
}
```

### Memory Pool Management

- **Worker Memory Limits**: Individual limits per worker
- **Pool Memory Budget**: Total memory budget for entire pool
- **Memory Pressure Handling**: Temporary worker reduction under pressure

## Monitoring and Debugging

### Pool Statistics

```go
type PoolStats struct {
    TotalWorkers   int   `json:"total_workers"`
    IdleWorkers    int   `json:"idle_workers"`
    BusyWorkers    int   `json:"busy_workers"`
    FailedWorkers  int   `json:"failed_workers"`
    TasksExecuted  int64 `json:"tasks_executed"`
    TasksSucceeded int64 `json:"tasks_succeeded"`
    TasksFailed    int64 `json:"tasks_failed"`
    RestartCount   int64 `json:"worker_restarts"`
}
```

### Health Check Endpoints

```bash
# Pool status
curl http://localhost:8000/api/worker-pool/debug

# Individual worker status
curl http://localhost:8000/api/worker-pool/workers

# Performance metrics
curl http://localhost:8000/api/worker-pool/metrics
```

### Debug Information

- **Worker Process IDs**: For system-level monitoring
- **Communication Logs**: Stdin/stdout message history
- **Resource Usage**: Per-worker memory and CPU
- **Task Execution History**: Success/failure patterns

## Configuration

### Environment Variables

```bash
# Pool configuration
WORKER_POOL_SIZE=3              # Number of workers
PYTHON_INTERPRETER=python3      # Python executable
ALLOWED_BASE_IO_PATH=./pep_io_tasks  # I/O sandbox path

# Worker configuration
WORKER_RESTART_LIMIT=3          # Max restart attempts
WORKER_HEALTH_TIMEOUT=10s       # Health check timeout
WORKER_TASK_TIMEOUT=300s        # Default task timeout

# Performance tuning
WORKER_MEMORY_LIMIT_MB=512      # Memory limit per worker
ENABLE_WORKER_POOL=true         # Enable/disable pool
```

### Runtime Configuration

```go
type WorkerPoolConfig struct {
    WorkerCount       int           `json:"worker_count"`
    PythonInterpreter string        `json:"python_interpreter"`
    AllowedBaseIOPath string        `json:"allowed_base_io_path"`
    RestartLimit      int           `json:"restart_limit"`
    HealthTimeout     time.Duration `json:"health_timeout"`
    TaskTimeout       time.Duration `json:"task_timeout"`
}
```

This architecture provides the foundation for high-performance Python task execution while maintaining operational simplicity and reasonable isolation guarantees.
