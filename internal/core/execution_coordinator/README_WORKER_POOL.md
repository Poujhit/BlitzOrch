# Python Worker Pool System

## Overview

The Python Worker Pool system dramatically improves Python task execution performance by maintaining a pool of pre-warmed Python processes, eliminating the ~200-500ms interpreter startup overhead for each task.

## Architecture

### Components

1. **PythonWorkerPool** - Manages a pool of worker processes
2. **PythonWorker** - Individual worker process management
3. **WorkerRunner** (Python) - Long-running Python process that executes tasks
4. **PythonExecutor** - Enhanced executor with pool support and fallback

### Performance Benefits

| Execution Method | Cold Start Time | Warm Execution | Improvement |
| ---------------- | --------------- | -------------- | ----------- |
| Direct Process   | 200-500ms       | 200-500ms      | Baseline    |
| Worker Pool      | 200-500ms       | 1-5ms          | **40-500x** |

## Quick Start

### Basic Usage

```go
// Create executor with worker pool enabled (default)
executor := NewPythonExecutor("python3", "./pep_io_tasks", 5*time.Minute)
defer executor.Shutdown()

// Execute tasks normally - pool is used automatically
result, err, status := executor.ExecutePythonTask(ctx, taskRequest)
```

### Advanced Configuration

```go
// Custom worker pool configuration
config := &WorkerPoolConfig{
    WorkerCount:         10,                // Number of workers
    PythonInterpreter:   "python3",
    AllowedBaseIOPath:   "./pep_io_tasks",
    TaskQueueSize:       200,               // Task queue buffer size
    HealthCheckInterval: 30 * time.Second,
    WorkerTimeout:       5 * time.Minute,
    MaxRestartAttempts:  3,
    ScalingEnabled:      false,
}

pool := NewPythonWorkerPool(config)
err := pool.Start()
defer pool.Stop()

// Or create executor with custom config
executor := NewPythonExecutorWithConfig("python3", "./pep_io_tasks", 5*time.Minute, true)
```

## Configuration Options

### WorkerPoolConfig

| Field                 | Description                | Default   | Recommendation                  |
| --------------------- | -------------------------- | --------- | ------------------------------- |
| `WorkerCount`         | Number of worker processes | 5         | 2-10 for most workloads         |
| `PythonInterpreter`   | Python command             | "python3" | Use full path for containers    |
| `TaskQueueSize`       | Task queue buffer          | 100       | 10x worker count                |
| `HealthCheckInterval` | Health check frequency     | 30s       | 30s-5m depending on reliability |
| `WorkerTimeout`       | Task execution timeout     | 5m        | Match your longest task         |
| `MaxRestartAttempts`  | Worker restart limit       | 3         | 3-5 for fault tolerance         |

### Sizing Guidelines

**Worker Count:**

- **CPU-bound tasks**: Number of CPU cores
- **I/O-bound tasks**: 2-3x CPU cores
- **Mixed workloads**: Start with 5, scale based on queue length

**Queue Size:**

- Set to 10-20x worker count
- Monitor queue length in production
- Increase if you see "queue full" errors

## Monitoring and Metrics

### Getting Statistics

```go
stats := executor.GetWorkerPoolStats()
fmt.Printf("Workers: %d idle, %d busy, %d failed\n",
    stats.IdleWorkers, stats.BusyWorkers, stats.FailedWorkers)
fmt.Printf("Tasks: %d executed, %d succeeded, %.2f%% success rate\n",
    stats.TasksExecuted, stats.TasksSucceeded,
    float64(stats.TasksSucceeded)/float64(stats.TasksExecuted)*100)
fmt.Printf("Queue length: %d\n", stats.QueueLength)
fmt.Printf("Average execution time: %v\n", stats.AverageExecTime)
```

### Key Metrics to Monitor

1. **Queue Length** - Should stay low (< 10)
2. **Worker Utilization** - Idle vs busy workers ratio
3. **Failure Rate** - Failed tasks / total tasks
4. **Average Execution Time** - Performance trend
5. **Worker Restart Count** - System stability

### Log Messages

The system logs important events with prefixes:

- `EC: Starting Python worker pool` - Pool initialization
- `Worker worker-1 started successfully` - Worker startup
- `Pool Stats - Workers: 3/5 idle` - Periodic metrics
- `Worker worker-2 failed health check` - Health issues

## Error Handling and Resilience

### Automatic Fallback

The system automatically falls back to direct execution if:

- Worker pool fails to start
- All workers are dead/failed
- Pool is disabled via configuration

```go
// This will use workers if available, otherwise direct execution
result, err, status := executor.ExecutePythonTask(ctx, req)
```

### Worker Health Management

Workers are automatically:

- Health checked every 30 seconds (configurable)
- Restarted if they fail or become unresponsive
- Replaced up to `MaxRestartAttempts` times
- Removed from pool if restart limit exceeded

### Graceful Shutdown

```go
// Gracefully shutdown the pool
err := executor.Shutdown()
// This will:
// 1. Stop accepting new tasks
// 2. Wait for current tasks to complete (with timeout)
// 3. Terminate all worker processes
// 4. Clean up resources
```

## Performance Optimization

### Warm-up Strategy

Workers pre-import common modules and stay ready:

```python
# Workers pre-load these modules
import os, json, time
import importlib.util
from contextlib import redirect_stdout, redirect_stderr
```

### Task Distribution

- **Round-robin** worker selection for load balancing
- **Non-blocking** task submission with queue buffering
- **Concurrent** task execution across workers

### Memory Management

- Each worker has isolated memory space
- Sandbox directories prevent file conflicts
- Process restart clears memory leaks

## Troubleshooting

### Common Issues

**"Worker pool failed to start"**

- Check Python interpreter path
- Verify `worker_runner.py` exists
- Check file permissions
- Review Python environment setup

**"No workers available"**

- Increase `WorkerCount`
- Check worker health status
- Monitor for worker crashes
- Verify task timeouts aren't too low

**"Task queue is full"**

- Increase `TaskQueueSize`
- Add more workers
- Optimize task execution time
- Check for task processing bottlenecks

**High failure rate**

- Review Python code for errors
- Check timeout settings
- Monitor worker restart patterns
- Verify sandbox permissions

### Debug Mode

Enable detailed logging:

```go
// Set log level to debug to see detailed worker communication
logging.SetLevel(logging.DEBUG)
```

### Testing Worker Pool

```bash
# Run comprehensive tests
go test -v ./internal/core/execution_coordinator/ -run TestWorkerPool

# Benchmark performance
go test -bench=BenchmarkWorkerPool ./internal/core/execution_coordinator/

# Test concurrent execution
go test -v ./internal/core/execution_coordinator/ -run TestWorkerPoolConcurrent
```

## Migration Guide

### From Direct Execution

No code changes required! The worker pool is enabled by default:

```go
// Before (still works)
executor := NewPythonExecutor("python3", "./pep_io_tasks", 5*time.Minute)

// After (automatic upgrade)
// Same code now uses worker pool with fallback to direct execution
```

### Disable Worker Pool

If you need to disable the worker pool:

```go
executor := NewPythonExecutorWithConfig("python3", "./pep_io_tasks", 5*time.Minute, false)
```

### Production Deployment

1. **Start with default config** and monitor metrics
2. **Adjust worker count** based on load patterns
3. **Tune timeouts** based on task characteristics
4. **Monitor health** and restart patterns
5. **Scale queue size** if needed

## Best Practices

1. **Size workers appropriately** - Start conservative, scale up
2. **Monitor queue length** - Indicates if you need more workers
3. **Set reasonable timeouts** - Don't make them too aggressive
4. **Handle errors gracefully** - Pool provides automatic fallback
5. **Use structured logging** - Monitor worker health trends
6. **Test thoroughly** - Both pool and fallback scenarios

## Security Considerations

- Workers run in sandboxed directories
- Environment variables are restricted
- Process isolation prevents interference
- Same security model as direct execution
- Workers inherit the same permission restrictions

## Future Enhancements

- **Auto-scaling**: Automatic worker count adjustment
- **Load balancing**: Intelligent worker selection
- **Persistent workers**: Keep workers across restarts
- **Metrics API**: REST endpoints for monitoring
- **Multi-language**: Support for other languages
