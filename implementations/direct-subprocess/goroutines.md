# Direct Subprocess Execution - Goroutines

## Overview

The Direct Subprocess implementation uses a minimal goroutine architecture focused on concurrent task execution through the Execution Coordinator's worker pool pattern. Each worker goroutine can handle subprocess execution independently.

## Goroutine Architecture

```mermaid
graph TB
    subgraph "Main Process"
        MAIN[Main Goroutine]
        API[HTTP Server Goroutines]
    end

    subgraph "Execution Coordinator"
        W1[Worker Goroutine 1]
        W2[Worker Goroutine 2]
        W3[Worker Goroutine N]
        TQ[Task Queue Channel]
    end

    subgraph "Direct Execution"
        SE1[Subprocess Execution 1]
        SE2[Subprocess Execution 2]
        SE3[Subprocess Execution N]
    end

    MAIN --> W1
    MAIN --> W2
    MAIN --> W3
    API --> TQ
    TQ --> W1
    TQ --> W2
    TQ --> W3
    W1 --> SE1
    W2 --> SE2
    W3 --> SE3
```

## Goroutine Details

### 1. Main Goroutine

- **Purpose**: Application initialization and coordination
- **Lifecycle**: Entire application runtime
- **Responsibilities**:
  - Initialize Execution Coordinator
  - Start worker goroutines
  - Handle graceful shutdown

```go
func main() {
    // Initialize components
    ec, err := execution_coordinator.NewManager(poolSize, stm, ah, "direct", ...)

    // Start HTTP server (spawns server goroutines)
    go server.Start()

    // Wait for shutdown signal
    <-shutdownSignal
    ec.Shutdown() // Stops worker goroutines
}
```

### 2. HTTP Server Goroutines

- **Purpose**: Handle incoming HTTP requests
- **Count**: Configurable (default: Go HTTP server pool)
- **Lifecycle**: Per HTTP request
- **Responsibilities**:
  - Process API requests
  - Submit tasks to Execution Coordinator
  - Return responses

### 3. Worker Goroutines

- **Purpose**: Execute tasks from the task queue
- **Count**: Configurable via `WORKER_POOL_SIZE` (default: 4)
- **Lifecycle**: Application lifetime
- **Responsibilities**:
  - Poll task queue for new tasks
  - Execute subprocess tasks
  - Update task status
  - Handle task timeouts

```go
func (ec *Manager) worker(id int) {
    defer ec.wg.Done()

    for {
        select {
        case req := <-ec.taskQueue:
            // Execute task in subprocess
            result, err, status := ec.handlePythonTask(ctx, &req)
            // Update state
            ec.stateManager.UpdateTaskStatus(req.InstanceID, status, result, err)

        case <-ec.quit:
            return
        }
    }
}
```

## Concurrency Patterns

### Task Queue Pattern

- **Channel**: Buffered channel with capacity `poolSize * 2`
- **Pattern**: Producer-Consumer
- **Producers**: HTTP API handlers
- **Consumers**: Worker goroutines

```go
taskQueue := make(chan types.TaskExecutionRequest, poolSize*2)
```

### Subprocess Execution

Each worker goroutine executes subprocesses **synchronously** within its own context:

```go
func (pe *PythonExecutor) executeDirectly(ctx context.Context, req *types.TaskExecutionRequest) {
    // Create subprocess
    cmd := exec.CommandContext(ctx, pythonInterpreter, runnerScript, args...)

    // Execute synchronously
    err := cmd.Run()

    // Handle result
    return parseResult(err)
}
```

### Timeout Handling

- **Context Cancellation**: Each task gets a context with timeout
- **Process Groups**: Subprocesses killed on timeout
- **Signal Handling**: SIGTERM followed by SIGKILL

```go
ctx, cancel := context.WithTimeout(parentCtx, timeout)
defer cancel()

cmd := exec.CommandContext(ctx, python, script)
// Context cancellation automatically kills subprocess
```

## Resource Management

### Goroutine Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Starting
    Starting --> Running: Worker Started
    Running --> Executing: Task Received
    Executing --> Running: Task Complete
    Running --> Shutdown: Quit Signal
    Executing --> Shutdown: Quit Signal
    Shutdown --> [*]
```

### Memory Usage

- **Base Memory**: ~2-4MB per worker goroutine
- **Peak Memory**: Limited by subprocess resource limits
- **Cleanup**: Automatic when worker goroutines exit

### Channel Backpressure

```go
select {
case ec.taskQueue <- request:
    // Task queued successfully
case <-time.After(30 * time.Second):
    // Queue full - apply backpressure
    return http.StatusTooManyRequests
}
```

## Synchronization Mechanisms

### WaitGroup for Shutdown

```go
type Manager struct {
    wg   sync.WaitGroup
    quit chan struct{}
}

// Start workers
ec.wg.Add(poolSize)
for i := 0; i < poolSize; i++ {
    go ec.worker(i)
}

// Shutdown
close(ec.quit)
ec.wg.Wait() // Wait for all workers to finish
```

### Mutex for Shared State

```go
// State Manager uses mutex for thread-safe task status updates
func (sm *Manager) UpdateTaskStatus(instanceID string, status TaskInstanceStatus) {
    sm.mu.Lock()
    defer sm.mu.Unlock()

    // Update task status
    sm.taskInstances[instanceID] = status
}
```

## Performance Characteristics

### Goroutine Scalability

- **Worker Count**: Limited by `WORKER_POOL_SIZE`
- **HTTP Goroutines**: Scales with incoming requests
- **Memory Overhead**: ~8KB per goroutine stack

### Subprocess Concurrency

- **Max Concurrent**: Limited by worker pool size
- **Process Startup**: ~500ms-2s per task
- **Resource Usage**: Isolated per subprocess

### Channel Performance

- **Queue Depth**: `poolSize * 2` for buffering
- **Throughput**: Limited by subprocess startup time
- **Latency**: Minimal queuing delay under normal load

## Error Handling Patterns

### Panic Recovery

```go
func (ec *Manager) worker(id int) {
    defer func() {
        if r := recover(); r != nil {
            logging.LogError("Worker %d panic: %v", id, r)
            // Worker goroutine dies, but others continue
        }
        ec.wg.Done()
    }()

    // Worker loop
}
```

### Context Cancellation

- **Timeout Handling**: Context cancellation propagates to subprocess
- **Graceful Shutdown**: Workers finish current tasks before exiting
- **Resource Cleanup**: Deferred functions ensure cleanup

## Monitoring and Debugging

### Goroutine Diagnostics

```bash
# Runtime goroutine count
curl http://localhost:8000/debug/pprof/goroutine

# Worker pool status
curl http://localhost:8000/api/pep/status
```

### Worker Pool Metrics

- Active workers: Number of goroutines processing tasks
- Queue depth: Tasks waiting for execution
- Task completion rate: Tasks per second per worker

### Common Issues

- **Goroutine Leaks**: Workers not properly shut down
- **Channel Deadlocks**: Queue full with no consumers
- **Resource Exhaustion**: Too many concurrent subprocesses
