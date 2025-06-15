# gRPC Python Execution Plane - Goroutines

## Overview

The gRPC PEP implementation features a distributed goroutine architecture spanning both the orchestrator and the separate PEP server. This design enables independent scaling, fault isolation, and language-specific optimizations.

## Distributed Goroutine Architecture

```mermaid
graph TB
    subgraph "Orchestrator Process"
        MAIN[Main Goroutine]
        HTTP[HTTP Server Goroutines]
        W1[EC Worker Goroutine 1]
        W2[EC Worker Goroutine 2]
        W3[EC Worker Goroutine N]
        TQ[Task Queue Channel]
        GRPC[gRPC Client Goroutines]
    end

    subgraph "Network Layer"
        NET[TCP/UDS Connection Pool]
        HB[Health Check Goroutines]
        RETRY[Retry Logic Goroutines]
    end

    subgraph "PEP Server Process (Python)"
        PEPSERVER[gRPC Server]
        ASYNCIO[AsyncIO Event Loop]
        PP[Process Pool]
        HEALTH[Health Monitor]
    end

    MAIN --> W1
    MAIN --> W2
    MAIN --> W3
    HTTP --> TQ
    TQ --> W1
    TQ --> W2
    TQ --> W3
    W1 --> GRPC
    W2 --> GRPC
    W3 --> GRPC
    GRPC --> NET
    NET --> PEPSERVER
    PEPSERVER --> ASYNCIO
    ASYNCIO --> PP
```

## Orchestrator Side Goroutines

### 1. Execution Coordinator Workers

- **Count**: Configurable (default: 4)
- **Purpose**: Handle task execution via gRPC calls
- **Lifecycle**: Application lifetime

```go
func (ec *Manager) worker(id int) {
    defer ec.wg.Done()

    for {
        select {
        case req := <-ec.taskQueue:
            // Attempt gRPC execution
            result, err, status := ec.handlePythonTaskGRPC(ctx, &req)
            if err != nil {
                logging.LogError("gRPC execution failed: %v", err)
            }

            ec.stateManager.UpdateTaskStatus(req.InstanceID, status, result, err)

        case <-ec.quit:
            return
        }
    }
}
```

### 2. gRPC Client Connection Managers

- **Count**: 1 per worker (or pooled)
- **Purpose**: Manage gRPC connections and requests
- **Pattern**: Connection pooling with health checks

```go
func (ec *Manager) handlePythonTaskGRPC(ctx context.Context, req *types.TaskExecutionRequest) (interface{}, error, types.TaskInstanceStatus) {
    // Create gRPC request
    grpcRequest := &pep_pb.ExecutePythonTaskRequest{
        TaskId:                  req.TaskID,
        InstanceId:              req.InstanceID,
        FunctionName:           req.FunctionName,
        PythonCode:             req.PythonCode,
        ExecutionTimeoutSeconds: int32(timeout.Seconds()),
    }

    // Execute with timeout
    ctx, cancel := context.WithTimeout(ctx, timeout+30*time.Second)
    defer cancel()

    response, err := ec.pepClient.ExecuteTask(ctx, grpcRequest)
    if err != nil {
        return nil, err, types.TaskStatusInstanceFailed
    }

    return ec.parseGRPCResponse(response)
}
```

### 3. Health Check Goroutines

- **Count**: 1 per PEP server
- **Purpose**: Monitor PEP server availability
- **Pattern**: Periodic health checking with circuit breaker

```go
func (ec *Manager) monitorPEPHealth() {
    ticker := time.NewTicker(30 * time.Second)
    defer ticker.Stop()

    for {
        select {
        case <-ticker.C:
            isHealthy, err := ec.CheckPEPStatus(context.Background())

            if !isHealthy {
                logging.LogError("PEP server unhealthy: %v", err)
                ec.circuitBreaker.Open()
            } else {
                ec.circuitBreaker.Close()
            }

        case <-ec.healthShutdown:
            return
        }
    }
}
```

## PEP Server Side (Python) Architecture

### 1. AsyncIO Event Loop

- **Count**: 1 main event loop
- **Purpose**: Handle async gRPC requests

```python
async def serve():
    # Install dependencies before starting
    install_system_dependencies()

    # Create gRPC server
    server = grpc.aio.server()
    pep_pb2_grpc.add_PythonExecutionServiceServicer_to_server(
        PythonExecutionServiceImpl(), server
    )

    # Start server
    await server.start()
    logging.info("PEP server started on port 50051")

    # Keep server running
    await server.wait_for_termination()
```

### 2. gRPC Request Handlers

- **Count**: Configurable (async request handling)
- **Purpose**: Process incoming task execution requests

```python
class PythonExecutionServiceImpl(pep_pb2_grpc.PythonExecutionServiceServicer):
    async def ExecuteTask(self, request: pep_pb2.ExecutePythonTaskRequest, context: grpc.aio.ServicerContext) -> pep_pb2.ExecutePythonTaskResponse:
        try:
            # Execute in process pool
            result = await self.execute_in_process_pool(request)
            return self.create_response(result)

        except Exception as e:
            logging.error(f"Task execution failed: {e}")
            context.set_code(grpc.StatusCode.INTERNAL)
            return pep_pb2.ExecutePythonTaskResponse(
                success=False,
                error_message=str(e)
            )
```

### 3. Process Pool Management

- **Count**: 1 pool manager
- **Purpose**: Manage subprocess execution

```python
# Global process pool
process_pool = concurrent.futures.ProcessPoolExecutor(
    max_workers=PEP_MAX_WORKERS_SUBPROCESS
)

async def execute_in_process_pool(request):
    # Execute in process pool
    loop = asyncio.get_event_loop()
    result = await loop.run_in_executor(
        process_pool,
        _execute_code_in_subprocess,
        request.python_code,
        request.function_name,
        request.resolved_inputs_json_str,
        task_io_path,
        request.execution_timeout_seconds
    )

    return result
```

## Communication Patterns

### Request-Response Pattern

```mermaid
sequenceDiagram
    participant ORC as Orchestrator Worker
    participant GRPC as gRPC Client
    participant NET as Network
    participant PEPGRPC as PEP gRPC Server
    participant POOL as Process Pool

    ORC->>GRPC: Execute Task
    GRPC->>NET: gRPC Call
    NET->>PEPGRPC: Network Request
    PEPGRPC->>POOL: Submit to Pool
    POOL->>POOL: Execute in Subprocess
    POOL->>PEPGRPC: Return Result
    PEPGRPC->>NET: gRPC Response
    NET->>GRPC: Network Response
    GRPC->>ORC: Task Complete
```

## Error Handling Patterns

### Retry with Exponential Backoff

```go
func (ec *Manager) executeWithRetry(ctx context.Context, req *types.TaskExecutionRequest) (interface{}, error, types.TaskInstanceStatus) {
    var lastErr error

    for attempt := 0; attempt < ec.maxRetries; attempt++ {
        result, err, status := ec.handlePythonTaskGRPC(ctx, req)
        if err == nil {
            return result, nil, status
        }

        // Check if error is retryable
        if !ec.isRetryableError(err) {
            return nil, err, status
        }

        lastErr = err
        backoffDuration := time.Duration(1<<attempt) * time.Second

        select {
        case <-time.After(backoffDuration):
            continue
        case <-ctx.Done():
            return nil, ctx.Err(), types.TaskStatusInstanceTIMEOUT
        }
    }

    return nil, lastErr, types.TaskStatusInstanceFailed
}
```

## Performance Characteristics

### Goroutine Scalability

```
Component                    | Goroutines | Memory/Each | Total Memory
---------------------------- |------------|-------------|-------------
EC Workers                   | 4          | 8KB         | 32KB
gRPC Client Connections      | 3-10       | 2MB         | 6-20MB
Health Check Monitors        | 1          | 8KB         | 8KB
Connection Pool Managers     | 1          | 8KB         | 8KB
---------------------------- |------------|-------------|-------------
Total Orchestrator Overhead | ~10-20     | Variable    | 6-20MB
```

### Network Communication Performance

- **Connection Establishment**: 5-15ms for TCP, 1-3ms for UDS
- **Request Serialization**: 1-5ms (protobuf)
- **Network Latency**: 0.1-2ms (local), 1-50ms (remote)
- **Response Deserialization**: 1-3ms
- **Total Network Overhead**: 7-75ms per request

## Best Practices

### 1. Connection Management

- Use connection pooling to reduce connection overhead
- Implement proper connection health checks
- Handle connection failures gracefully with retries

### 2. Resource Monitoring

- Monitor goroutine count and memory usage
- Track gRPC connection metrics
- Implement circuit breakers for fault tolerance

### 3. Error Handling

- Implement comprehensive retry logic with exponential backoff
- Use structured error responses across gRPC boundaries
- Provide fallback mechanisms for critical operations

The gRPC PEP implementation achieves excellent scalability and fault tolerance through this distributed goroutine architecture, enabling independent scaling of orchestration and execution components.
