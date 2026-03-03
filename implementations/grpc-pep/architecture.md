# gRPC Python Execution Plane - Architecture

## Overview

The gRPC Python Execution Plane (PEP) represents the most sophisticated execution implementation in BlitzOrch. It separates Python task execution into a dedicated service that communicates with the orchestrator via gRPC, enabling distributed deployment, horizontal scaling, and language-agnostic client support.

## System Architecture

```mermaid
graph TB
    subgraph "Orchestrator Server"
        API[HTTP API Handler]
        STM[State Manager]
        EC[Execution Coordinator]
        GC[gRPC Client]
    end

    subgraph "Python Execution Plane (PEP) Server"
        GS[gRPC Server]
        PEP[PEP Service Implementation]
        PP[Process Pool Executor]
        DM[Dependency Manager]
    end

    subgraph "Process Pool"
        PP1[Python Process 1]
        PP2[Python Process 2]
        PP3[Python Process N]
    end

    subgraph "Infrastructure"
        NET[Network Layer]
        UDS[Unix Domain Socket]
        TCP[TCP Socket]
        SV[Supervisor Daemon]
    end

    subgraph "File System"
        FS[Task I/O Directory]
        DEPS[Dependency Cache]
        LOGS[Process Logs]
    end

    API --> STM
    STM --> EC
    EC --> GC
    GC --> NET
    NET --> GS
    GS --> PEP
    PEP --> PP
    PP --> PP1
    PP --> PP2
    PP --> PP3
    PEP --> DM
    DM --> DEPS
    PP1 --> FS
    PP2 --> FS
    PP3 --> FS
    SV --> GS
    SV --> LOGS
```

## Component Details

### Orchestrator Side Components

#### Execution Coordinator with gRPC Client

- **Location**: `internal/core/execution_coordinator/manager.go`
- **Responsibility**: Manages gRPC communication with PEP server
- **Key Features**:
  - gRPC connection management and pooling
  - Request serialization and response deserialization
  - Timeout and retry handling
  - Health check integration
  - Fallback mechanism management

#### gRPC Client Configuration

```go
type PEPClient struct {
    conn          *grpc.ClientConn
    client        pep_pb.PythonExecutionServiceClient
    serverAddress string
    timeout       time.Duration
    retryPolicy   RetryPolicy
}

// Connection establishment
func NewPEPClient(serverAddress string) (*PEPClient, error) {
    conn, err := grpc.NewClient(serverAddress,
        grpc.WithTransportCredentials(insecure.NewCredentials()),
        grpc.WithConnectParams(grpc.ConnectParams{
            Backoff: backoff.DefaultConfig,
            MinConnectTimeout: 5 * time.Second,
        }),
    )

    return &PEPClient{
        conn:   conn,
        client: pep_pb.NewPythonExecutionServiceClient(conn),
    }, nil
}
```

### PEP Server Components

#### gRPC Server (`pep_server.py`)

- **Location**: `python_execution_plane/pep_server.py`
- **Responsibility**: Handles incoming gRPC requests and orchestrates task execution
- **Key Features**:
  - Async gRPC server implementation
  - Request validation and sanitization
  - Process pool management
  - Resource limit enforcement
  - Comprehensive error handling

#### Process Pool Executor

- **Implementation**: Python `concurrent.futures.ProcessPoolExecutor`
- **Configuration**: Configurable worker count via `PEP_MAX_WORKERS_SUBPROCESS`
- **Features**:
  - Process isolation per task
  - Resource limit enforcement
  - Automatic process recycling
  - Load balancing across workers

#### Dependency Manager

- **Responsibility**: Manages Python package installation and caching
- **Features**:
  - Dynamic dependency installation
  - Package source management (PyPI, private repositories)
  - Authentication handling for private packages
  - Dependency caching and optimization

### Communication Protocol

#### gRPC Service Definition (`pep.proto`)

```protobuf
syntax = "proto3";

package pep;

service PythonExecutionService {
    rpc ExecuteTask(ExecutePythonTaskRequest) returns (ExecutePythonTaskResponse);
}

message ExecutePythonTaskRequest {
    string task_id = 1;
    string instance_id = 2;
    string function_name = 3;
    string python_code = 4;
    string resolved_inputs_json_str = 5;
    repeated PipPackageInfo global_pip_packages = 6;
    string user_id = 7;
    string workflow_id = 8;
    int32 execution_timeout_seconds = 9;
    string allowed_io_path = 10;
}

message ExecutePythonTaskResponse {
    string output_json_str = 1;
    string stdout = 2;
    string stderr = 3;
    bool success = 4;
    string error_message = 5;
    int32 exit_code = 6;
    double execution_time_seconds = 7;
}

message PipPackageInfo {
    string name = 1;
    string version = 2;
    string source = 3;
    string username = 4;
    string password = 5;
}
```

#### Request/Response Flow

```mermaid
sequenceDiagram
    participant ORC as Orchestrator
    participant GC as gRPC Client
    participant GS as gRPC Server
    participant PEP as PEP Service
    participant PP as Process Pool
    participant PROC as Python Process
    participant FS as File System

    ORC->>GC: Execute Task
    GC->>GS: ExecuteTask gRPC Call
    GS->>PEP: Handle Request
    PEP->>FS: Create Task I/O Directory
    PEP->>FS: Write Task Input Files
    PEP->>PP: Submit Task to Process Pool
    PP->>PROC: Execute in Subprocess
    PROC->>FS: Read Inputs
    PROC->>PROC: Execute User Code
    PROC->>FS: Write Outputs
    PROC->>PP: Return Exit Code
    PP->>PEP: Task Complete
    PEP->>FS: Read Output Files
    PEP->>GS: Return Response
    GS->>GC: gRPC Response
    GC->>ORC: Task Result
```

## Deployment Architecture

### Single Node Deployment

```mermaid
graph TB
    subgraph "Single Host"
        subgraph "Orchestrator Container"
            ORC[Orchestrator Binary]
            ORCAPI[HTTP API Server]
        end

        subgraph "PEP Container"
            PEPSERVER[PEP gRPC Server]
            PEPPROC[Python Processes]
        end

        subgraph "Shared Storage"
            TASKIO[Task I/O Directory]
            DEPS[Dependency Cache]
        end

        UDS[Unix Domain Socket]
    end

    ORCAPI --> ORC
    ORC --> UDS
    UDS --> PEPSERVER
    PEPSERVER --> PEPPROC
    PEPPROC --> TASKIO
    PEPSERVER --> DEPS
```

### Distributed Deployment

```mermaid
graph TB
    subgraph "Orchestrator Nodes"
        ORC1[Orchestrator 1]
        ORC2[Orchestrator 2]
        LB[Load Balancer]
    end

    subgraph "PEP Cluster"
        PEP1[PEP Server 1]
        PEP2[PEP Server 2]
        PEP3[PEP Server 3]
        PEPLB[PEP Load Balancer]
    end

    subgraph "Shared Infrastructure"
        NFS[Shared File System]
        CACHE[Dependency Cache]
        LOGS[Centralized Logging]
    end

    LB --> ORC1
    LB --> ORC2
    ORC1 --> PEPLB
    ORC2 --> PEPLB
    PEPLB --> PEP1
    PEPLB --> PEP2
    PEPLB --> PEP3
    PEP1 --> NFS
    PEP2 --> NFS
    PEP3 --> NFS
    PEP1 --> CACHE
    PEP2 --> CACHE
    PEP3 --> CACHE
```

### Container Orchestration (Kubernetes)

```yaml
# Example Kubernetes deployment
apiVersion: apps/v1
kind: Deployment
metadata:
  name: blitzorch-orchestrator
spec:
  replicas: 3
  selector:
    matchLabels:
      app: blitzorch-orchestrator
  template:
    spec:
      containers:
        - name: orchestrator
          image: blitzorch/orchestrator:latest
          env:
            - name: PYTHON_EXECUTION_MODE
              value: 'grpc'
            - name: PEP_SERVICE_ADDRESS
              value: 'pep-service:50051'

---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: blitzorch-pep
spec:
  replicas: 5
  selector:
    matchLabels:
      app: blitzorch-pep
  template:
    spec:
      containers:
        - name: pep-server
          image: blitzorch/pep:latest
          env:
            - name: PEP_MAX_WORKERS_SUBPROCESS
              value: '4'
            - name: PEP_ALLOWED_BASE_IO_PATH
              value: '/shared/task-io'
          volumeMounts:
            - name: shared-storage
              mountPath: /shared
```

## Process Lifecycle Management

### PEP Server Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Starting
    Starting --> Installing: Install Dependencies
    Installing --> Initializing: Initialize Process Pool
    Initializing --> Running: gRPC Server Started
    Running --> Stopping: Shutdown Signal
    Running --> Error: Fatal Error
    Stopping --> Stopped: Graceful Shutdown
    Error --> Restarting: Restart Attempt
    Restarting --> Installing: Clean Start
    Stopped --> [*]
```

### Supervisor Integration

The PEP server is managed by Supervisor daemon for process management:

```ini
# supervisord.conf
[program:pep_server]
command=python pep_server.py
directory=/app/python_execution_plane
autostart=true
autorestart=true
stderr_logfile=/var/log/pep_server.err.log
stdout_logfile=/var/log/pep_server.out.log
user=pep
environment=PYTHONPATH="/app"
```

### Dependency Management

```python
# Automatic dependency installation
def install_system_dependencies():
    if not INSTALL_DEPENDENCIES:
        return

    # Fetch dependencies from orchestrator
    response = requests.get(ORCHESTRATOR_DEPS_ENDPOINT, timeout=30)
    dependencies = response.json().get("dependencies", [])

    # Install each dependency
    for dep in dependencies:
        install_dependency(dep)

def install_dependency(dep_info):
    name = dep_info.get("name", "")
    version = dep_info.get("version", "")
    source = dep_info.get("source", "")

    # Build pip install command
    pip_cmd = [sys.executable, "-m", "pip", "install"]

    if source and source != "pypi":
        pip_cmd.extend(["--index-url", source])

    package_spec = f"{name}{version}" if version else name
    pip_cmd.append(package_spec)

    subprocess.run(pip_cmd, capture_output=True, text=True, timeout=600)
```

## Security and Isolation

### Process Isolation

- **Subprocess Execution**: Each task runs in a completely isolated subprocess
- **Resource Limits**: CPU and memory limits enforced per process
- **File System Sandboxing**: Tasks restricted to designated I/O directories
- **Network Isolation**: Configurable network access controls

### gRPC Security

```go
// Production gRPC security configuration
func NewSecurePEPClient(serverAddress string) (*PEPClient, error) {
    // Load TLS credentials
    creds, err := credentials.LoadTLSCredentials("client-cert.pem", "client-key.pem", "ca-cert.pem")
    if err != nil {
        return nil, err
    }

    conn, err := grpc.NewClient(serverAddress,
        grpc.WithTransportCredentials(creds),
        grpc.WithPerRPCCredentials(NewTokenAuth("service-token")),
    )

    return &PEPClient{conn: conn}, nil
}
```

### Resource Management

```python
# Resource limit enforcement in PEP server
def set_subprocess_resource_limits():
    try:
        # CPU time limit (soft, hard)
        resource.setrlimit(
            resource.RLIMIT_CPU,
            (DEFAULT_SUBPROCESS_CPU_LIMIT_SECONDS, DEFAULT_SUBPROCESS_CPU_LIMIT_SECONDS)
        )

        # Virtual memory limit
        resource.setrlimit(
            resource.RLIMIT_AS,
            (DEFAULT_SUBPROCESS_MEM_LIMIT_BYTES, DEFAULT_SUBPROCESS_MEM_LIMIT_BYTES)
        )
    except Exception as e:
        logging.warning(f"Could not set resource limits: {e}")
```

## Error Handling and Recovery

### Connection Management

```go
// Robust connection handling with retry logic
func (pc *PEPClient) executeTaskWithRetry(ctx context.Context, req *pep_pb.ExecutePythonTaskRequest) (*pep_pb.ExecutePythonTaskResponse, error) {
    var lastErr error

    for attempt := 0; attempt < pc.maxRetries; attempt++ {
        response, err := pc.client.ExecuteTask(ctx, req)
        if err == nil {
            return response, nil
        }

        // Check if error is retryable
        if !pc.isRetryableError(err) {
            return nil, err
        }

        lastErr = err
        backoffDuration := pc.calculateBackoff(attempt)
        time.Sleep(backoffDuration)
    }

    return nil, fmt.Errorf("max retries exceeded: %w", lastErr)
}
```

### Health Check Implementation

```go
// PEP server health monitoring
func (ec *Manager) CheckPEPStatus(ctx context.Context) (bool, error) {
    if ec.executionMode != "grpc" || ec.pepClient == nil {
        return false, fmt.Errorf("gRPC mode not configured")
    }

    // Create minimal health check request
    healthRequest := &pep_pb.ExecutePythonTaskRequest{
        TaskId:                  "health_check",
        InstanceId:              "health_check",
        FunctionName:            "health_check",
        PythonCode:              "def health_check(): return {'status': 'ok'}",
        ResolvedInputsJsonStr:   "{}",
        ExecutionTimeoutSeconds: 5,
        AllowedIoPath:          "health_check",
    }

    checkCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
    defer cancel()

    _, err := ec.pepClient.ExecuteTask(checkCtx, healthRequest)
    return err == nil, err
}
```

### Graceful Shutdown

```python
# PEP server graceful shutdown
async def shutdown_handler(server):
    logging.info("Shutting down PEP server...")

    # Stop accepting new requests
    await server.stop(grace=30)  # 30 second grace period

    # Shutdown process pool
    if process_pool:
        process_pool.shutdown(wait=True)

    logging.info("PEP server shutdown complete")

# Signal handling
import signal
signal.signal(signal.SIGTERM, lambda s, f: asyncio.create_task(shutdown_handler(server)))
signal.signal(signal.SIGINT, lambda s, f: asyncio.create_task(shutdown_handler(server)))
```

## Configuration Management

### Environment Variables

```bash
# Orchestrator configuration
PYTHON_EXECUTION_MODE=grpc
PEP_SERVICE_ADDRESS=localhost:50051  # or unix:///tmp/pep.sock

# PEP Server configuration
PEP_MAX_WORKERS_SUBPROCESS=4
PEP_ALLOWED_BASE_IO_PATH=/app/task-io
PEP_DEFAULT_EXECUTION_TIMEOUT_SECONDS=300
PEP_LOG_LEVEL=INFO
INSTALL_DEPENDENCIES=true
ORCHESTRATOR_DEPS_ENDPOINT=http://orchestrator:8000/api/dependencies

# Security configuration
PEP_TLS_CERT_FILE=/certs/server.crt
PEP_TLS_KEY_FILE=/certs/server.key
PEP_CLIENT_CA_FILE=/certs/ca.crt
```

### Dynamic Configuration

```go
// Runtime configuration updates
type PEPConfig struct {
    WorkerCount       int           `json:"worker_count"`
    TimeoutSeconds    int           `json:"timeout_seconds"`
    MemoryLimitMB     int           `json:"memory_limit_mb"`
    CPULimitSeconds   int           `json:"cpu_limit_seconds"`
    EnableTLS         bool          `json:"enable_tls"`
    LogLevel          string        `json:"log_level"`
}

func (pc *PEPClient) UpdateConfig(config PEPConfig) error {
    // Send configuration update to PEP server
    // Implementation depends on additional admin gRPC service
}
```

## Monitoring and Observability

### Metrics Collection

```python
# PEP server metrics
import time
from collections import defaultdict

class PEPMetrics:
    def __init__(self):
        self.task_count = 0
        self.success_count = 0
        self.error_count = 0
        self.execution_times = []
        self.process_pool_stats = defaultdict(int)

    def record_task_execution(self, execution_time, success):
        self.task_count += 1
        self.execution_times.append(execution_time)

        if success:
            self.success_count += 1
        else:
            self.error_count += 1

    def get_stats(self):
        return {
            "total_tasks": self.task_count,
            "success_rate": self.success_count / max(self.task_count, 1),
            "avg_execution_time": sum(self.execution_times) / max(len(self.execution_times), 1),
            "process_pool_utilization": self.calculate_pool_utilization(),
        }
```

### Distributed Tracing

```go
// OpenTelemetry integration for distributed tracing
import (
    "go.opentelemetry.io/otel"
    "go.opentelemetry.io/otel/trace"
)

func (ec *Manager) executeTaskWithTracing(ctx context.Context, req *types.TaskExecutionRequest) {
    tracer := otel.Tracer("blitzorch-execution-coordinator")
    ctx, span := tracer.Start(ctx, "execute-python-task")
    defer span.End()

    // Add task attributes
    span.SetAttributes(
        attribute.String("task.id", req.TaskID),
        attribute.String("task.function", req.FunctionName),
        attribute.String("execution.mode", "grpc"),
    )

    // Execute task with tracing context
    result, err, status := ec.handlePythonTaskGRPC(ctx, req)

    // Record span status
    if err != nil {
        span.RecordError(err)
        span.SetStatus(codes.Error, err.Error())
    } else {
        span.SetStatus(codes.Ok, "Task executed successfully")
    }
}
```

This architecture provides a robust, scalable, and secure foundation for distributed Python task execution while maintaining clear separation of concerns and enabling independent scaling of orchestration and execution components.
