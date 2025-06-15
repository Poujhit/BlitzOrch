# Direct Subprocess Execution - Architecture

## Overview

The Direct Subprocess execution mode is the simplest execution implementation in BlitzOrch. Each Python task is executed in a completely isolated subprocess, providing maximum fault isolation at the cost of higher latency due to process startup overhead.

## System Architecture

```mermaid
graph TB
    subgraph "Orchestrator Server"
        API[HTTP API Handler]
        STM[State Manager]
        EC[Execution Coordinator]
        DE[Direct Executor]
    end

    subgraph "Task Execution"
        SP1[Python Subprocess 1]
        SP2[Python Subprocess 2]
        SP3[Python Subprocess N]
    end

    subgraph "File System"
        FS[Task I/O Directory]
        RS[Runner Script]
    end

    API --> STM
    STM --> EC
    EC --> DE
    DE --> SP1
    DE --> SP2
    DE --> SP3
    DE --> FS
    DE --> RS
    SP1 --> FS
    SP2 --> FS
    SP3 --> FS
```

## Component Details

### Direct Executor (`PythonExecutor`)

- **Location**: `internal/core/execution_coordinator/direct_python_executor.go`
- **Responsibility**: Manages Python subprocess execution and resource limits
- **Key Features**:
  - Process isolation and resource limits
  - Task I/O directory management
  - Timeout handling
  - Error capture and reporting

### Runner Script (`runner.py`)

- **Location**: `internal/core/execution_coordinator/runner.py`
- **Responsibility**: Executes user code in a sandboxed Python environment
- **Key Features**:
  - JSON input/output serialization
  - Exception handling and traceback capture
  - File system access restrictions
  - Dependency management

## Execution Flow

```mermaid
sequenceDiagram
    participant API as HTTP API
    participant STM as State Manager
    participant EC as Execution Coordinator
    participant DE as Direct Executor
    participant SP as Python Subprocess
    participant FS as File System

    API->>STM: Submit Task
    STM->>EC: Execute Task
    EC->>DE: Execute Python Task

    DE->>FS: Create Task I/O Directory
    DE->>FS: Write Input JSON
    DE->>SP: Start Python Process
    SP->>FS: Read Input JSON
    SP->>SP: Execute User Code
    SP->>FS: Write Output JSON
    SP->>DE: Exit with Status Code
    DE->>FS: Read Output JSON
    DE->>EC: Return Result
    EC->>STM: Update Task Status
    STM->>API: Return Response
```

## Process Lifecycle

### 1. Task Submission

- HTTP API receives task execution request
- State Manager validates and queues task
- Execution Coordinator assigns task to Direct Executor

### 2. Subprocess Preparation

- Create isolated task I/O directory: `{baseIOPath}/{userID}/{workflowID}/{taskID}/`
- Write resolved inputs to `inputs.json`
- Prepare Python command with runner script

### 3. Process Execution

```bash
python3 runner.py \
  --function-name "user_function" \
  --inputs-file "inputs.json" \
  --io-path "/path/to/task/io" \
  --timeout 300
```

### 4. Resource Management

- **Memory Limit**: 512MB (configurable)
- **CPU Time Limit**: 5 minutes (configurable)
- **Process Group**: Isolated for signal handling
- **File System**: Restricted to task I/O directory

### 5. Result Collection

- Parse `outputs.json` from task directory
- Capture stdout/stderr for debugging
- Handle timeouts and resource limit violations
- Clean up temporary files

## Security Model

### Process Isolation

- Each task runs in a separate process
- Process groups prevent signal propagation
- Resource limits prevent resource exhaustion

### File System Sandboxing

- Tasks restricted to designated I/O directory
- Absolute path validation prevents directory traversal
- Temporary files cleaned up after execution

### Network Isolation

- No special network restrictions (relies on OS-level controls)
- Can be enhanced with container runtime or seccomp

## Error Handling

### Process Failures

- Exit code detection (0 = success, non-zero = failure)
- Signal handling (SIGTERM, SIGKILL for timeouts)
- Exception capture via stderr parsing

### Resource Violations

- Memory limit exceeded: Process killed with SIGKILL
- CPU time exceeded: Process receives SIGTERM then SIGKILL
- Timeout exceeded: Process group killed

### File System Errors

- I/O permission errors logged and returned as task failure
- Missing input files cause immediate task failure
- Output parsing errors treated as execution failures

## Monitoring and Debugging

### Execution Metrics

- Process startup time
- Execution duration
- Memory usage (via system metrics)
- Exit codes and signals

### Logging

- Task execution start/end
- Process creation and cleanup
- Resource limit violations
- File system operations

### Debug Endpoints

- `/api/pep/status` - Execution mode status
- Task-specific I/O directory contents
- Process execution logs
