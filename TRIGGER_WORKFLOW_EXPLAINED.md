# BlitzOrch `/trigger` Workflow Documentation

## Overview

BlitzOrch is a workflow orchestration system that executes complex workflows composed of Python tasks. The `/trigger` endpoint is the core mechanism for initiating workflow execution. This document provides a comprehensive explanation of how the trigger workflow operates, including detailed diagrams and flow descriptions.

## Architecture Components

The BlitzOrch system consists of several key components:

- **Frontend (React/TypeScript)**: User interface for workflow management
- **API Layer (Go)**: HTTP REST API handlers
- **State Manager**: Manages workflow instances and task states
- **Execution Coordinator**: Coordinates task execution across workers
- **Python Execution Plane (PEP)**: Isolated Python runtime for task execution
- **Workflow Manager**: Manages workflow definitions and storage

## High-Level System Architecture

```mermaid
graph TB
    subgraph "Frontend Layer"
        UI[React UI]
        API_CLIENT[API Client]
    end

    subgraph "API Layer"
        HTTP_SERVER[HTTP Server]
        HANDLERS[API Handlers]
        AUTH[JWT Middleware]
    end

    subgraph "Core Services"
        STATE_MGR[State Manager]
        EXEC_COORD[Execution Coordinator]
        WORKFLOW_MGR[Workflow Manager]
        DEP_MGR[Dependency Manager]
    end

    subgraph "Python Execution Plane"
        PEP_SERVER[PEP gRPC Server]
        PYTHON_WORKERS[Python Workers]
        SUBPROCESS_POOL[Subprocess Pool]
    end

    subgraph "Storage"
        WORKFLOW_DB[(Workflow Database)]
        INSTANCE_STORE[In-Memory Instances]
    end

    UI --> API_CLIENT
    API_CLIENT --> HTTP_SERVER
    HTTP_SERVER --> AUTH
    AUTH --> HANDLERS
    HANDLERS --> STATE_MGR
    HANDLERS --> WORKFLOW_MGR
    STATE_MGR --> EXEC_COORD
    EXEC_COORD --> PEP_SERVER
    PEP_SERVER --> PYTHON_WORKERS
    PYTHON_WORKERS --> SUBPROCESS_POOL
    WORKFLOW_MGR --> WORKFLOW_DB
    STATE_MGR --> INSTANCE_STORE
```

## Component Interaction Flow Diagrams

### Complete Trigger Workflow Component Flow

```mermaid
flowchart TD
    A[🖥️ Frontend Client] -->|1. POST /workflows/ID/trigger| B[🌐 HTTP API Server]
    B -->|2. Validate JWT| C[🔐 JWT Middleware]
    C -->|3. Extract User Claims| D[📋 API Handler]

    D -->|4. CreateWorkflowInstance| E[📊 State Manager]
    E -->|5. GetWorkflowDefinition| F[📚 Workflow Manager]
    F -->|6. Query Definition| G[💾 Database]
    G -->|7. Return Definition| F
    F -->|8. Internal Definition| E

    E -->|9. Generate Instance| H[📋 Workflow Instance]
    H -->|10. Store Instance| I[🗂️ In-Memory Store]
    E -->|11. scheduleAndDispatchTasks| J[⚙️ Task Scheduler]

    J -->|12. Ready Tasks| K[🔄 Execution Coordinator]
    K -->|13. Worker Pool| L[👷 EC Workers]
    L -->|14. gRPC ExecuteTask| M[🐍 Python Execution Plane]

    M -->|15. Subprocess Pool| N[🔧 Python Subprocess]
    N -->|16. Execute Function| O[💻 Python Runtime]
    O -->|17. Task Results| N
    N -->|18. Results| M
    M -->|19. gRPC Response| L

    L -->|20. UpdateTaskStatus| E
    E -->|21. Store Output| P[📦 Data Store]
    E -->|22. Check Completion| Q{All Tasks Done?}
    Q -->|No| J
    Q -->|Yes| R[✅ Workflow Complete]

    R -->|23. Final Response| D
    D -->|24. JSON Response| A

    style A fill:#e1f5fe
    style B fill:#f3e5f5
    style E fill:#e8f5e8
    style K fill:#fff3e0
    style M fill:#fce4ec
    style O fill:#e0f2f1
```

### Data Flow Architecture

```mermaid
flowchart LR
    subgraph "Input Data Flow"
        A[User Input] -->|initial_context| B[Request Body]
        C[JWT Token] -->|user_id| D[Authentication Data]
        E[URL Path] -->|workflow_id| F[Route Parameters]
    end

    subgraph "Processing Data Flow"
        B --> G[State Manager]
        D --> G
        F --> G
        G -->|Workflow Definition| H[Workflow Manager]
        H -->|Tasks + Code| I[Task Instances]
        I -->|Execution Requests| J[Execution Coordinator]
        J -->|Python Code + Inputs| K[Python Execution Plane]
    end

    subgraph "Output Data Flow"
        K -->|Task Results| L[Task Outputs]
        L -->|Aggregated| M[Data Store]
        M -->|Complete Results| N[Workflow Response]
        N -->|JSON| O[HTTP Response]
    end

    subgraph "State Data Flow"
        P[Workflow Instance] -->|Status Updates| Q[Event Log]
        R[Task Instances] -->|State Changes| P
        S[Execution Timeline] -->|Events| Q
    end

    style A fill:#bbdefb
    style G fill:#c8e6c9
    style J fill:#ffcc80
    style K fill:#f8bbd9
    style M fill:#d1c4e9
```

### Component Communication Patterns

```mermaid
flowchart TD
    subgraph "Synchronous Communication"
        A[API Handler] -.->|HTTP Request/Response| B[Client]
        A -->|Direct Method Calls| C[State Manager]
        C -->|Direct Method Calls| D[Workflow Manager]
        D -->|SQL Queries| E[Database]
    end

    subgraph "Asynchronous Communication"
        F[State Manager] -->|Task Queue| G[Execution Coordinator]
        G -->|Worker Pool| H[EC Workers]
        H -->|gRPC Async| I[Python Execution Plane]
        I -->|Process Pool| J[Python Subprocesses]
    end

    subgraph "Callback Communication"
        H -.->|Status Updates| C
        C -.->|Completion Events| K[Event System]
        K -.->|Notifications| L[Monitoring]
    end

    subgraph "Data Store Communication"
        C <-->|Read/Write| M[Instance Store]
        D <-->|Read/Write| E
        C <-->|Read/Write| N[Data Store]
    end

    style A fill:#e3f2fd
    style F fill:#e8f5e8
    style H fill:#fff8e1
    style I fill:#fce4ec
    style C fill:#f1f8e9
```

### Task Execution Flow Between Components

```mermaid
flowchart TB
    A[🎯 Task Ready for Execution] --> B[📋 State Manager]

    B --> C{Dependency Check}
    C -->|❌ Not Ready| D[⏸️ Keep in PENDING]
    C -->|✅ Ready| E[🔄 Mark as READY]

    E --> F[🔍 Resolve Inputs]
    F --> G[📦 Create Execution Request]
    G --> H[📤 Send to Execution Coordinator]

    H --> I[👷 EC Worker Pool]
    I --> J[🏭 Worker Assignment]
    J --> K[📡 gRPC Call to PEP]

    K --> L[🐍 Python Execution Plane]
    L --> M[📁 Create Task Directory]
    M --> N[🔧 Subprocess Execution]

    N --> O[💻 Python Function Call]
    O --> P{Execution Result}
    P -->|✅ Success| Q[📊 Capture Output]
    P -->|❌ Error| R[🚨 Capture Error]
    P -->|⏰ Timeout| S[⏰ Timeout Error]

    Q --> T[📡 Return Success to EC]
    R --> U[📡 Return Error to EC]
    S --> V[📡 Return Timeout to EC]

    T --> W[📋 Update State Manager: COMPLETED]
    U --> X[📋 Update State Manager: FAILED]
    V --> Y[📋 Update State Manager: TIMEOUT]

    W --> Z[📦 Store Output in DataStore]
    X --> AA[📝 Log Error Message]
    Y --> BB[📝 Log Timeout Message]

    Z --> CC[🔄 Trigger Next Task Scheduling]
    AA --> CC
    BB --> CC

    CC --> DD{More Tasks?}
    DD -->|Yes| A
    DD -->|No| EE[🏁 Workflow Complete]

    style A fill:#e8f5e8
    style L fill:#fce4ec
    style O fill:#e0f2f1
    style W fill:#c8e6c9
    style X fill:#ffcdd2
    style Y fill:#fff3e0
```

### Deployment Architecture Flow

```mermaid
flowchart TB
    subgraph "Frontend Tier"
        A[React App] -->|HTTP/HTTPS| B[Load Balancer]
    end

    subgraph "API Tier"
        B --> C[API Server Instance 1]
        B --> D[API Server Instance 2]
        C --> E[JWT Middleware]
        D --> F[JWT Middleware]
        E --> G[Handler Layer]
        F --> H[Handler Layer]
    end

    subgraph "Business Logic Tier"
        G --> I[State Manager]
        H --> I
        I --> J[Workflow Manager]
        I --> K[Execution Coordinator]
        K --> L[Worker Pool]
    end

    subgraph "Execution Tier"
        L -->|gRPC| M[PEP Service 1]
        L -->|gRPC| N[PEP Service 2]
        M --> O[Python Process Pool 1]
        N --> P[Python Process Pool 2]
    end

    subgraph "Data Tier"
        J -->|SQL| Q[Workflow Database]
        I -->|Memory| R[Instance Cache]
        I -->|Memory| S[Data Store Cache]
    end

    subgraph "Infrastructure"
        T[Container Orchestrator]
        U[Service Discovery]
        V[Configuration Management]
        W[Monitoring & Logging]
    end

    style A fill:#e1f5fe
    style C fill:#f3e5f5
    style I fill:#e8f5e8
    style M fill:#fce4ec
    style Q fill:#fff3e0
```

### Comprehensive System Interaction Flow

```mermaid
flowchart TB
    subgraph "Client Layer"
        CLI[🖥️ User Interface]
        API_CLI[📱 API Client]
    end

    subgraph "Gateway Layer"
        LB[⚖️ Load Balancer]
        CORS[🔗 CORS Handler]
    end

    subgraph "Security Layer"
        JWT[🔐 JWT Validator]
        AUTH[👤 User Context]
    end

    subgraph "API Layer"
        ROUTER[🗺️ HTTP Router]
        HANDLER[📋 Trigger Handler]
        VALIDATOR[✅ Input Validator]
    end

    subgraph "Core Orchestration"
        SM[📊 State Manager]
        WM[📚 Workflow Manager]
        SCHEDULER[⚙️ Task Scheduler]
        INSTANCE[📋 Workflow Instance]
    end

    subgraph "Execution Layer"
        EC[🔄 Execution Coordinator]
        WORKER_POOL[👷 Worker Pool]
        TASK_QUEUE[📤 Task Queue]
    end

    subgraph "Runtime Environment"
        PEP[🐍 Python Execution Plane]
        PROC_POOL[🔧 Process Pool]
        SUBPROCESS[💻 Python Subprocess]
        SANDBOX[🏖️ Execution Sandbox]
    end

    subgraph "Data Management"
        DB[(💾 Workflow Database)]
        INSTANCE_STORE[🗂️ Instance Store]
        DATA_STORE[📦 Output Data Store]
        EVENT_LOG[📝 Event Logger]
    end

    subgraph "Monitoring & Control"
        METRICS[📊 Metrics Collector]
        LOGGER[📋 System Logger]
        HEALTH[💓 Health Monitor]
    end

    %% Request Flow
    CLI -->|1. Trigger Request| API_CLI
    API_CLI -->|2. HTTP POST| LB
    LB -->|3. Route| CORS
    CORS -->|4. Validate Origin| JWT
    JWT -->|5. Validate Token| AUTH
    AUTH -->|6. Extract User| ROUTER
    ROUTER -->|7. Route to Handler| HANDLER
    HANDLER -->|8. Validate Input| VALIDATOR

    %% Core Processing
    VALIDATOR -->|9. Create Instance| SM
    SM -->|10. Get Definition| WM
    WM -->|11. Query DB| DB
    DB -->|12. Return Definition| WM
    WM -->|13. Workflow Data| SM
    SM -->|14. Create Instance| INSTANCE
    INSTANCE -->|15. Store| INSTANCE_STORE
    SM -->|16. Schedule Tasks| SCHEDULER

    %% Task Execution
    SCHEDULER -->|17. Ready Tasks| EC
    EC -->|18. Queue Task| TASK_QUEUE
    TASK_QUEUE -->|19. Assign Worker| WORKER_POOL
    WORKER_POOL -->|20. Execute Task| PEP
    PEP -->|21. Subprocess| PROC_POOL
    PROC_POOL -->|22. Run Code| SUBPROCESS
    SUBPROCESS -->|23. Execute in| SANDBOX

    %% Result Processing
    SANDBOX -->|24. Results| SUBPROCESS
    SUBPROCESS -->|25. Output| PROC_POOL
    PROC_POOL -->|26. Response| PEP
    PEP -->|27. Task Result| WORKER_POOL
    WORKER_POOL -->|28. Update Status| SM
    SM -->|29. Store Output| DATA_STORE
    SM -->|30. Log Event| EVENT_LOG
    SM -->|31. Check Complete| SCHEDULER

    %% Response Flow
    SCHEDULER -->|32. Final Status| SM
    SM -->|33. Workflow Result| HANDLER
    HANDLER -->|34. JSON Response| API_CLI
    API_CLI -->|35. Display Result| CLI

    %% Monitoring
    SM -.->|Status Updates| METRICS
    EC -.->|Performance Data| METRICS
    PEP -.->|Execution Metrics| METRICS
    HANDLER -.->|Request Logs| LOGGER
    PEP -.->|Health Status| HEALTH

    %% Styling
    style CLI fill:#e1f5fe
    style SM fill:#e8f5e8
    style EC fill:#fff3e0
    style PEP fill:#fce4ec
    style DB fill:#f3e5f5
    style METRICS fill:#e0f2f1
    style SANDBOX fill:#ffebee
```

## Trigger Workflow Detailed Flow

### Phase 1: Request Initiation

```mermaid
sequenceDiagram
    participant Client
    participant Frontend
    participant APIServer
    participant JWTMiddleware
    participant TriggerHandler

    Client->>Frontend: Clicks "Run Workflow"
    Frontend->>APIServer: POST /workflows/{id}/trigger
    Note over Frontend,APIServer: Headers: Authorization: Bearer <JWT>
    Note over Frontend,APIServer: Body: { "initial_context": {...} }

    APIServer->>JWTMiddleware: Validate JWT Token
    JWTMiddleware-->>APIServer: Extract User Claims
    APIServer->>TriggerHandler: Route to TriggerWorkflow()

    TriggerHandler->>TriggerHandler: Parse workflow_id from URL
    TriggerHandler->>TriggerHandler: Decode request body
    TriggerHandler->>TriggerHandler: Extract userID from JWT claims
```

### Phase 2: Workflow Instance Creation

```mermaid
sequenceDiagram
    participant TriggerHandler
    participant StateManager
    participant WorkflowManager
    participant Database

    TriggerHandler->>StateManager: CreateWorkflowInstance(workflowID, userID, initialContext)

    StateManager->>WorkflowManager: GetInternalWorkflowWithCompressedCode(workflowID)
    WorkflowManager->>Database: SELECT workflow definition
    Database-->>WorkflowManager: Workflow definition with compressed Python code
    WorkflowManager-->>StateManager: Internal workflow definition

    StateManager->>StateManager: Generate unique instanceID
    Note over StateManager: instanceID = workflowID-timestamp

    StateManager->>StateManager: Create WorkflowInstance object
    Note over StateManager: Status = QUEUED<br/>Initialize task instances<br/>Set up data stores

    StateManager->>StateManager: Store instance in memory map
    StateManager->>StateManager: scheduleAndDispatchTasks(instanceID)
```

### Phase 3: Task Scheduling and Dispatch

```mermaid
flowchart TD
    A[scheduleAndDispatchTasks] --> B{Instance Status Check}
    B -->|COMPLETED/FAILED| C[Stop - Terminal State]
    B -->|QUEUED/RUNNING| D[Iterate Through Tasks]

    D --> E{Task Status?}
    E -->|PENDING| F{Dependencies Met?}
    F -->|No| G[Stay PENDING]
    F -->|Yes| H[Mark as READY]

    H --> I[Resolve Task Inputs]
    I --> J{Input Resolution OK?}
    J -->|No| K[Mark as FAILED]
    J -->|Yes| L[Decompress Python Code]

    L --> M{Code Decompression OK?}
    M -->|No| N[Mark as FAILED]
    M -->|Yes| O[Create TaskExecutionRequest]

    O --> P[Mark as DISPATCHED]
    P --> Q[Send to Execution Coordinator]
    Q --> R{EC Call Success?}
    R -->|No| S[Revert to PENDING]
    R -->|Yes| T[Update Instance to RUNNING]

    E -->|READY/DISPATCHED/RUNNING| U[Skip - Already Processed]
    E -->|COMPLETED/FAILED| V[Skip - Terminal]

    T --> W[Check Workflow Completion]
    K --> W
    N --> W
    G --> W
    U --> W
    V --> W
    S --> W
```

### Phase 4: Task Execution in Python Execution Plane

```mermaid
sequenceDiagram
    participant EC as Execution Coordinator
    participant Worker as EC Worker
    participant PEP as Python Execution Plane
    participant Subprocess as Python Subprocess
    participant StateManager

    EC->>Worker: Receive TaskExecutionRequest
    Worker->>StateManager: UpdateTaskStatus(RUNNING)

    Worker->>PEP: gRPC ExecuteTask()
    Note over Worker,PEP: TaskID, Python Code, Inputs,<br/>Global Packages, IO Path

    PEP->>PEP: Create isolated task directory
    PEP->>Subprocess: Execute in subprocess pool

    Subprocess->>Subprocess: Load function from code
    Subprocess->>Subprocess: Call function with inputs
    Subprocess->>Subprocess: Capture outputs/errors

    Subprocess-->>PEP: Return results
    PEP-->>Worker: gRPC Response
    Note over PEP,Worker: Status: COMPLETED/FAILED<br/>Output JSON, Error Messages

    Worker->>StateManager: UpdateTaskStatus(COMPLETED/FAILED, output)
    StateManager->>StateManager: Store output in DataStore
    StateManager->>StateManager: scheduleAndDispatchTasks()
```

### Phase 5: Workflow Completion and Response

```mermaid
sequenceDiagram
    participant StateManager
    participant TriggerHandler
    participant Client

    Note over StateManager: All tasks completed
    StateManager->>StateManager: checkWorkflowCompletionLocked()
    StateManager->>StateManager: Set instance status to COMPLETED/FAILED

    TriggerHandler->>StateManager: WaitForWorkflowCompletion(instanceID, 600s)

    loop Every 10ms
        StateManager->>StateManager: Check instance status
        StateManager-->>TriggerHandler: Status update
    end

    StateManager-->>TriggerHandler: ExecuteWorkflowResponse
    Note over StateManager,TriggerHandler: Instance details, task outputs,<br/>execution time, status

    TriggerHandler->>Client: HTTP Response
    Note over TriggerHandler,Client: 200 OK (success) or<br/>422 Unprocessable Entity (workflow failed)
```

## Data Structures and Flow

### WorkflowInstance Structure

```go
type WorkflowInstance struct {
    InstanceID     string                   // Unique execution identifier
    WorkflowID     string                   // Reference to workflow definition
    UserID         string                   // User who triggered the workflow
    Status         WorkflowInstanceStatus   // PENDING/QUEUED/RUNNING/COMPLETED/FAILED
    Tasks          map[string]*TaskInstance // Runtime task states
    InitialContext map[string]string        // User-provided initial inputs
    DataStore      map[string]interface{}   // Task outputs for data dependencies
    Definition     *Workflow                // Workflow definition with compressed code
    CreatedAt      time.Time
    UpdatedAt      time.Time
    CompletedAt    *time.Time
    ErrorMessage   string
    EventLog       []string                 // Detailed execution log
    Mu             sync.RWMutex             // Thread-safe access
}
```

### TaskInstance Structure

```go
type TaskInstance struct {
    TaskID         string                 // Unique task identifier
    InstanceID     string                 // Parent workflow instance
    Status         TaskInstanceStatus     // PENDING/READY/DISPATCHED/RUNNING/COMPLETED/FAILED
    FunctionName   string                 // Python function to execute
    PythonCode     CompressedString       // Compressed Python code
    ResolvedInputs map[string]interface{} // Resolved task inputs
    Output         interface{}            // Task execution output
    RetryCount     int
    StartedAt      *time.Time
    CompletedAt    *time.Time
    ErrorMessage   string
    ExecutionNode  string
}
```

## State Transitions

### Workflow Instance States

```mermaid
stateDiagram-v2
    [*] --> PENDING: Create Instance
    PENDING --> QUEUED: Store in State Manager
    QUEUED --> RUNNING: First Task Dispatched
    RUNNING --> COMPLETED: All Tasks Successful
    RUNNING --> FAILED: Any Task Failed
    COMPLETED --> [*]
    FAILED --> [*]
    QUEUED --> FAILED: Creation Error
```

### Task Instance States

```mermaid
stateDiagram-v2
    [*] --> PENDING: Task Created
    PENDING --> READY: Dependencies Satisfied
    READY --> DISPATCHED: Sent to Execution Coordinator
    DISPATCHED --> RUNNING: Execution Started in PEP
    RUNNING --> COMPLETED: Successful Execution
    RUNNING --> FAILED: Execution Error
    RUNNING --> TIMEOUT: Execution Timeout
    DISPATCHED --> PENDING: Dispatch Failed (Retry)
    COMPLETED --> [*]
    FAILED --> [*]
    TIMEOUT --> [*]
```

## Dependency Resolution

Tasks can have data dependencies on outputs from other tasks. The dependency resolution process:

1. **Initial Inputs**: User-provided `initial_context` values
2. **Static Inputs**: Task definition `initial_inputs`
3. **Data Dependencies**: Outputs from prerequisite tasks via `data_dependencies` mapping

```mermaid
graph LR
    subgraph "Task Input Resolution"
        A[initial_context] --> D[Resolved Inputs]
        B[initial_inputs] --> D
        C[data_dependencies] --> D
    end

    subgraph "Data Dependency Check"
        E[Source Task ID] --> F{Task Completed?}
        F -->|Yes| G[Get Output from DataStore]
        F -->|No| H[Block Task Execution]
        G --> D
    end
```

## Error Handling and Recovery

### Task-Level Errors

1. **Input Resolution Failures**: Task marked as FAILED, workflow continues with other tasks
2. **Code Decompression Errors**: Task marked as FAILED
3. **Execution Errors**: Reported by PEP, task marked as FAILED
4. **Timeout Errors**: Task marked as TIMEOUT after configured duration

### Workflow-Level Errors

1. **Definition Not Found**: HTTP 404 returned immediately
2. **Instance Creation Failure**: HTTP 500 returned
3. **Task Failures**: Workflow marked as FAILED, but waits for completion
4. **Execution Timeout**: 10-minute timeout for complete workflow execution

### Retry Mechanisms

- **Dispatch Failures**: Tasks reverted to PENDING for retry in next scheduling cycle
- **Execution Failures**: Currently no automatic retry (future enhancement)

## Security Considerations

### Authentication and Authorization

- JWT-based authentication required for all `/trigger` requests
- User ID extracted from JWT token, cannot be overridden
- Workflow access control (future: user-specific workflows)

### Code Execution Security

- **Isolated Execution**: Each task runs in separate subprocess
- **Sandboxed I/O**: Restricted file system access via `allowed_io_path`
- **Resource Limits**: Process pool limits concurrent executions
- **Timeout Protection**: Tasks terminated after timeout period

### Path Traversal Protection

```
allowed_io_path = /mnt/orchestrator_data/{userID}/{workflowID}/{taskID}
```

## Performance Characteristics

### Concurrency Model

- **Worker Pool**: Configurable number of execution coordinator workers
- **Subprocess Pool**: Python tasks execute in process pool for isolation
- **Non-blocking**: State manager uses goroutines and channels
- **Thread-safe**: Workflow instances protected with RWMutex

### Scalability Considerations

- **In-Memory State**: Current implementation stores instances in memory
- **Database Workflows**: Workflow definitions persist in database
- **gRPC Communication**: Efficient binary protocol to Python execution plane
- **Horizontal Scaling**: Future enhancement for distributed execution

## API Specification

### Trigger Workflow Endpoint

```http
POST /workflows/{workflow_id}/trigger
Authorization: Bearer <JWT_TOKEN>
Content-Type: application/json

{
  "initial_context": {
    "key1": "value1",
    "key2": "value2"
  }
}
```

### Response Format

```json
{
  "instance_id": "workflow-123-1699123456789",
  "workflow_id": "workflow-123",
  "success": true,
  "status": "COMPLETED",
  "task_outputs": {
    "task1": { "result": "output1" },
    "task2": { "result": "output2" }
  },
  "task_statuses": {
    "task1": {
      "status": "COMPLETED",
      "message": "",
      "outputs": { "result": "output1" },
      "start_time_unix": 1699123456,
      "end_time_unix": 1699123460
    }
  },
  "error_message": "",
  "execution_time_seconds": 45,
  "historical_log": "UserID: user123\nEvents:\n2023-11-04T10:30:56Z: Instance created.\n..."
}
```

## Monitoring and Observability

### Logging

- **Structured Logging**: JSON-formatted logs with context
- **Event Timeline**: Detailed event log per workflow instance
- **Performance Metrics**: Execution times, task durations
- **Error Tracking**: Comprehensive error messages and stack traces

### Status Endpoints

```http
GET /instances/{instance_id}/status
```

Returns current status of running workflow instance.

## Future Enhancements

1. **Persistent State**: Database-backed workflow instance storage
2. **Distributed Execution**: Multi-node task distribution
3. **Advanced Scheduling**: Priority queues, resource constraints
4. **Retry Policies**: Configurable retry strategies per task
5. **Workflow Versioning**: Support for workflow definition versions
6. **Real-time Updates**: WebSocket-based status streaming
7. **Metrics Dashboard**: Workflow execution analytics and monitoring

## Troubleshooting Guide

### Common Issues

1. **"Workflow definition not found"**: Check workflow ID exists in database
2. **"Authentication error"**: Verify JWT token is valid and not expired
3. **"Task timeout"**: Increase timeout settings or optimize task code
4. **"Dependency resolution failed"**: Verify data dependency task IDs are correct
5. **"PEP connection failed"**: Check Python Execution Plane service status

### Debug Steps

1. Check API server logs for detailed error messages
2. Verify workflow definition structure and task dependencies
3. Test individual tasks with minimal inputs
4. Monitor PEP service health via `/pep/status` endpoint
5. Review workflow instance event log for execution timeline

---

_This documentation provides a comprehensive understanding of the BlitzOrch `/trigger` workflow system. For additional technical details, refer to the source code and API documentation._
