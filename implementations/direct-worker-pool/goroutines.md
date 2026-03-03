# Direct Worker Pool Execution - Goroutines

## Overview

The Direct Worker Pool implementation features a sophisticated goroutine architecture that manages persistent Python worker processes. This design enables high-performance task execution through prewarmed processes while maintaining robust concurrency control and error handling.

## Goroutine Architecture

```mermaid
graph TB
    subgraph "Main Process"
        MAIN[Main Goroutine]
        HTTP[HTTP Server Goroutines]
    end

    subgraph "Execution Coordinator"
        W1[EC Worker Goroutine 1]
        W2[EC Worker Goroutine 2]
        W3[EC Worker Goroutine N]
        TQ[Task Queue Channel]
    end

    subgraph "Worker Pool Manager"
        WPM[Pool Manager Goroutine]
        HEALTH[Health Monitor Goroutine]
    end

    subgraph "Python Workers"
        PW1[Python Worker 1]
        PW2[Python Worker 2]
        PW3[Python Worker N]
    end

    subgraph "Worker Communication"
        STDOUT1[Stdout Monitor 1]
        STDERR1[Stderr Monitor 1]
        PROC1[Process Monitor 1]
        STDOUT2[Stdout Monitor 2]
        STDERR2[Stderr Monitor 2]
        PROC2[Process Monitor 2]
    end

    MAIN --> W1
    MAIN --> W2
    MAIN --> W3
    MAIN --> WPM
    HTTP --> TQ
    TQ --> W1
    TQ --> W2
    TQ --> W3
    WPM --> PW1
    WPM --> PW2
    WPM --> PW3
    WPM --> HEALTH
    PW1 --> STDOUT1
    PW1 --> STDERR1
    PW1 --> PROC1
    PW2 --> STDOUT2
    PW2 --> STDERR2
    PW2 --> PROC2
```

## Detailed Goroutine Breakdown

### 1. Execution Coordinator Workers

- **Count**: Configurable (default: 4)
- **Purpose**: Handle incoming tasks and distribute to worker pool
- **Lifecycle**: Application lifetime
- **Key Responsibilities**:
  - Receive tasks from HTTP handlers
  - Attempt worker pool execution
  - Fallback to subprocess execution
  - Update task status

```go
func (ec *Manager) worker(id int) {
    defer ec.wg.Done()

    for {
        select {
        case req := <-ec.taskQueue:
            // Try worker pool first
            if ec.directExecutor.IsWorkerPoolEnabled() {
                result, err, status := ec.directExecutor.executeWithWorkerPool(ctx, &req)
                if err == nil {
                    ec.stateManager.UpdateTaskStatus(req.InstanceID, status, result, nil)
                    continue
                }
                // Log fallback and continue to subprocess
            }

            // Fallback to subprocess
            result, err, status := ec.directExecutor.executeDirectly(ctx, &req)
            ec.stateManager.UpdateTaskStatus(req.InstanceID, status, result, err)

        case <-ec.quit:
            return
        }
    }
}
```

### 2. Worker Pool Manager

- **Count**: 1 (singleton)
- **Purpose**: Manage Python worker lifecycle
- **Lifecycle**: Worker pool lifetime
- **Key Responsibilities**:
  - Initialize worker processes
  - Handle worker failures and restarts
  - Load balance task distribution
  - Collect pool statistics

```go
func (p *PythonWorkerPool) managerLoop() {
    ticker := time.NewTicker(30 * time.Second)
    defer ticker.Stop()

    for {
        select {
        case <-ticker.C:
            // Periodic health checks and cleanup
            p.performHealthCheck()
            p.restartFailedWorkers()

        case <-p.shutdownChan:
            // Shutdown all workers
            p.shutdownAllWorkers()
            return
        }
    }
}
```

### 3. Python Worker Goroutines

- **Count**: 3 goroutines per worker process
- **Purpose**: Manage individual Python worker communication
- **Lifecycle**: Per worker process
- **Components**:
  - **Stdout Monitor**: Reads task results and health responses
  - **Stderr Monitor**: Captures error messages and debugging info
  - **Process Monitor**: Watches process state and handles failures

#### Stdout Monitor Goroutine

```go
func (w *PythonWorker) handleStdout() {
    defer w.cleanupStdout()

    for w.stdout.Scan() {
        line := w.stdout.Text()

        var msg WorkerMessage
        if err := json.Unmarshal([]byte(line), &msg); err != nil {
            continue // Skip malformed messages
        }

        switch msg.Type {
        case "task_result":
            w.handleTaskResult(&msg)
        case "health_response":
            w.handleHealthResponse(&msg)
        case "status_update":
            w.handleStatusUpdate(&msg)
        }
    }

    // Stdout closed - worker likely dead
    w.markWorkerFailed("stdout_closed")
}
```

#### Stderr Monitor Goroutine

```go
func (w *PythonWorker) handleStderr() {
    defer w.cleanupStderr()

    for w.stderr.Scan() {
        line := w.stderr.Text()

        // Log stderr for debugging
        logging.LogWorkerError("Worker %s stderr: %s", w.id, line)

        // Parse for critical errors
        if w.isCriticalError(line) {
            w.markWorkerFailed("critical_error")
            return
        }
    }
}
```

#### Process Monitor Goroutine

```go
func (w *PythonWorker) monitorProcess() {
    defer w.cleanupProcess()

    // Wait for process to exit
    err := w.process.Wait()

    w.mu.Lock()
    defer w.mu.Unlock()

    if w.status != WorkerStatusDead {
        // Unexpected process exit
        w.status = WorkerStatusFailed
        w.lastError = fmt.Sprintf("Process exited unexpectedly: %v", err)

        // Notify pool manager
        select {
        case w.statusChan <- WorkerStatusFailed:
        default:
        }
    }
}
```

### 4. Health Monitor Goroutine

- **Count**: 1 per worker pool
- **Purpose**: Periodic health checking of all workers
- **Lifecycle**: Worker pool lifetime

```go
func (p *PythonWorkerPool) healthMonitor() {
    ticker := time.NewTicker(10 * time.Second)
    defer ticker.Stop()

    for {
        select {
        case <-ticker.C:
            p.performHealthChecks()

        case <-p.healthShutdown:
            return
        }
    }
}

func (p *PythonWorkerPool) performHealthChecks() {
    for _, worker := range p.workers {
        go func(w *PythonWorker) {
            if !w.IsHealthy() {
                logging.LogWarning("Worker %s failed health check", w.GetID())
                // Mark for restart
                w.markForRestart()
            }
        }(worker)
    }
}
```

## Concurrency Patterns

### Task Distribution Pattern

- **Pattern**: Producer-Consumer with Load Balancing
- **Coordination**: Channel-based task queue + worker selection
- **Backpressure**: Worker availability checking

```go
// Task distribution flow
func (p *PythonWorkerPool) ExecuteTask(ctx context.Context, request *TaskRequest) (*TaskResult, error) {
    // Find available worker (non-blocking)
    worker := p.findAvailableWorker()
    if worker == nil {
        return nil, fmt.Errorf("no workers available")
    }

    // Execute on selected worker
    return worker.ExecuteTask(ctx, request)
}
```

### Worker Communication Pattern

- **Pattern**: Bidirectional pipe communication
- **Synchronization**: Context-based timeouts + channels
- **Error Handling**: Multi-goroutine coordination

```go
func (w *PythonWorker) ExecuteTask(ctx context.Context, task *TaskRequest) (*TaskResult, error) {
    w.mu.Lock()
    if w.status != WorkerStatusIdle {
        w.mu.Unlock()
        return nil, fmt.Errorf("worker not available")
    }
    w.status = WorkerStatusBusy
    w.currentTask = task
    w.mu.Unlock()

    // Send task to Python process
    if err := w.sendMessage(task); err != nil {
        return nil, err
    }

    // Wait for result with timeout
    select {
    case result := <-w.resultChan:
        return result, nil
    case <-ctx.Done():
        w.cancelCurrentTask()
        return nil, ctx.Err()
    }
}
```

### Process Lifecycle Management

- **Pattern**: State machine with event-driven transitions
- **Coordination**: Status channels + mutex protection
- **Recovery**: Automatic restart with exponential backoff

```go
type WorkerStateMachine struct {
    currentState WorkerStatus
    transitions  map[WorkerStatus][]WorkerStatus
    eventChan    chan WorkerEvent
    mu           sync.RWMutex
}

func (wsm *WorkerStateMachine) processEvents() {
    for event := range wsm.eventChan {
        wsm.mu.Lock()
        if wsm.canTransition(wsm.currentState, event.NewState) {
            wsm.currentState = event.NewState
            wsm.handleStateChange(event)
        }
        wsm.mu.Unlock()
    }
}
```

## Resource Management

### Goroutine Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Starting
    Starting --> Running: Initialization Complete
    Running --> Stopping: Shutdown Signal
    Running --> Failed: Error Occurred
    Failed --> Restarting: Recovery Attempt
    Restarting --> Running: Restart Successful
    Restarting --> Dead: Max Attempts Exceeded
    Stopping --> Dead: Cleanup Complete
    Dead --> [*]
```

### Memory Management

- **Goroutine Stacks**: ~8KB per goroutine
- **Channel Buffers**: Configurable buffer sizes
- **Worker Memory**: Monitored per-process limits

```go
// Memory pressure handling
func (p *PythonWorkerPool) handleMemoryPressure() {
    var m runtime.MemStats
    runtime.ReadMemStats(&m)

    if m.Alloc > p.memoryThreshold {
        // Temporarily reduce worker count
        p.scaleDown()

        // Force garbage collection
        runtime.GC()

        // Schedule scale-up check
        time.AfterFunc(30*time.Second, p.checkScaleUp)
    }
}
```

### Channel Management

```go
// Channel sizes and patterns
type ChannelConfig struct {
    TaskQueue    int // EC task queue: poolSize * 2
    ResultChan   int // Worker results: 1 (synchronous)
    StatusChan   int // Worker status: 10 (buffered)
    HealthChan   int // Health checks: 1 (latest only)
}
```

## Synchronization Mechanisms

### WaitGroup for Coordinated Shutdown

```go
func (p *PythonWorkerPool) Shutdown() error {
    // Signal all goroutines to stop
    close(p.shutdownChan)
    close(p.healthShutdown)

    // Wait for all workers to finish
    p.wg.Wait()

    // Wait for monitors to finish
    p.monitorWg.Wait()

    return nil
}
```

### Mutex for State Protection

```go
type PythonWorker struct {
    // Protected by mu
    status      WorkerStatus
    currentTask *TaskRequest
    lastError   string
    mu          sync.RWMutex

    // Channels for communication
    resultChan chan *TaskResult
    statusChan chan WorkerStatus
}
```

### Context for Timeout Management

```go
func (w *PythonWorker) ExecuteTaskWithTimeout(task *TaskRequest) (*TaskResult, error) {
    ctx, cancel := context.WithTimeout(
        context.Background(),
        time.Duration(task.TimeoutSeconds)*time.Second,
    )
    defer cancel()

    return w.ExecuteTask(ctx, task)
}
```

## Error Handling Patterns

### Panic Recovery in Goroutines

```go
func (w *PythonWorker) safeGoroutine(name string, fn func()) {
    go func() {
        defer func() {
            if r := recover(); r != nil {
                logging.LogError("Worker %s goroutine %s panic: %v", w.id, name, r)
                w.markWorkerFailed(fmt.Sprintf("panic_%s", name))
            }
        }()

        fn()
    }()
}
```

### Cascading Failure Prevention

```go
func (p *PythonWorkerPool) handleWorkerFailure(workerID string, err error) {
    // Isolate failure to single worker
    p.mu.Lock()
    worker := p.findWorkerByID(workerID)
    if worker != nil {
        worker.markFailed(err)
    }
    p.mu.Unlock()

    // Don't restart immediately - use exponential backoff
    p.scheduleWorkerRestart(workerID, p.calculateBackoff(workerID))
}
```

## Performance Characteristics

### Goroutine Overhead

```
Component                | Goroutines | Memory/Goroutine | Total Memory
------------------------|------------|------------------|-------------
EC Workers              | 4          | 8KB             | 32KB
Worker Pool Manager     | 1          | 8KB             | 8KB
Health Monitor          | 1          | 8KB             | 8KB
Python Workers (3x3)    | 9          | 8KB             | 72KB
HTTP Server             | Variable   | 8KB             | Variable
------------------------|------------|------------------|-------------
Base Overhead           | ~15        | ~8KB            | ~120KB
```

### Communication Performance

- **Task Submission**: ~1-2ms (channel + JSON marshaling)
- **Result Collection**: ~1-2ms (channel + JSON unmarshaling)
- **Health Checks**: ~5-10ms (round-trip + processing)
- **Worker Restart**: ~100-500ms (process creation + initialization)

### Scalability Limits

```
Workers | Goroutines | Memory Overhead | Max Throughput
--------|------------|-----------------|---------------
3       | 12         | 200KB          | 25-30/sec
5       | 18         | 300KB          | 35-40/sec
10      | 33         | 500KB          | 50-60/sec
20      | 63         | 900KB          | 70-80/sec
```

## Monitoring and Debugging

### Goroutine Diagnostics

```bash
# Monitor goroutine count
curl http://localhost:8000/debug/pprof/goroutine?debug=1

# Check for goroutine leaks
go tool pprof http://localhost:8000/debug/pprof/goroutine
```

### Channel Monitoring

```go
func (p *PythonWorkerPool) GetChannelStats() map[string]interface{} {
    return map[string]interface{}{
        "task_queue_length":    len(p.taskQueue),
        "result_channels":      p.countResultChannels(),
        "status_channels":      p.countStatusChannels(),
        "blocked_workers":      p.countBlockedWorkers(),
    }
}
```

### Common Issues and Solutions

#### Goroutine Leaks

```go
// Problem: Worker goroutines not properly cleaned up
// Solution: Ensure all goroutines have exit conditions
func (w *PythonWorker) Stop() error {
    // Signal all goroutines to stop
    close(w.stopChan)

    // Wait for cleanup
    w.wg.Wait()

    return nil
}
```

#### Channel Deadlocks

```go
// Problem: Blocking sends to full channels
// Solution: Use select with timeout
select {
case w.resultChan <- result:
    // Success
case <-time.After(5 * time.Second):
    // Handle timeout
    return fmt.Errorf("result channel blocked")
}
```

#### Memory Leaks in Communication

```go
// Problem: Unbounded channel growth
// Solution: Bounded channels with backpressure
w.resultChan = make(chan *TaskResult, 1) // Bounded
w.statusChan = make(chan WorkerStatus, 10) // Reasonable buffer
```

## Best Practices

### Goroutine Management

1. **Always provide exit conditions** for long-running goroutines
2. **Use WaitGroups** for coordinated shutdown
3. **Implement panic recovery** in all goroutines
4. **Monitor goroutine count** in production

### Channel Usage

1. **Use buffered channels** for asynchronous communication
2. **Implement timeouts** for blocking operations
3. **Close channels** to signal shutdown
4. **Avoid unbounded channels** to prevent memory leaks

### Error Handling

1. **Isolate failures** to prevent cascading errors
2. **Use exponential backoff** for retries
3. **Log all goroutine panics** for debugging
4. **Implement circuit breaker patterns** for repeated failures

This goroutine architecture enables the Worker Pool implementation to achieve high performance while maintaining robust error handling and resource management.
