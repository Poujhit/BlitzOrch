# BlitzOrch `/trigger` Workflow: Go Concurrency & PEP Execution

## Overview

This document focuses on the technical implementation of BlitzOrch's `/trigger` workflow, specifically covering:

- Go concurrency patterns (channels and goroutines)
- Task dispatch to Python Execution Plane (PEP)
- PEP execution mechanics
- Function-level flow and responsibilities

## Core Architecture: Concurrency Model

### Execution Coordinator Worker Pool

The Execution Coordinator uses a worker pool pattern with goroutines and channels:

```go
type Manager struct {
    taskQueue      chan types.TaskExecutionRequest  // Buffered channel for task queue
    workerPoolSize int                              // Number of worker goroutines
    stateManager   StateUpdater                     // Callback interface to State Manager
    pepClient      pep_pb.PythonExecutionServiceClient // gRPC client to PEP
    quit           chan struct{}                    // Signal channel for shutdown
    wg             sync.WaitGroup                   // Wait group for graceful shutdown
}
```

### Worker Pool Initialization

```mermaid
flowchart TD
    A[NewManager Called] --> B[Create Buffered Task Channel]
    B --> C[Connect to PEP via gRPC]
    C --> D[Spawn N Worker Goroutines]
    D --> E[Each Worker Runs worker Function]
    E --> F[Workers Block on taskQueue Channel]

    B --> G[Channel: taskQueue chan TaskExecutionRequest]
    G --> H[Buffer Size: poolSize * 2]
```

**Function Flow:**

```go
// 1. Manager creation with worker pool
func NewManager(poolSize int, stm StateUpdater, pepServiceAddress string) (*Manager, error) {
    ec := &Manager{
        taskQueue:      make(chan types.TaskExecutionRequest, poolSize*2), // Buffered channel
        workerPoolSize: poolSize,
        stateManager:   stm,
        quit:           make(chan struct{}),
    }

    // 2. Start N worker goroutines
    ec.wg.Add(poolSize)
    for i := range poolSize {
        go ec.worker(i + 1) // Each worker is a goroutine
    }
    return ec, nil
}
```

### Channel-Based Task Distribution

```mermaid
flowchart LR
    A[State Manager] --> B[ExecuteTask Method]
    B --> C[taskQueue Channel]
    C --> D[Worker Goroutine 1]
    C --> E[Worker Goroutine 2]
    C --> F[Worker Goroutine N]

    D --> G[PEP gRPC Call]
    E --> H[PEP gRPC Call]
    F --> I[PEP gRPC Call]
```

**Function Implementation:**

```go
// 3. Non-blocking task submission via channel
func (ec *Manager) ExecuteTask(ctx context.Context, req types.TaskExecutionRequest) error {
    select {
    case ec.taskQueue <- req:  // Send to channel (non-blocking if buffer available)
        return nil
    case <-ctx.Done():
        return ctx.Err()
    default:
        return fmt.Errorf("task queue is full, cannot accept new tasks")
    }
}

// 4. Worker goroutine - runs indefinitely
func (ec *Manager) worker(id int) {
    defer ec.wg.Done()

    for {
        select {
        case req := <-ec.taskQueue:  // Block waiting for tasks from channel
            ec.handleTask(ctx, &req)  // Process task

        case <-ec.quit:              // Shutdown signal
            return
        }
    }
}
```

## /trigger Route Flow & Function Responsibilities

### HTTP Handler to State Manager Flow

```mermaid
flowchart TD
    A[HTTP POST /workflows/ID/trigger] --> B[TriggerWorkflow Handler]
    B --> C[Extract workflow_id from URL]
    C --> D[Decode JSON request body]
    D --> E[Extract userID from JWT]
    E --> F[Call StateManager.CreateWorkflowInstance]

    F --> G[StateManager.scheduleAndDispatchTasks]
    G --> H[Check Task Dependencies]
    H --> I[Call ExecutionCoordinator.ExecuteTask]
    I --> J[Send to taskQueue Channel]
    J --> K[Worker Goroutine Picks Up Task]
    K --> L[gRPC Call to PEP]
```

**Detailed Function Flow:**

### 1. HTTP Handler (`TriggerWorkflow`)

```go
func (h *APIHandler) TriggerWorkflow(w http.ResponseWriter, r *http.Request) {
    workflowID := chi.URLParam(r, "workflow_id")        // Extract from URL path

    var req types.TriggerWorkflowRequest
    json.NewDecoder(r.Body).Decode(&req)                // Parse JSON body

    claims, _ := GetUserFromContext(r.Context())         // Get user from JWT
    userID := fmt.Sprintf("%d", claims.UserID)

    // Create workflow instance (blocking call)
    instance, err := h.StateManager.CreateWorkflowInstance(
        r.Context(), workflowID, userID, req.InitialContext)

    // Wait for completion (blocks for up to 10 minutes)
    result, err := h.StateManager.WaitForWorkflowCompletion(
        r.Context(), instance.InstanceID, 600)

    json.NewEncoder(w).Encode(result)                    // Return final result
}
```

### 2. State Manager Instance Creation

```go
func (sm *Manager) CreateWorkflowInstance(ctx context.Context, workflowID, userID string,
    initialContext map[string]string) (*types.WorkflowInstance, error) {

    // Get workflow definition from database
    internalDef, err := sm.workflowMgr.GetInternalWorkflowWithCompressedCode(ctx, workflowID)

    // Generate unique instance ID
    instanceID := fmt.Sprintf("%s-%d", workflowID, time.Now().UnixNano())

    // Create instance object with all tasks in PENDING state
    instance, err := types.NewWorkflowInstance(internalDef, instanceID, userID, initialContext)

    // Store in memory (thread-safe with mutex)
    sm.instancesMu.Lock()
    sm.instances[instanceID] = instance
    sm.instancesMu.Unlock()

    // Trigger initial task scheduling (non-blocking)
    sm.scheduleAndDispatchTasks(ctx, instanceID)

    return instance, nil
}
```

### 3. Task Scheduling Logic

```go
func (sm *Manager) scheduleAndDispatchTasks(ctx context.Context, instanceID string) {
    instance := sm.instances[instanceID]
    instance.Mu.Lock()
    defer instance.Mu.Unlock()

    // Iterate through all tasks
    for taskID, taskDef := range instance.Definition.Tasks {
        taskInstance := instance.Tasks[taskID]

        if taskInstance.Status == types.TaskStatusInstancePending {
            // Check if all dependencies are satisfied
            if sm.dependenciesSatisfied(instance, taskDef) {

                // Resolve input data from dependencies
                resolvedInputs, err := sm.resolveTaskInputsLocked(instance, taskDef)

                // Create execution request
                execRequest := types.TaskExecutionRequest{
                    InstanceID:     instanceID,
                    TaskID:         taskID,
                    PythonCode:     pythonCodeForTask,
                    ResolvedInputs: resolvedInputs,
                }

                // Mark as dispatched before sending
                taskInstance.Status = types.TaskStatusInstanceDispatched

                // Send to Execution Coordinator (non-blocking channel send)
                instance.Mu.Unlock()
                err = sm.execCoordinator.ExecuteTask(ctx, execRequest)
                instance.Mu.Lock()
            }
        }
    }
}
```

## PEP Communication & Execution

### gRPC Communication Flow

```mermaid
flowchart TD
    A[Worker Goroutine] --> B[handlePythonTask Function]
    B --> C[Marshal Inputs to JSON]
    C --> D[Create gRPC Request]
    D --> E[pepClient.ExecuteTask gRPC Call]
    E --> F[PEP Server Receives Request]

    F --> G[Create Task I/O Directory]
    G --> H[Submit to Process Pool]
    H --> I[Python Subprocess Execution]
    I --> J[Execute Python Function]
    J --> K[Capture Output/Errors]
    K --> L[Return gRPC Response]

    L --> M[Worker Updates State Manager]
    M --> N[Store Output in DataStore]
    N --> O[Trigger Next Scheduling Cycle]
```

### Worker Task Processing

```go
func (ec *Manager) handlePythonTask(ctx context.Context, req *types.TaskExecutionRequest) {
    // 1. Prepare gRPC request
    resolvedInputsJSON, err := json.Marshal(req.ResolvedInputs)

    // 2. Create path for task I/O isolation
    allowedIOPath := fmt.Sprintf("%s/%s/%s", req.UserID, req.WorkflowID, req.TaskID)

    // 3. Build gRPC request
    pepRequest := &pep_pb.ExecutePythonTaskRequest{
        TaskId:                req.TaskID,
        InstanceId:            req.InstanceID,
        FunctionName:          req.FunctionName,
        PythonCode:            req.PythonCode,
        ResolvedInputsJsonStr: string(resolvedInputsJSON),
        AllowedIoPath:         allowedIOPath,
    }

    // 4. Make gRPC call to PEP (blocking call)
    pepResponse, err := ec.pepClient.ExecuteTask(ctx, pepRequest)

    // 5. Process response and update state
    switch pepResponse.Status {
    case pep_pb.Status_COMPLETED:
        var outputMap map[string]any
        json.Unmarshal([]byte(pepResponse.OutputJsonStr), &outputMap)
        ec.stateManager.UpdateTaskStatus(ctx, req.InstanceID, req.TaskID,
            types.TaskStatusInstanceCompleted, "Task completed successfully", outputMap)

    case pep_pb.Status_FAILED:
        ec.stateManager.UpdateTaskStatus(ctx, req.InstanceID, req.TaskID,
            types.TaskStatusInstanceFailed, pepResponse.ErrorMessage, nil)
    }
}
```

## Python Execution Plane (PEP) Internals

### PEP Server Architecture

```mermaid
flowchart TD
    A[gRPC Server] --> B[PythonExecutionServiceImpl]
    B --> C[ExecuteTask Method]
    C --> D[Create Task I/O Path]
    D --> E[Submit to ProcessPoolExecutor]

    E --> F[Python Subprocess 1]
    E --> G[Python Subprocess 2]
    E --> H[Python Subprocess N]

    F --> I[_execute_code_in_subprocess]
    G --> I
    H --> I

    I --> J[Load Python Code]
    J --> K[Execute Function]
    K --> L[Capture stdout/stderr]
    L --> M[Return Results]
```

### PEP Task Execution Process

```python
# PEP Server - ExecuteTask gRPC handler
async def ExecuteTask(self, request, context):
    task_id = request.task_id

    # 1. Create isolated I/O directory for task
    task_io_path = _get_task_io_path(ALLOWED_BASE_IO_PATH,
                                     request.user_id,
                                     request.workflow_id,
                                     task_id)

    # 2. Submit to process pool (async execution)
    loop = asyncio.get_running_loop()
    output_json_str, error_msg, stdout_log, stderr_log, status_enum = await loop.run_in_executor(
        process_pool,                           # ProcessPoolExecutor
        _execute_code_in_subprocess,            # Function to run
        request.python_code,                    # Python code string
        request.function_name,                  # Function name to call
        request.resolved_inputs_json_str,       # Input parameters as JSON
        task_io_path,                          # Allowed I/O path
        timeout                                # Execution timeout
    )

    # 3. Return gRPC response
    return pep_pb2.ExecutePythonTaskResponse(
        task_id=task_id,
        instance_id=request.instance_id,
        status=status_enum,
        output_json_str=output_json_str,
        error_message=error_msg
    )
```

### Subprocess Execution Isolation

```python
def _execute_code_in_subprocess(python_code, function_name, inputs_json_str,
                                task_io_path, timeout):
    # 1. Parse inputs from JSON
    inputs = json.loads(inputs_json_str)

    # 2. Create isolated working directory
    os.makedirs(task_io_path, exist_ok=True)
    os.chdir(task_io_path)

    # 3. Execute Python code in isolated namespace
    namespace = {}
    exec(python_code, namespace)          # Load function definition

    # 4. Call the specific function
    if function_name in namespace:
        result = namespace[function_name](**inputs)
        output_json = json.dumps(result)
        return output_json, None, "", "", pep_pb2.Status.COMPLETED
    else:
        return None, f"Function {function_name} not found", "", "", pep_pb2.Status.FAILED
```

## State Manager Callback & Scheduling Loop

### Task Status Updates & Continuation

```mermaid
flowchart TD
    A[PEP Returns Result] --> B[Worker Calls UpdateTaskStatus]
    B --> C[State Manager Updates Task Instance]
    C --> D[Store Output in DataStore]
    D --> E[Check if More Tasks Ready]
    E --> F{Dependencies Satisfied?}
    F -->|Yes| G[scheduleAndDispatchTasks Again]
    F -->|No| H[Wait for More Completions]
    G --> I[New Tasks Sent to Channel]
    I --> J[Workers Pick Up New Tasks]

    C --> K{All Tasks Complete?}
    K -->|Yes| L[Mark Workflow COMPLETED]
    K -->|No| M[Continue Execution]
```

### Completion Detection & Response

```go
func (sm *Manager) UpdateTaskStatus(ctx context.Context, instanceID, taskID string,
    newStatus types.TaskInstanceStatus, message string, output interface{}) error {

    instance := sm.instances[instanceID]
    instance.Mu.Lock()

    // Update task status
    taskInstance := instance.Tasks[taskID]
    taskInstance.Status = newStatus

    if newStatus == types.TaskStatusInstanceCompleted && output != nil {
        instance.DataStore[taskID] = output  // Store for data dependencies
    }

    // Check if workflow is complete
    sm.checkWorkflowCompletionLocked(instance)

    shouldSchedule := (newStatus == types.TaskStatusInstanceCompleted)
    instance.Mu.Unlock()

    // Schedule next tasks if this one completed successfully
    if shouldSchedule && instance.Status != types.InstanceStatusCompleted {
        sm.scheduleAndDispatchTasks(ctx, instanceID)  // Recursive scheduling
    }

    return nil
}
```

### Waiting for Completion (Blocking)

```go
func (sm *Manager) WaitForWorkflowCompletion(ctx context.Context, instanceID string,
    timeoutSeconds int) (*types.ExecuteWorkflowResponse, error) {

    ticker := time.NewTicker(10 * time.Millisecond)  // Poll every 10ms
    defer ticker.Stop()

    for {
        select {
        case <-ticker.C:
            instance := sm.instances[instanceID]
            instance.Mu.RLock()
            status := instance.Status
            instance.Mu.RUnlock()

            // Check for terminal states
            if status == types.InstanceStatusCompleted || status == types.InstanceStatusFailed {
                // Collect all results and return
                return sm.buildExecuteWorkflowResponse(instance), nil
            }

        case <-time.After(timeout):
            return nil, fmt.Errorf("timeout waiting for workflow completion")
        }
    }
}
```

## Summary: Complete Flow

1. **HTTP Request** → `TriggerWorkflow` handler extracts parameters
2. **State Manager** → Creates instance, calls `scheduleAndDispatchTasks`
3. **Task Scheduling** → Checks dependencies, creates `TaskExecutionRequest`
4. **Channel Send** → Non-blocking send to `taskQueue` channel
5. **Worker Goroutine** → Blocks on channel, receives task
6. **gRPC Call** → Worker calls PEP via `pepClient.ExecuteTask`
7. **PEP Processing** → Async subprocess execution with isolation
8. **Result Return** → gRPC response back to worker
9. **State Update** → Worker calls `UpdateTaskStatus` callback
10. **Recursive Scheduling** → State Manager schedules next ready tasks
11. **Completion Polling** → `WaitForWorkflowCompletion` polls until done
12. **HTTP Response** → Final results returned to client

This architecture provides **concurrent task execution**, **fault isolation**, and **efficient resource utilization** through Go's concurrency primitives and Python's process isolation.
