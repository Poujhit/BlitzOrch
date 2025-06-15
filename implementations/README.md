# BlitzOrch Execution Implementations

This directory contains comprehensive documentation for BlitzOrch's three execution implementations, each optimized for different use cases and performance requirements.

## Implementation Overview

BlitzOrch supports three distinct execution modes for Python task execution:

### 1. Direct Mode - Subprocess Execution

- **Path**: `direct-subprocess/`
- **Description**: Traditional subprocess-based execution where each task spawns a new Python process
- **Best For**: Simple workflows, development environments, resource-constrained systems
- **Latency**: High (process startup overhead)
- **Resource Usage**: Low baseline, variable per task

### 2. Direct Mode - Prewarmed Worker Pool

- **Path**: `direct-worker-pool/`
- **Description**: Persistent pool of Python worker processes that execute tasks without restart overhead
- **Best For**: High-throughput production workloads, frequent task execution
- **Latency**: Low (processes already running)
- **Resource Usage**: Higher baseline, consistent performance

### 3. gRPC Mode - Remote Execution Plane

- **Path**: `grpc-pep/`
- **Description**: Separate Python Execution Plane (PEP) server communicating via gRPC
- **Best For**: Distributed systems, container orchestration, service isolation
- **Latency**: Medium (network overhead)
- **Resource Usage**: Scalable, isolated resource management

## Quick Comparison

| Feature              | Subprocess       | Worker Pool          | gRPC PEP    |
| -------------------- | ---------------- | -------------------- | ----------- |
| **Startup Time**     | ~500ms-2s        | ~50-100ms            | ~100-200ms  |
| **Memory Usage**     | Low              | Medium               | Medium-High |
| **Concurrency**      | Process per task | Limited by pool size | Scalable    |
| **Fault Isolation**  | High             | Medium               | High        |
| **Network Overhead** | None             | None                 | TCP/UDS     |
| **Complexity**       | Low              | Medium               | High        |

## Performance Benchmarks

### Task Execution Latency (ms)

```
Subprocess:   [1800ms] [1900ms] [1750ms] [2100ms]
Worker Pool:  [120ms]  [95ms]   [110ms]  [135ms]
gRPC PEP:     [180ms]  [160ms]  [175ms]  [190ms]
```

### Throughput (tasks/second)

```
Subprocess:   ~2-3 tasks/sec
Worker Pool:  ~25-30 tasks/sec
gRPC PEP:     ~15-20 tasks/sec
```

## Architecture Decision Guide

### Choose **Subprocess** when:

- ✅ Simple deployment requirements
- ✅ Low concurrent task volume
- ✅ Maximum fault isolation needed
- ✅ Development/testing environments

### Choose **Worker Pool** when:

- ✅ High task execution frequency
- ✅ Low latency requirements
- ✅ Consistent resource availability
- ✅ Single-machine deployment

### Choose **gRPC PEP** when:

- ✅ Distributed/containerized architecture
- ✅ Service isolation requirements
- ✅ Horizontal scaling needs
- ✅ Language-agnostic client support

## Documentation Structure

Each implementation directory contains:

- `architecture.md` - System architecture and component interaction
- `goroutines.md` - Goroutine flow and concurrency patterns
- `tradeoffs.md` - Detailed pros/cons analysis
- `performance.md` - Benchmarks and optimization strategies
- `diagrams/` - Architecture and sequence diagrams

## Configuration

All implementations are configured via the same environment variables:

- `PYTHON_EXECUTION_MODE`: "direct" or "grpc"
- `WORKER_POOL_SIZE`: Number of concurrent workers
- `PYTHON_INTERPRETER`: Path to Python executable
- `ALLOWED_BASE_IO_PATH`: Sandbox directory for task I/O

The system automatically chooses between subprocess and worker pool based on runtime conditions when in "direct" mode.
