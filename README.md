# BlitzOrch - Python Workflow Orchestration Platform

BlitzOrch is a modern, high-performance, In-Memory workflow orchestration platform designed for executing Python-based data pipelines and automation tasks. It provides a robust architecture with secure task execution, dependency management, and real-time monitoring.

## 🏗️ Architecture Overview

BlitzOrch consists of several core components working together to provide a complete workflow orchestration solution:

```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   HTTP API      │    │  Orchestrator   │    │ Python Execution│
│   (REST/JWT)    │◄──►│    Server       │◄──►│ Engine /        │
│                 │    │                 │    │ Worker Pool     │
│                 │    │                 │    │                 │
└─────────────────┘    └─────────────────┘    └─────────────────┘
                              │
                              ▼
                    ┌─────────────────┐
                    │   SQLite DB     │
                    │ (Workflows,     │
                    │ Users, Deps)    │
                    └─────────────────┘
```

## 🚀 Key Features

### ✨ Core Capabilities

- **Event-Driven Execution Model** - High-performance decoupled Python workers integrating directly via NATS events.
- **Synchronous & Asynchronous Workflows** - Execute workflows synchronously for immediate UI results or asynchronously with webhook callbacks.
- **Webhook Callbacks & Signatures** - Users can provide external webhook targets triggering with HMAC signature validation upon execution completion.
- **Real-time Synchronous Updates (SSE)** - Executing pipelines emit Server-Sent Events reflecting instant execution steps right on the UI dashboard.
- **Initial Context Injections** - Inject necessary payload parameters straight into the entry node (`initial_context`).
- **Data Dependencies** - Tasks dynamically depend on outputs from previously executed tasks within the DAG.
- **Dependency Management** - Pip dependency upsert triggers with explicit dynamic pushes resolving via NATS on running decoupled workers.
- **Authentication & Authorization** - Secure JWT-based user authentication.
- **UI/UX & React-Ts Landing** - Extensively styled Dashboard views with Workflow Run history, SSE-stream logging, Full Screen node editors, and custom parameter payloads.

### ✨ New Node Types

- **HTTP Node** - Make HTTP requests directly from workflows
- **Transform Node** - JSONPath data transformations
- **Conditional Node** - Branching logic using Python expressions
- **Delay Node** - Execution pauses for timing control
- **Speedrun / Schema Discovery** - Test nodes instantly to discover output schemas

### 🔒 Security Features

- **Sandboxed Execution** - Python tasks run in isolated environments
- **Path Security** - Restricted file I/O within designated directories
- **Resource Limits** - CPU and memory constraints on task execution
- **Private PyPI Support** - Authenticated package repositories
- **JWT Authentication** - Secure API access

### 📊 Monitoring & Debugging

- **Execution Logs** - Complete stdout/stderr capture from Python tasks
- **Status Tracking** - Real-time workflow and task status monitoring
- **Executor Health Monitoring** - Real-time worker pool status checks
- **Error Handling** - Detailed error messages and stack traces
- **Historical Logs** - Complete execution history with timestamps
- **Dashboard Monitoring** - Web-based dashboard with system health overview

## 🎯 Use Cases: Event-Driven vs Traditional Orchestrators

### What BlitzOrch is Optimized For

BlitzOrch is designed for **synchronous, fast-turnaround workflows** where you need immediate results, rather than traditional batch processing scenarios. Here's how it differs from orchestrators like Airflow, Prefect, or Temporal:

#### ✅ **Ideal Use Cases for BlitzOrch**

**1. API-Driven Data Processing**

- **Real-time API responses** requiring multi-step data processing
- **Web application backends** where users wait for workflow results
- **Interactive data analysis** where scientists need immediate feedback
- **Synchronous workflows** that complete in seconds to minutes

**2. Fast Development & Testing**

- **Rapid prototyping** of data pipelines without infrastructure overhead
- **Local development** with minimal setup requirements
- **Integration testing** where you need deterministic, immediate results
- **Educational environments** for learning workflow concepts

**3. Microservice-Style Orchestration**

- **Request-response patterns** where workflows are triggered by HTTP calls
- **Lightweight task coordination** within larger applications
- **Container-native deployment** requiring minimal external dependencies
- **Low-latency task execution** with sub-second task dispatch

**4. Development & CI/CD Pipelines**

- **Build pipelines** requiring immediate feedback
- **Testing workflows** that need to complete quickly
- **Data validation** and quality checks in real-time
- **Configuration deployment** and environment setup

#### ❌ **When to Use Traditional Orchestrators Instead**

**Traditional orchestrators (Airflow, Prefect, Temporal) are better for:**

**1. Production Batch Processing**

- **Scheduled ETL jobs** running on cron-like schedules
- **Large-scale data processing** taking hours or days
- **Complex retry and failure recovery** scenarios
- **Multi-day workflows** with long-running tasks

**2. Enterprise Requirements**

- **Persistent workflow history** across restarts/deployments
- **Multi-tenancy** with complex user/team isolation
- **Advanced scheduling** with complex dependencies and triggers
- **Audit trails** and compliance reporting

**3. Resource-Intensive Workflows**

- **Distributed processing** across multiple machines
- **Spark/Hadoop integration** for big data workloads
- **GPU-intensive tasks** requiring specialized hardware
- **Workflows requiring external system coordination** (databases, queues, etc.)

**4. Long-Running Operations**

- **Human-in-the-loop** workflows requiring manual approvals
- **Multi-hour processing** with intermediate checkpoints
- **Cross-system orchestration** spanning multiple services/databases
- **Workflow versioning** and migration strategies

### 🚀 Performance Characteristics

| Aspect                    | BlitzOrch (Event-Driven) | Traditional Orchestrators |
| ------------------------- | ------------------------ | ------------------------- |
| **Task Dispatch Latency** | < 100ms (NATS)           | 1-10 seconds              |
| **Workflow Setup**        | Instant                  | Minutes (with scheduler)  |
| **Memory Usage**          | Low (NATS + Memory)      | High (persistent storage) |
| **Startup Time**          | < 5 seconds              | 1-5 minutes               |
| **Best Execution Time**   | Seconds to minutes       | Minutes to hours          |
| **State Persistence**     | Memory & NATS Streams    | Database & Metadata DB    |
| **Scalability**           | K8s Parallel Workers     | Multi-node clusters       |
| **Dependencies**          | NATS, SQLite, Go binary  | Complex infrastructure    |

### 🎯 Perfect Fit Scenarios

**BlitzOrch excels when you need:**

1. **"Function-as-a-Service" style orchestration** - where workflows are triggered on-demand
2. **Development velocity** - quick iteration without infrastructure complexity
3. **Container-first deployment** - single binary + database, no external dependencies
4. **Immediate feedback loops** - users/APIs waiting for workflow completion
5. **Lightweight coordination** - orchestrating a few related tasks, not massive DAGs
6. **Educational/demo purposes** - teaching workflow concepts without operational overhead

**Choose traditional orchestrators when you need:**

1. **Production-grade scheduling** - complex time-based triggers and retries
2. **Massive scale** - thousands of tasks across distributed infrastructure
3. **Enterprise features** - RBAC, audit logs, compliance reporting
4. **Long-running workflows** - processes spanning hours, days, or weeks
5. **Complex integrations** - deep integration with databases, message queues, external APIs
6. **High availability** - multi-node deployments with failover capabilities

## 🏛️ Component Deep Dive

### 1. Orchestrator Server (`cmd/orchestrator-server`)

The main Go-based server that coordinates all operations:

**Key Responsibilities:**

- HTTP API handling
- User authentication and authorization
- Workflow lifecycle management
- Task scheduling and coordination
- Database operations

**Technology Stack:**

- **Go** with Chi router
- **GORM** for database operations
- **SQLite** for data persistence
- **JWT** for authentication
- **Worker Pool** for Python execution

### 2. Standalone Python Worker Nodes (`worker/`)

Distributed and scalable Python execution environment decoupled from the Orchestrator via NATS:

**Key Responsibilities:**

- Isolated external task executions inside worker environments
- Event-based task reception and outcome publishing via NATS JetStream
- Dynamic dependencies resolution pushed from the Orchestrator
- Log capture, timeout handling and error contextualization

**Technology Stack:**

- **Python** with asyncio
- **NATS Client** for event-driven orchestration
- Configurable **Kubernetes / Skaffold** deployment capabilities
- Minimal Debian-based container layers

### 3. State Manager (`internal/state_manager/`)

Manages workflow instance states and task coordination:

**Features:**

- In-memory workflow instance tracking
- Task dependency resolution
- Status updates and transitions
- Completion detection and reporting
- Thread-safe operations with mutexes

### 4. Workflow Manager (`internal/core/workflow_manager/`)

Handles workflow definitions and persistence:

**Features:**

- Workflow CRUD operations
- Task definition management
- DAG validation
- Code compression and storage
- User management

### 5. NATS Execution Coordinator (`internal/core/execution_coordinator/`)

Coordinates execution between State Manager and distributed NATS worker queues:

**Features:**

- NATS messaging & payload dispatch
- Emitting Server-Sent Events (SSE) reflecting pipeline progression
- Tracking duration, node timeouts and contextual errors
- Calling asynchronous webhooks via test server & HMAC Signatures
- **Executor Monitoring** - Real-time worker ping checks

### 6. Dependency Manager (`internal/core/dependency_manager/`)

Propagates Python package dependencies dynamically:

**Features:**

- Upsert pip dependencies targeting multiple running NATS workers
- Handling 'Retrigger installations' for cleaning broken package states
- Private PyPI authentication
- Database persistence for desired global states

## 📋 API Reference

### Authentication Endpoints

#### Register User

```http
POST /auth/register
Content-Type: application/json

{
  "username": "john_doe",
  "email": "john@example.com",
  "password": "secure_password"
}
```

#### Login

```http
POST /auth/login
Content-Type: application/json

{
  "username": "john_doe",
  "password": "secure_password"
}
```

### Workflow Management

#### Create Workflow

```http
POST /workflows
Authorization: Bearer <jwt_token>
Content-Type: application/json

{
  "definition": {
    "workflow_id": "data-pipeline",
    "name": "Data Processing Pipeline",
    "description": "Fetches and processes user data",
    "global_pip_packages": [
      {"name": "requests", "version": ">=2.25.0"},
      {"name": "pandas", "version": ">=1.3.0"}
    ],
    "tasks": [
      {
        "task_id": "fetch_data",
        "type": "python",
        "function_name": "fetch_users",
        "python_code": "def fetch_users(inputs):\n    import requests\n    response = requests.get(inputs['url'])\n    return {'users': response.json(), 'count': len(response.json())}"
      },
      {
        "task_id": "process_data",
        "type": "python",
        "function_name": "analyze_users",
        "python_code": "def analyze_users(inputs):\n    users = inputs['users']\n    return {'total_users': len(users), 'domains': [u['email'].split('@')[1] for u in users]}",
        "data_dependencies": {
          "users": "fetch_data"
        }
      }
    ]
  }
}
```

#### Get Workflow

````http
GET /workflows/{workflow_id}
Authorization: Bearer <jwt_token>
#### Get Workflow

```http
GET /workflows/{workflow_id}
Authorization: Bearer <jwt_token>
````

#### Update Workflow

```http
PUT /workflows/{workflow_id}
Authorization: Bearer <jwt_token>
Content-Type: application/json

{
  "definition": {
    "workflow_id": "data-pipeline",
    "name": "Updated Pipeline",
    ...
  }
}
```

#### Delete Workflow

```http
DELETE /workflows/{workflow_id}
Authorization: Bearer <jwt_token>
```

#### Execute Workflow (Synchronous)

```http
POST /workflows/{workflow_id}/trigger
Authorization: Bearer <jwt_token>
Content-Type: application/json

{
  "initial_context": {
    "url": "https://jsonplaceholder.typicode.com/users"
  }
}
```

**Response:**

```json
{
  "instance_id": "data-pipeline-1703123456789",
  "workflow_id": "data-pipeline",
  "success": true,
  "status": "COMPLETED",
  "task_outputs": {
    "fetch_data": {
      "users": [...],
      "count": 10
    },
    "process_data": {
      "total_users": 10,
      "domains": ["example.com", "test.org"]
    }
  },
  "task_statuses": {
    "fetch_data": {
      "status": "COMPLETED",
      "message": "",
      "outputs": {...},
      "start_time_unix": 1703123456,
      "end_time_unix": 1703123460
    }
  },
  "execution_time_seconds": 45,
  "historical_log": "UserID: 1\nEvents:\n..."
}
```

### Dependency Management

#### Add Dependencies

```http
POST /api/dependencies
Authorization: Bearer <jwt_token>
Content-Type: application/json

{
  "dependencies": [
    {
      "name": "scikit-learn",
      "version": ">=1.0.0"
    },
    {
      "name": "private-package",
      "version": "==2.1.0",
      "source": "https://my.pypi.server/simple",
      "username": "user",
      "password": "pass"
    }
  ]
}
```

#### Get Dependencies

```http
GET /api/dependencies
```

### Instance Monitoring

#### Get Instance Status

```http
GET /instances/{instance_id}/status
Authorization: Bearer <jwt_token>
```

### Node Operations

#### Get Node Types

```http
GET /nodes/types
Authorization: Bearer <jwt_token>
```

#### Speedrun (Schema Discovery)

Execute a node logic in isolation to discover its output schema.

```http
POST /nodes/speedrun
Authorization: Bearer <jwt_token>
Content-Type: application/json

{
    "node_type": "python",
    "python_code": "def main(inputs):\n    return {'result': inputs['val'] * 2}",
    "test_inputs": {"val": 10}
}
```

### Debug & Monitoring

#### Get Worker Pool Status

```http
GET /debug/workers
```

#### Test Worker Pool Connectivity

```http
POST /debug/workers/test
```

### System Health Monitoring

#### Check Executor Status

```http
GET /executor/status
```

**Response:**

```json
{
  "status": "online",
  "healthy": true,
  "message": "Direct Python execution mode",
  "worker_pool": {
      "enabled": true,
      "stats": {...}
  }
}
```

**Features:**

- Real-time status monitoring
- Automatic status monitoring in the dashboard
- Detailed error messages when workers are unhealthy
- Integration with dashboard health monitoring

## 🚦 Getting Started

### Prerequisites

- **Go 1.19+**
- **Python 3.8+**
- **SQLite**
- **Node.js 18+** (for web dashboard)
- **npm** (for frontend dependencies)

### Installation

1. **Clone the repository:**

```bash
git clone https://github.com/your-org/BlitzOrch.git
cd BlitzOrch
```

2. **Install Go dependencies:**

```bash
go mod download
```

3. **Install Python dependencies:**

```bash
# Dependencies are managed automatically, but you can install base requirements
pip install requests pandas
```

4. **Install frontend dependencies:**

```bash
cd frontend
npm install
cd ..
```

5. **Build the orchestrator:**

```bash
go build -o orchestrator ./cmd/orchestrator-server
```

### Quick Start

1. **Start the orchestrator server:**

```bash
./orchestrator
```

2. **Start the web dashboard (optional):**

```bash
cd frontend
npm run dev
```

The dashboard will be available at `http://localhost:3000` with features including:

- System health monitoring with Executor status
- Real-time status updates every 30 seconds
- Workflow management interface
- Dependency management
- Interactive dashboard with visual status indicators

3. **Register a user:**

```bash
curl -X POST "http://localhost:8080/auth/register" \
  -H "Content-Type: application/json" \
  -d '{
    "username": "admin",
    "email": "admin@example.com",
    "password": "password123"
  }'
```

4. **Login and get token:**

```bash
curl -X POST "http://localhost:8080/auth/login" \
  -H "Content-Type: application/json" \
  -d '{
    "username": "admin",
    "password": "password123"
  }'
```

5. **Create a simple workflow:**

```bash
curl -X POST "http://localhost:8080/workflows" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "definition": {
      "workflow_id": "hello-world",
      "name": "Hello World",
      "description": "Simple hello world workflow",
      "tasks": [
        {
          "task_id": "greet",
          "type": "python",
          "function_name": "say_hello",
          "python_code": "def say_hello(inputs):\n    name = inputs.get(\"name\", \"World\")\n    return {\"message\": f\"Hello, {name}!\"}"
        }
      ]
    }
  }'
```

6. **Execute the workflow:**

```bash
curl -X POST "http://localhost:8080/workflows/hello-world/trigger" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "initial_context": {"name": "BlitzOrch"}
  }'
```

## ⚙️ Configuration

### Environment Variables

#### Orchestrator Server

- `HTTP_PORT` - Server port (default: 8080)
- `DB_PATH` - SQLite database path (default: ./workflows.db)
- `JWT_SECRET` - JWT signing secret (required)

#### Python Executor

- `PYTHON_INTERPRETER` - Path to python executable (default: python3)
- `ALLOWED_BASE_IO_PATH` - Base path for task I/O (default: ./executor_io_tasks)
- `EXECUTION_TIMEOUT_SECONDS` - Task timeout (default: 300)

### Development Setup

#### Running Components

**Terminal 1 - Orchestrator:**

```bash
go run ./cmd/orchestrator-server
```

**Terminal 2 - Frontend Dashboard (optional):**

```bash
cd frontend
npm run dev
```

This setup allows you to see detailed logs from all components and provides:

- Real-time Executor status monitoring
- Interactive web dashboard at `http://localhost:3000`
- Hot reload for frontend development
- Comprehensive system health monitoring

## 🔧 Advanced Features

### Custom Dependencies

Support for private PyPI repositories with authentication:

```json
{
  "name": "my-private-package",
  "version": ">=1.0.0",
  "source": "https://my.pypi.server/simple",
  "username": "myuser",
  "password": "mypass"
}
```

### Task Data Dependencies

Tasks can depend on outputs from previous tasks:

```json
{
  "task_id": "analyze",
  "data_dependencies": {
    "raw_data": "fetch_task",
    "config": "setup_task"
  }
}
```

### Workflow Patterns

#### Sequential Processing

```
fetch_data → process_data → save_results
```

#### Parallel Processing

```
       ┌─ process_users
fetch ─┤
       └─ process_orders
```

#### Complex DAG

```
setup → fetch_data ┌─ clean_data → analyze
                   └─ validate_data ─┘
```

## 🐛 Debugging & Troubleshooting

### Viewing Execution Logs

The system provides comprehensive logging at multiple levels:

1. **Orchestrator Logs** - HTTP requests, task coordination
2. **Executor Logs** - Python execution, dependency installation
3. **Task Logs** - Your Python code's stdout/stderr

### Common Issues

#### "No valid JSON found in stdout"

- Your Python function isn't returning properly
- Add print statements to debug your code
- Check the task logs in Executor output

#### "Workflow execution timed out"

- Increase timeout in configuration
- Check for infinite loops in your code
- Optimize your Python functions

#### "Failed to install dependency"

- Verify package name and version
- Check private PyPI credentials
- Ensure network connectivity

#### "Worker Pool Issues"

- Check that python is installed and accessible
- Check `logs/worker.log` for execution errors
- Use `/debug/workers` endpoint to check pool status
- Review executor logs for startup errors

### Monitoring System Health

#### Dashboard Health Monitoring

The web dashboard provides real-time monitoring including:

- **System Health** - Overall orchestrator status
- **Executor Status** - Real-time worker pool status
- **API Status** - Backend connectivity status
- **Visual Indicators** - Color-coded status with detailed messages

#### API Health Checks

Use the following endpoints for programmatic monitoring:

```bash
# Check orchestrator health
curl http://localhost:8000/health

# Check Executor status
curl http://localhost:8000/executor/status
```

### Debug Mode

Enable verbose logging by setting:

```bash
export LOG_LEVEL=DEBUG
```

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🙋‍♂️ Support

For support and questions:

- Create an issue on GitHub
- Check the troubleshooting section above
- Review the API documentation

---

**BlitzOrch** - Fast, Reliable, Scalable Workflow Orchestration 🚀

Also there should be a clear distinction between the behaviour and tools of the modes.

composer mode should help user build workflows - that is the main goal - using existing nodes from library or create new ones using the various nodes (python, transform, http, delay, etc) that are available, stich togther, propose to the user, - and if user approves it, this can be saved as an workflow and execte it (the agent should be able to do this also - save and execute it). if existing workflows are there that solves the user case, then use that itself. should not reinvent the wheel - for this the tools should be clear and help the composer mode to solve the user

orchestrator mode - ReAct loop - basically user asks something, it should solve the user query right away with the all the available tools it can - make use of saved libraries workflow, nodes, existing nodes, workflows that the user have or create python nodes stitch together with other preset node types that might help solve the thing (transform, http, python, etc). and solve it. resuse the same thing if it's a follow up. if the user wants to save this as workflow then it should save this as workflow.

what is the current behaviour for these modes right now - and this artificat thing an also this plan approve execute thing.
