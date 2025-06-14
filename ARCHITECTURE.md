# BlitzOrch - System Architecture Documentation

## Overview

BlitzOrch is a high-performance, in-memory workflow orchestration platform designed for executing Python-based data pipelines with minimal latency. The system provides secure task execution, dependency management, and real-time monitoring through a modern Go-based orchestrator communicating with a Python Execution Plane (PEP).

## High-Level Architecture Diagram

```mermaid
graph TB
    subgraph "External Interface"
        User[User/Client]
        CLI[Orchestrator CLI]
        Frontend[Frontend Dashboard]
    end

    subgraph "Orchestrator Server"
        HTTPServer[HTTP API Server<br/>Port: 8080<br/>JWT Auth]

        subgraph "Core Components"
            WM[Workflow Manager<br/>Definition Storage<br/>CRUD Operations]
            SM[State Manager<br/>Instance Tracking<br/>Task Coordination]
            EC[Execution Coordinator<br/>Worker Pool<br/>Task Dispatch]
            DM[Dependency Manager<br/>Package Management<br/>Supervisor Control]
            AH[Agent Hook<br/>Simple Implementation<br/>Future Extensions]
        end

        subgraph "Infrastructure"
            Config[Config Manager<br/>Environment Settings]
            Logger[Logging System<br/>Structured Logs]
            DB[(SQLite Database<br/>Workflows, Users<br/>Dependencies, State)]
        end

        Supervisor[Supervisor Daemon<br/>Process Management<br/>gRPC Mode Only]
    end

    subgraph "Python Execution Plane (PEP)"
        PEPServer[PEP gRPC Server<br/>Port: 50051<br/>Async Processing]
        ProcessPool[Process Pool Executor<br/>Subprocess Isolation]
        TaskIO[Task I/O Management<br/>Sandboxed File Access]

        subgraph "Python Runtime"
            Subprocess1[Python Subprocess 1<br/>Isolated Execution]
            Subprocess2[Python Subprocess 2<br/>Isolated Execution]
            SubprocessN[Python Subprocess N<br/>Isolated Execution]
        end
    end

    subgraph "External Systems"
        PyPI[PyPI Registry<br/>Package Dependencies]
        PrivatePyPI[Private PyPI<br/>Custom Packages]
        FileSystem[File System<br/>Task I/O Operations]
    end

    %% User Interactions
    User -->|HTTP/REST| HTTPServer
    CLI -->|HTTP/REST| HTTPServer
    Frontend -->|HTTP/REST| HTTPServer

    %% Internal Component Flows
    HTTPServer --> WM
    HTTPServer --> SM
    HTTPServer --> DM
    HTTPServer --> EC

    WM --> DB
    SM --> DB
    DM --> DB

    SM --> EC
    EC --> SM

    Config --> WM
    Config --> SM
    Config --> EC
    Config --> DM

    Logger --> WM
    Logger --> SM
    Logger --> EC
    Logger --> DM
    Logger --> HTTPServer

    %% gRPC Mode Flow
    DM -->|Start/Stop| Supervisor
    Supervisor -->|Manage| PEPServer
    EC -->|gRPC Calls| PEPServer

    %% PEP Internal Flow
    PEPServer --> ProcessPool
    ProcessPool --> Subprocess1
    ProcessPool --> Subprocess2
    ProcessPool --> SubprocessN

    %% External Dependencies
    DM -->|Package Install| PyPI
    DM -->|Private Packages| PrivatePyPI
    Subprocess1 --> FileSystem
    Subprocess2 --> FileSystem
    SubprocessN --> FileSystem
    TaskIO --> FileSystem

    %% Styling
    classDef userInterface fill:#e1f5fe
    classDef coreComponent fill:#f3e5f5
    classDef infrastructure fill:#e8f5e8
    classDef execution fill:#fff3e0
    classDef external fill:#fce4ec

    class User,CLI,Frontend userInterface
    class WM,SM,EC,DM,AH coreComponent
    class Config,Logger,DB,HTTPServer infrastructure
    class PEPServer,ProcessPool,Subprocess1,Subprocess2,SubprocessN,TaskIO execution
    class PyPI,PrivatePyPI,FileSystem,Supervisor external
```

## Component Deep Dive

### 1. HTTP API Server

**Location**: `internal/api/http/`
**Purpose**: RESTful API gateway with JWT authentication

**Key Features:**

- JWT-based authentication and authorization
- Chi router for HTTP routing
- CORS support for frontend integration
- Request validation and error handling
- Endpoints for workflow CRUD, execution, and monitoring

**Key Endpoints:**

- `POST /workflows` - Create workflow definition
- `POST /trigger` - Execute workflow instance
- `GET /workflows/{id}/status` - Check workflow status
- `GET /workflows/{id}/logs` - Retrieve execution logs
- `POST /dependencies/install` - Install Python packages

### 2. Workflow Manager

**Location**: `internal/core/workflow_manager/`
**Purpose**: Manages workflow definitions and metadata

**Responsibilities:**

- CRUD operations for workflow definitions
- Workflow validation and schema enforcement
- Version management for workflow definitions
- Task dependency graph validation
- Integration with database for persistence

**Key Data Structures:**

```go
type WorkflowDefinition struct {
    ID          string
    Name        string
    Description string
    Tasks       map[string]TaskDefinition
    CreatedAt   time.Time
    UpdatedAt   time.Time
}
```

### 3. State Manager

**Location**: `internal/state_manager/`
**Purpose**: Orchestrates workflow execution and task coordination

**Key Responsibilities:**

- Workflow instance lifecycle management
- Task dependency resolution
- Task scheduling and dispatch coordination
- Real-time state tracking and updates
- Data flow management between tasks

**Execution Flow:**

```mermaid
flowchart TD
    A[Create Workflow Instance] --> B[Initialize Task States]
    B --> C[Schedule Ready Tasks]
    C --> D[Check Dependencies Satisfied]
    D -->|Yes| E[Dispatch to Execution Coordinator]
    D -->|No| F[Wait for Dependencies]
    E --> G[Update Task Status: Dispatched]
    G --> H[Await Task Completion]
    H --> I[Update Task Status: Completed/Failed]
    I --> J[Resolve Task Outputs]
    J --> K[Schedule Next Ready Tasks]
    K --> C
    F --> L[Monitor Dependency Updates]
    L --> C
```

### 4. Execution Coordinator

**Location**: `internal/core/execution_coordinator/`
**Purpose**: Manages task execution with worker pool pattern

**Architecture:**

- **Worker Pool**: Configurable number of goroutines
- **Task Queue**: Buffered channel for task distribution
- **gRPC Client**: Communication with Python Execution Plane
- **Graceful Shutdown**: Proper resource cleanup

**Worker Pool Pattern:**

```mermaid
flowchart LR
    subgraph "Execution Coordinator"
        TaskQueue[Task Queue<br/>Buffered Channel]
        Worker1[Worker Goroutine 1]
        Worker2[Worker Goroutine 2]
        WorkerN[Worker Goroutine N]
    end

    StateManager[State Manager] -->|Enqueue Task| TaskQueue
    TaskQueue --> Worker1
    TaskQueue --> Worker2
    TaskQueue --> WorkerN

    Worker1 -->|gRPC Call| PEP[Python Execution Plane]
    Worker2 -->|gRPC Call| PEP
    WorkerN -->|gRPC Call| PEP

    Worker1 -->|Update Status| StateManager
    Worker2 -->|Update Status| StateManager
    WorkerN -->|Update Status| StateManager
```

### 5. Dependency Manager

**Location**: `internal/core/dependency_manager/`
**Purpose**: Python package management and PEP lifecycle control

**Key Features:**

- **Package Installation**: Pip-based package management
- **Supervisor Integration**: Process management for PEP server
- **Dual Mode Support**: gRPC and direct execution modes
- **Private PyPI Support**: Custom package repository integration

**Supervisor Management (gRPC Mode):**

```mermaid
flowchart TD
    A[Dependency Manager] -->|Start Command| B[Supervisor Daemon]
    B -->|Spawn| C[PEP Server Process]
    C -->|Health Check| D[gRPC Health Service]
    D -->|Status| A
    A -->|Stop Command| B
    B -->|Terminate| C
```

### 6. Python Execution Plane (PEP)

**Location**: `python_execution_plane/`
**Purpose**: Secure, isolated Python code execution

**Architecture Components:**

- **gRPC Server**: Async request handling
- **Process Pool**: Subprocess isolation for security
- **I/O Sandboxing**: Restricted file system access
- **Resource Management**: CPU and memory limits

**Task Execution Flow:**

```mermaid
flowchart TD
    A[gRPC Request Received] --> B[Parse Task Parameters]
    B --> C[Create Task I/O Directory]
    C --> D[Submit to Process Pool]
    D --> E[Spawn Python Subprocess]
    E --> F[Load Python Code]
    F --> G[Execute Function with Inputs]
    G --> H[Capture stdout/stderr]
    H --> I[Collect Function Output]
    I --> J[Cleanup Resources]
    J --> K[Return gRPC Response]

    subgraph "Subprocess Isolation"
        F
        G
        H
        I
    end
```

## Execution Modes

### 1. gRPC Mode (Production)

**Communication**: Go ↔ Python via gRPC protocol
**Isolation**: Full process isolation with subprocess execution
**Management**: Supervisor daemon manages PEP server lifecycle
**Security**: Sandboxed file I/O, resource limits
**Performance**: Lower latency after warm-up, connection pooling

```mermaid
sequenceDiagram
    participant GO as Go Orchestrator
    participant SUP as Supervisor
    participant PEP as PEP Server
    participant PROC as Python Process

    GO->>SUP: Start PEP Server
    SUP->>PEP: Spawn Process
    PEP->>PEP: Initialize gRPC Server
    GO->>PEP: Execute Task (gRPC)
    PEP->>PROC: Spawn Subprocess
    PROC->>PROC: Execute Python Code
    PROC->>PEP: Return Results
    PEP->>GO: gRPC Response
    GO->>SUP: Stop PEP Server
    SUP->>PEP: Terminate Process
```

### 2. Direct Mode (Development)

**Communication**: Go directly executes Python subprocess
**Isolation**: Basic subprocess isolation
**Management**: No supervisor required
**Security**: Limited to subprocess boundaries
**Performance**: Higher latency per task, no persistent server

```mermaid
sequenceDiagram
    participant GO as Go Orchestrator
    participant PROC as Python Process

    GO->>PROC: Spawn Python Subprocess
    PROC->>PROC: Execute Python Code
    PROC->>GO: Return Results via stdout
    GO->>GO: Parse Results
```

## Data Flow Architecture

### Workflow Execution Data Flow

```mermaid
flowchart TD
    subgraph "Request Phase"
        A[HTTP Request] --> B[Workflow Definition]
        B --> C[Create Instance]
        C --> D[Initialize Task States]
    end

    subgraph "Execution Phase"
        D --> E[State Manager Scheduling]
        E --> F[Dependency Resolution]
        F --> G[Task Dispatch]
        G --> H[Worker Pool Execution]
        H --> I[PEP Processing]
        I --> J[Python Subprocess]
        J --> K[Task Output Collection]
    end

    subgraph "Completion Phase"
        K --> L[State Updates]
        L --> M[Output Storage]
        M --> N[Next Task Scheduling]
        N --> E
        N --> O[Workflow Completion]
        O --> P[HTTP Response]
    end

    subgraph "Data Stores"
        DB[(Database<br/>SQLite)]
        Memory[(In-Memory State<br/>Go Maps)]
    end

    B --> DB
    C --> Memory
    L --> Memory
    M --> Memory
```

## Security Architecture

### Task Isolation Model

```mermaid
flowchart TB
    subgraph "Security Boundaries"
        subgraph "Process Isolation"
            PEP[PEP Server Process]
            subgraph "Subprocess 1"
                Code1[Python Code 1]
                IO1[Restricted I/O Path 1]
            end
            subgraph "Subprocess 2"
                Code2[Python Code 2]
                IO2[Restricted I/O Path 2]
            end
        end

        subgraph "File System"
            Base[Base I/O Path<br/>/mnt/orchestrator_data]
            User1[/user1/workflow1/task1]
            User2[/user2/workflow2/task2]
        end

        subgraph "Network"
            JWT[JWT Authentication]
            TLS[TLS Encryption]
            Firewall[Network Isolation]
        end
    end

    PEP --> Code1
    PEP --> Code2
    Code1 --> IO1
    Code2 --> IO2
    IO1 --> User1
    IO2 --> User2
    User1 --> Base
    User2 --> Base
```

### Authentication & Authorization Flow

```mermaid
sequenceDiagram
    participant Client
    participant HTTPServer
    participant Auth as Auth Middleware
    participant Handler as API Handler
    participant DB as Database

    Client->>HTTPServer: HTTP Request + JWT Token
    HTTPServer->>Auth: Validate Token
    Auth->>Auth: Parse Claims
    Auth->>DB: Verify User Exists
    DB->>Auth: User Details
    Auth->>Handler: Authorized Request
    Handler->>DB: Business Logic
    DB->>Handler: Data Response
    Handler->>Client: HTTP Response
```

## Performance Characteristics

### Latency Breakdown (gRPC Mode)

| Component                  | Typical Latency | Notes                          |
| -------------------------- | --------------- | ------------------------------ |
| HTTP Request Processing    | < 1ms           | JWT validation, routing        |
| Workflow Instance Creation | < 5ms           | In-memory state initialization |
| Task Scheduling            | < 1ms           | Dependency resolution          |
| Task Dispatch to Worker    | < 1ms           | Channel communication          |
| gRPC Call to PEP           | 1-5ms           | Network + serialization        |
| Python Subprocess Spawn    | 10-50ms         | Process creation overhead      |
| Python Code Execution      | Variable        | User code dependent            |
| Result Collection          | 1-5ms           | Serialization + network        |
| State Update               | < 1ms           | In-memory operations           |

### Throughput Characteristics

- **Concurrent Workers**: Configurable (default: 10)
- **Task Queue Buffer**: 2x worker pool size
- **Database Connections**: Shared connection pool
- **Memory Usage**: Linear with active workflow instances
- **gRPC Connections**: Connection pooling with PEP

## Deployment Architecture

### Container Deployment

```mermaid
flowchart TB
    subgraph "Deployment Environment"
        subgraph "Orchestrator Container"
            GO[Go Binary]
            CONF[Configuration]
            LOGS[Log Files]
            DB[(SQLite DB)]
        end

        subgraph "PEP Container"
            PYTHON[Python Runtime]
            GRPC[gRPC Server]
            DEPS[Pip Packages]
            WORKSPACE[Task Workspace]
        end

        subgraph "Shared Volumes"
            DATA[Data Volume<br/>/mnt/orchestrator_data]
            CONFIGS[Config Volume<br/>/etc/orchestrator]
        end
    end

    GO --> DB
    GO <-->|gRPC| GRPC
    PYTHON --> WORKSPACE
    WORKSPACE --> DATA
    CONF --> CONFIGS
```

### Environment Configuration

```yaml
# Key Configuration Parameters
http_server_port: 8080
worker_pool_size: 10
python_execution_mode: 'grpc' # or "direct"
python_interpreter: '/usr/bin/python3'
allowed_base_io_path: '/mnt/orchestrator_data'
database_path: './workflows.db'
log_level: 'info'
jwt_secret: 'your-secret-key'
```

## Monitoring & Observability

### Logging Architecture

```mermaid
flowchart LR
    subgraph "Log Sources"
        GO[Go Components]
        PEP[PEP Server]
        PYTHON[Python Tasks]
    end

    subgraph "Log Processing"
        LOGGER[Structured Logger<br/>JSON Format]
        FILES[Log Files]
        STDOUT[Console Output]
    end

    subgraph "Log Aggregation"
        COLLECTOR[Log Collector]
        STORAGE[Log Storage]
        DASHBOARD[Monitoring Dashboard]
    end

    GO --> LOGGER
    PEP --> LOGGER
    PYTHON --> LOGGER
    LOGGER --> FILES
    LOGGER --> STDOUT
    FILES --> COLLECTOR
    COLLECTOR --> STORAGE
    STORAGE --> DASHBOARD
```

### Health Check System

- **HTTP Health Endpoint**: `/health` - Overall system status
- **gRPC Health Service**: PEP server health monitoring
- **Database Health**: Connection and query validation
- **Worker Pool Status**: Active/idle worker monitoring
- **Resource Monitoring**: Memory, CPU usage tracking

## Extension Points

### Agent Hook Interface

**Purpose**: Future extensibility for different execution backends
**Current Implementation**: Simple agent hook
**Potential Extensions**:

- Container-based agents
- Remote agent pools
- Specialized hardware agents (GPU, etc.)
- External service integrations

### Plugin Architecture

```mermaid
flowchart TD
    subgraph "Core System"
        SM[State Manager]
        EC[Execution Coordinator]
    end

    subgraph "Extension Points"
        AH[Agent Hook Interface]
        PLUGINS[Plugin System]
    end

    subgraph "Implementations"
        SIMPLE[Simple Agent]
        DOCKER[Docker Agent]
        K8S[Kubernetes Agent]
        CUSTOM[Custom Agents]
    end

    SM --> AH
    EC --> AH
    AH --> PLUGINS
    PLUGINS --> SIMPLE
    PLUGINS --> DOCKER
    PLUGINS --> K8S
    PLUGINS --> CUSTOM
```

## Future Architecture Considerations

### Scalability Enhancements

1. **Distributed State Manager**: Multi-node coordination
2. **External Task Queue**: Redis/RabbitMQ integration
3. **Horizontal PEP Scaling**: Multiple PEP instances
4. **Database Sharding**: Workflow partitioning
5. **Load Balancer Integration**: Traffic distribution

### High Availability

1. **Leader Election**: Multi-instance coordination
2. **State Persistence**: External state storage
3. **Failover Mechanisms**: Automatic recovery
4. **Circuit Breakers**: Fault tolerance patterns
5. **Backup Strategies**: Data protection

This architecture provides a solid foundation for high-performance workflow orchestration while maintaining flexibility for future enhancements and scaling requirements.
