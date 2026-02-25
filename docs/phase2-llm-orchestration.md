# Phase 2: LLM Orchestration

## Overview

Add an LLM-driven orchestration layer that translates natural language user queries into workflow executions. Instead of requiring users to manually build DAGs, they describe what they want and the LLM selects and parameterizes the right workflow (or composes a new one on the fly).

---

## Architecture

```
User Query (natural language)
        │
        ▼
┌─────────────────────┐
│  /api/llm/run       │  ← New API endpoint
│  (Go handler)       │
└────────┬────────────┘
         │
         ▼
┌─────────────────────┐
│  LLM Orchestrator   │  ← New: internal/llm/orchestrator.go
│  (intent resolver)  │
└────────┬────────────┘
         │
    ┌────┴────┐
    │         │
    ▼         ▼
 Select    Compose       ← Two modes
 existing  new workflow
 workflow  on the fly
    │         │
    └────┬────┘
         ▼
┌─────────────────────┐
│  executor.Manager   │  ← Existing DAG runner
│  (unchanged)        │
└─────────────────────┘
```

---

## Components

### 1. Tool Catalog (`internal/llm/catalog.go`)

Expose all registered node types and stored workflows as **LLM tools** (JSON Schema).

#### Idea 1 Tools — Discover & Run Existing Workflows

```json
{
  "tools": [
    {
      "name": "list_workflows",
      "description": "List all saved workflows with their IDs, names, descriptions, and input schemas. Use this to discover what workflows are available before running one.",
      "parameters": {
        "type": "object",
        "properties": {
          "filter": {
            "type": "string",
            "description": "Optional keyword to filter workflows by name or description"
          }
        },
        "required": []
      }
    },
    {
      "name": "run_workflow",
      "description": "Run an existing saved workflow by ID. The workflow is a pre-built DAG of nodes that executes end-to-end. Returns the final outputs of all nodes.",
      "parameters": {
        "type": "object",
        "properties": {
          "workflow_id": {
            "type": "string",
            "description": "The ID of the workflow to run"
          },
          "inputs": {
            "type": "object",
            "description": "Initial context/inputs to inject into the workflow's start nodes"
          }
        },
        "required": ["workflow_id"]
      }
    }
  ]
}
```

#### Idea 2 Tools — Compose & Run DAGs On-The-Fly

```json
{
  "tools": [
    {
      "name": "list_nodes",
      "description": "List all saved nodes with their IDs, types, code, configs, and input/output schemas. These are actual user-created nodes from existing workflows. Use this to discover reusable building blocks before composing a new workflow.",
      "parameters": {
        "type": "object",
        "properties": {
          "filter": {
            "type": "string",
            "description": "Optional keyword to filter nodes by ID or type"
          },
          "node_type": {
            "type": "string",
            "enum": ["python", "http", "transform", "conditional", "delay"],
            "description": "Optional: filter by node type"
          }
        },
        "required": []
      }
    },
    {
      "name": "create_and_run_workflow",
      "description": "Compose a new workflow from nodes and immediately execute it. Define the DAG structure with nodes, connections, and execution order.",
      "parameters": {
        "type": "object",
        "properties": {
          "name": {
            "type": "string",
            "description": "Name for this workflow"
          },
          "description": {
            "type": "string",
            "description": "What this workflow does"
          },
          "nodes": {
            "type": "array",
            "description": "List of nodes that form the workflow DAG",
            "items": {
              "type": "object",
              "properties": {
                "node_id": { "type": "string", "description": "Unique identifier for this node within the workflow" },
                "node_type": { "type": "string", "enum": ["python", "http", "transform", "conditional", "delay"] },
                "function_name": { "type": "string", "description": "For python nodes: the function to call" },
                "python_code": { "type": "string", "description": "For python nodes: the code to execute" },
                "config": { "type": "object", "description": "For prebuilt nodes: type-specific configuration" },
                "inputs": { "type": "object", "description": "Static input values for this node" },
                "connections": {
                  "type": "object",
                  "description": "Data connections from other nodes: {\"param_name\": \"source_node_id.output_key\"}",
                  "additionalProperties": { "type": "string" }
                },
                "next_nodes": {
                  "type": "array",
                  "items": { "type": "string" },
                  "description": "Node IDs that execute after this node completes"
                }
              },
              "required": ["node_id", "node_type"]
            }
          }
        },
        "required": ["name", "nodes"]
      }
    }
  ]
}
```

#### Idea 3 Tools — Step-by-Step Node Execution (ReAct Loop)

Each node type is exposed as a standalone tool. The LLM calls them one at a time, observes the result, and decides the next step.

```json
{
  "tools": [
    {
      "name": "execute_python",
      "description": "Execute a Python function with given inputs. The code runs in a sandboxed worker with stdout/stderr capture. Use for data processing, calculations, parsing, or any custom logic.",
      "parameters": {
        "type": "object",
        "properties": {
          "code": {
            "type": "string",
            "description": "Python source code containing the function to execute"
          },
          "function_name": {
            "type": "string",
            "description": "Name of the function to call within the code",
            "default": "main"
          },
          "inputs": {
            "type": "object",
            "description": "Dict of inputs passed as the first argument to the function"
          },
          "dependencies": {
            "type": "array",
            "items": { "type": "string" },
            "description": "pip packages required (e.g., ['pandas', 'requests'])"
          }
        },
        "required": ["code", "function_name"]
      }
    },
    {
      "name": "execute_http",
      "description": "Make an HTTP request to an external API. Returns status code, response body (auto-parsed as JSON if possible), and headers.",
      "parameters": {
        "type": "object",
        "properties": {
          "url": {
            "type": "string",
            "description": "The endpoint URL to call"
          },
          "method": {
            "type": "string",
            "enum": ["GET", "POST", "PUT", "PATCH", "DELETE"],
            "default": "GET"
          },
          "headers": {
            "type": "object",
            "description": "Request headers as key-value pairs"
          },
          "body": {
            "type": "object",
            "description": "Request body (for POST, PUT, PATCH)"
          },
          "timeout": {
            "type": "number",
            "description": "Request timeout in milliseconds",
            "default": 30000
          }
        },
        "required": ["url", "method"]
      }
    },
    {
      "name": "execute_transform",
      "description": "Transform data using a JSONPath expression. Extracts or reshapes data from the input object. Use to pick specific fields from a previous step's output.",
      "parameters": {
        "type": "object",
        "properties": {
          "expression": {
            "type": "string",
            "description": "JSONPath expression (e.g., '$.body.items[0].title' or '$.results[*].name')"
          },
          "output_key": {
            "type": "string",
            "description": "Key name for the transformed result",
            "default": "result"
          },
          "data": {
            "type": "object",
            "description": "The input data to transform"
          }
        },
        "required": ["expression", "data"]
      }
    },
    {
      "name": "execute_conditional",
      "description": "Evaluate a Python boolean expression against input data. Returns the branch taken ('true' or 'false') along with the original data passed through. Use for decision-making between steps.",
      "parameters": {
        "type": "object",
        "properties": {
          "condition": {
            "type": "string",
            "description": "Python expression that evaluates to True/False (e.g., \"inputs['status'] == 200\" or \"len(inputs['items']) > 10\")"
          },
          "data": {
            "type": "object",
            "description": "Input data available as 'inputs' variable in the condition"
          }
        },
        "required": ["condition", "data"]
      }
    },
    {
      "name": "execute_delay",
      "description": "Wait for a specified duration before proceeding. Use for rate limiting or timed operations.",
      "parameters": {
        "type": "object",
        "properties": {
          "duration_ms": {
            "type": "number",
            "description": "Time to wait in milliseconds",
            "default": 1000
          }
        },
        "required": ["duration_ms"]
      }
    },
    {
      "name": "ask_user",
      "description": "Ask the user a clarifying question when you cannot confidently determine how to connect nodes or which approach to take. Use as a LAST RESORT only.",
      "parameters": {
        "type": "object",
        "properties": {
          "question": {
            "type": "string",
            "description": "The specific question to ask the user"
          },
          "options": {
            "type": "array",
            "items": { "type": "string" },
            "description": "Suggested options for the user to pick from"
          },
          "context": {
            "type": "string",
            "description": "What you've figured out so far and why you need help"
          }
        },
        "required": ["question"]
      }
    }
  ]
}
```

### 2. LLM Client (`internal/llm/client.go`)

Thin wrapper around the LLM provider API (OpenAI-compatible — works with OpenAI, Gemini, Ollama, etc.).

- Sends system prompt + tool catalog + user query
- Handles tool call responses (function calling)
- Supports streaming for long-running reasoning

**Config:**
```
ORCHESTRATOR_LLM_PROVIDER=openai          # openai | gemini | ollama
ORCHESTRATOR_LLM_MODEL=gpt-4o
ORCHESTRATOR_LLM_API_KEY=sk-...
ORCHESTRATOR_LLM_BASE_URL=https://api.openai.com/v1  # override for Ollama
ORCHESTRATOR_LLM_MAX_TOKENS=4096
```

### 3. Orchestration Loop (`internal/llm/orchestrator.go`)

ReAct-style loop: **Reason → Act → Observe → Repeat**

```
1. LLM receives: system prompt + tool catalog + user query
2. LLM responds with tool_call (e.g., run_workflow)
3. Orchestrator executes the tool
4. Result is fed back to LLM as tool_result
5. LLM either: calls another tool or returns final_answer
6. Loop ends when LLM emits final_answer or max_iterations reached
```

Max iterations: configurable (default: 5) to prevent infinite loops.

### 4. API Handler (`internal/api/handlers_llm.go`)

```
POST /llm/run
{
  "query": "Fetch the top 10 HN posts and summarize each one",
  "context": { "user_id": "...", ... }   ← optional context injected into tool calls
}

Response (streaming SSE):
data: {"type": "thinking", "content": "I'll use the http node to fetch HN..."}
data: {"type": "tool_call", "tool": "run_workflow", "args": {...}}
data: {"type": "tool_result", "output": {...}}
data: {"type": "final_answer", "content": "Here are the top 10 posts..."}
```

---

## Tool Calling Spec

Use the **OpenAI function calling format** — it's the de facto standard. Gemini, Ollama, Groq, and most providers support the same JSON Schema tool definition format.

```json
{
  "type": "function",
  "function": {
    "name": "tool_name",
    "description": "What this tool does",
    "parameters": {
      "type": "object",
      "properties": { ... },
      "required": [...]
    }
  }
}
```

The Go client (`internal/llm/client.go`) sends tools in this format. If we switch providers, only the HTTP endpoint and auth change — the tool format stays the same.

---

## Schema-Aware Node Chaining

The critical design: every node has `input_schema` and `output_schema`. The LLM must see these schemas to chain nodes correctly.

### How `list_nodes` Exposes Schemas

When the LLM calls `list_nodes`, it gets back each node's full schema:

```json
{
  "nodes": [
    {
      "node_id": "hn-fetcher",
      "node_type": "http",
      "config": { "url": "https://hn.algolia.com/api/v1/search", "method": "GET" },
      "input_schema": {
        "type": "object",
        "properties": {
          "query": { "type": "string", "description": "Search term" }
        },
        "required": ["query"]
      },
      "output_schema": {
        "type": "object",
        "properties": {
          "status": { "type": "number" },
          "body": {
            "type": "object",
            "properties": {
              "hits": {
                "type": "array",
                "items": {
                  "type": "object",
                  "properties": {
                    "title": { "type": "string" },
                    "url": { "type": "string" },
                    "points": { "type": "number" }
                  }
                }
              }
            }
          }
        }
      }
    },
    {
      "node_id": "summarizer",
      "node_type": "python",
      "function_name": "summarize",
      "input_schema": {
        "type": "object",
        "properties": {
          "articles": {
            "type": "array",
            "items": {
              "type": "object",
              "properties": {
                "title": { "type": "string" },
                "url": { "type": "string" }
              }
            }
          }
        },
        "required": ["articles"]
      },
      "output_schema": {
        "type": "object",
        "properties": {
          "summaries": { "type": "array", "items": { "type": "string" } }
        }
      }
    }
  ]
}
```

The LLM can now see: `hn-fetcher` outputs `body.hits[]` with `{title, url, points}`, but `summarizer` expects `articles[]` with `{title, url}`. The key name and nesting are different → **schema mismatch**.

### Auto-Transform Node Insertion

When the LLM detects that Node A's output doesn't directly match Node B's input, it automatically inserts a `transform` node in between.

```
Example: User says "Fetch HN posts and summarize them"

LLM sees:
  hn-fetcher output:  { body: { hits: [{ title, url, points }] } }
  summarizer input:   { articles: [{ title, url }] }

LLM reasoning:
  "Output is nested under body.hits, input expects articles.
   I need a transform node with expression $.body.hits to extract
   the array and rename it to articles."

LLM composes:
  hn-fetcher → transform(expression="$.body.hits", output_key="articles") → summarizer
```

The LLM generates this workflow:

```json
{
  "nodes": [
    { "node_id": "step1", "node_type": "http", "config": { "url": "...", "method": "GET" } },
    {
      "node_id": "step1_to_step2",
      "node_type": "transform",
      "config": { "expression": "$.body.hits", "output_key": "articles" },
      "connections": { "data": "step1.body" }
    },
    {
      "node_id": "step2",
      "node_type": "python",
      "python_code": "...",
      "function_name": "summarize",
      "connections": { "articles": "step1_to_step2.articles" }
    }
  ]
}
```

### When Transform Isn't Enough → Python Glue Node

If the transformation is more complex than JSONPath can handle (e.g., filtering, aggregating, type conversion), the LLM generates a Python node instead:

```
LLM reasoning:
  "I need to filter hits with points > 100 and reshape objects.
   JSONPath can't do that. I'll write a Python transform."

LLM generates:
  { "node_type": "python", "python_code": """
def reshape(inputs):
    return {
        "articles": [
            {"title": h["title"], "url": h["url"]}
            for h in inputs["body"]["hits"]
            if h["points"] > 100
        ]
    }
""" }
```

---

## Ambiguity Resolution

The LLM should handle most chaining autonomously. Only as a **last resort** does it ask the user.

### Confidence Levels

```
HIGH CONFIDENCE (auto-execute):
  - Exact key name match between output and input
  - Single obvious mapping (e.g., one node outputs "result", next expects "data")
  - Simple nesting difference solvable with JSONPath

MEDIUM CONFIDENCE (auto-execute with explanation):
  - Multiple possible mappings but one is clearly best
  - Type coercion needed (string → number)
  - LLM explains: "I'm connecting X.output to Y.input via a transform"

LOW CONFIDENCE (ask user):
  - Multiple equally valid mappings, no clear winner
  - Output has fields the LLM doesn't understand the semantics of
  - Destructive or irreversible operations
```

### How to Implement: `ask_user` Tool

Add a tool the LLM can call when it's unsure:

```json
{
  "name": "ask_user",
  "description": "Ask the user a clarifying question when you cannot confidently determine how to connect nodes or which approach to take. Use as a last resort — try to resolve ambiguity yourself first.",
  "parameters": {
    "type": "object",
    "properties": {
      "question": {
        "type": "string",
        "description": "The specific question to ask"
      },
      "options": {
        "type": "array",
        "items": { "type": "string" },
        "description": "Suggested options for the user to pick from"
      },
      "context": {
        "type": "string",
        "description": "What you've figured out so far and why you're stuck"
      }
    },
    "required": ["question"]
  }
}
```

Example:

```
LLM: "Node 'data-fetcher' outputs both 'users' and 'orders'. Node 'report-gen'
      expects 'records'. Which field should I map to 'records'?"
      Options: ["users", "orders", "merge both into records"]
```

### Ambiguity Triggers

The `ask_user` tool should only be called when:

1. **Multiple valid mappings** — output has 3+ fields, input expects 1, no semantic match
2. **Missing schema** — a node has no `output_schema` (user didn't define it), so the LLM can't predict the structure
3. **Conflicting types** — output is `string` but input expects `array`, and the LLM doesn't know the format
4. **Destructive operations** — the user's query implies deleting or modifying data

---

## System Prompt Design

```
You are BlitzOrch, a workflow orchestration agent. You execute tasks by
calling the tools below. You have access to saved nodes and workflows.

CORE RULES:
1. Always prefer existing workflows first (call list_workflows).
   If a workflow matches the query, use run_workflow.
2. If no workflow matches, check saved nodes (call list_nodes)
   and compose them into a workflow.
3. If no saved nodes fit, create new ones using execute_python or execute_http.
4. Always return a final_answer when the task is complete.
5. If a tool fails, explain why and try an alternative approach.

SCHEMA CHAINING RULES:
6. Before connecting two nodes, ALWAYS compare the output_schema of
   the source node with the input_schema of the target node.
7. If schemas match directly (same keys, compatible types), connect them.
8. If schemas DON'T match:
   a. Use a transform node (JSONPath) for simple restructuring
      (renaming keys, extracting nested fields, selecting array items).
   b. Use a python node for complex transformations
      (filtering, aggregating, type conversion, merging multiple outputs).
9. Name transform nodes like "{source}_to_{target}" for clarity.

AMBIGUITY RULES:
10. If you can confidently determine the mapping, proceed without asking.
11. Only use ask_user when there are multiple equally valid interpretations
    or when the operation could be destructive.
12. When asking, provide specific options for the user to choose from.
13. Never expose internal system details (node IDs, NATS, schemas) to the user.
```

---

## Two Execution Modes

### Mode A: Select Existing Workflow
LLM looks at the workflow catalog → picks the best match → calls `run_workflow` with inferred inputs.

Works well for: predefined ETL pipelines, recurring tasks, scheduled jobs.

### Mode B: Compose On-The-Fly
LLM builds a `WorkflowDefinition` JSON inline (using `create_workflow` tool) and immediately executes it.

Works well for: ad-hoc one-time tasks, user-described pipelines that don't exist yet.

---

## Implementation Plan

### Step 1 — LLM Config & Client
- [ ] Add LLM config fields to `loader.go`
- [ ] Create `internal/llm/client.go` — OpenAI-compatible HTTP client with tool calling
- [ ] Unit test with mock HTTP server

### Step 2 — Tool Catalog (Ideas 1–3)
- [ ] Create `internal/llm/catalog.go`
- [ ] **Idea 1 tools**: `list_workflows` (query DB for saved workflows), `run_workflow` (trigger existing DAG via `executor.Manager`)
- [ ] **Idea 2 tools**: `list_nodes` (query DB for saved nodes with their code/configs), `create_and_run_workflow` (build `WorkflowDefinition` from LLM JSON → validate DAG → execute)
- [ ] **Idea 3 tools**: `execute_python`, `execute_http`, `execute_transform`, `execute_conditional`, `execute_delay` (each dispatches a single node via NATS worker or in-process handler)

### Step 3 — Tool Dispatcher (`internal/llm/dispatcher.go`)
- [ ] Route tool calls to the correct handler:
  - `list_workflows` / `list_nodes` → DB lookups (nodes table)
  - `run_workflow` → `executor.Manager.ExecuteWorkflow()`
  - `create_and_run_workflow` → parse nodes → `WorkflowDefinition` → validate → execute
  - `execute_python` → `NATSClient.ExecuteTask()` (existing NATS → worker pipeline)
  - `execute_http` → `HTTPNodeHandler.Execute()` (in-process)
  - `execute_transform` → `TransformNodeHandler.Execute()` (in-process)
  - `execute_conditional` → `ConditionalNodeHandler.Execute()` (via NATS for Python eval)
  - `execute_delay` → `DelayNodeHandler.Execute()` (in-process)

### Step 4 — Orchestration Loop
- [ ] Create `internal/llm/orchestrator.go` — ReAct loop
- [ ] Wire LLM tool_call responses → dispatcher → result back to LLM as tool_result
- [ ] Configurable `MaxIterations` guard (default: 5)
- [ ] Handle parallel tool calls (Idea 3 + 7 future)

### Step 5 — API & Streaming
- [ ] Create `internal/api/handlers_llm.go`
- [ ] `POST /llm/run` → SSE streaming response
- [ ] Register route in `server.go`

### Step 6 — Frontend (optional)
- [ ] Chat UI in `web/` — sends query, renders streamed events
- [ ] Show tool calls as "steps" in the UI (like Cursor's tool call cards)

---

## Orchestration Ideas

### Idea 1: Run Existing Workflow (Tool Call)

The LLM picks a saved workflow from the catalog and calls it with inferred inputs.

```
User: "Scrape the top HN posts and email me a summary"
LLM → tool_call: run_workflow(workflow_id="hn-scraper-v2", inputs={...})
Orchestrator → executor.Manager runs the DAG
Result → fed back to LLM → final_answer
```

Each saved `Workflow` is exposed as a tool with its description + aggregated input schema from start nodes.

### Idea 2: Compose DAG On-The-Fly (Agentic DAG Builder)

The LLM constructs a `WorkflowDefinition` JSON dynamically — deciding which nodes to chain, in what order, with what connections.

```
User: "Fetch weather for 3 cities and pick the warmest"
LLM → tool_call: create_and_run_workflow({
  nodes: [
    { node_id: "fetch_nyc", node_type: "http", config: {url: "...", method: "GET"} },
    { node_id: "fetch_la",  node_type: "http", config: {url: "...", method: "GET"} },
    { node_id: "fetch_chi", node_type: "http", config: {url: "...", method: "GET"} },
    { node_id: "compare",   node_type: "python", python_code: "...", connections: {...} }
  ]
})
```

### Idea 3: Step-by-Step Agentic Execution (ReAct Loop)

Instead of building the entire DAG upfront, the LLM executes **one node at a time** and decides the next step based on the result.

```
Step 1: LLM → execute_node(type="http", config={url: "api.hn.com/top"})
Step 2: LLM sees result → "I got 30 posts, let me filter to top 10"
Step 3: LLM → execute_node(type="python", code="def main(inputs): return inputs['body'][:10]")
Step 4: LLM sees filtered result → returns final answer
```

**Why powerful**: LLM can adapt based on intermediate results, retry on failure, change approach. Each `execute_node` goes through the existing NATS → worker pipeline.

**Trade-off**: More LLM calls = higher latency + cost. Use `max_iterations` guard.

### Idea 4: Plan → Approve → Execute (Hybrid Mode)

The LLM first **plans** the entire workflow (just the DAG structure), the user reviews/approves, then it executes.

```
Phase 1 (Plan):   LLM → plan_workflow({query, available_nodes, available_workflows})
                  Returns: { proposed_dag: WorkflowDefinition, explanation: "..." }
Phase 2 (Approve): User reviews → "looks good" or "change X"
Phase 3 (Execute): System runs the approved DAG through executor.Manager
```

**Why it matters**: Users keep control. LLM is a DAG designer, not an unchecked executor. Best for production use cases.

### Idea 5: LLM Writes Missing Node Code (Tool Augmentation)

When no existing node type handles a sub-task, the LLM **generates Python code** on the fly.

```
User: "Parse this CSV and compute the median salary"
LLM: "No CSV parser node exists, I'll write one"
LLM → execute_node(type="python", code="""
import csv
from io import StringIO
def main(inputs):
    reader = csv.DictReader(StringIO(inputs['csv_data']))
    salaries = sorted([int(r['salary']) for r in reader])
    n = len(salaries)
    median = salaries[n//2] if n % 2 else (salaries[n//2-1] + salaries[n//2]) / 2
    return {"median_salary": median}
""")
```

The worker already supports arbitrary Python execution with sandboxing — the LLM becomes a code generator + orchestrator.

### Idea 6: Skill Library — Save & Reuse LLM-Generated Workflows

When the LLM composes a useful workflow, let it (or the user) **save it as a reusable template**.

```
LLM: "I created a 3-node workflow to scrape+summarize+email. Save this?"
User: "Yes, call it 'daily-digest'"
System: POST /workflows with the generated WorkflowDefinition
```

Next time, the LLM calls `run_workflow("daily-digest")`. Creates a **flywheel** — more LLM usage = more pre-built workflows.

### Idea 7: Parallel Node Dispatch

The DAG executor already supports parallel execution. Teach the LLM to emit **parallel tool calls** (OpenAI supports this natively).

```
LLM → parallel tool_calls: [
  execute_node(type="http", config={url: "api-a.com"}),
  execute_node(type="http", config={url: "api-b.com"}),
  execute_node(type="http", config={url: "api-c.com"})
]
// All 3 execute simultaneously via NATS workers
// Results come back together → LLM processes in one step
```

Dramatically reduces latency for embarrassingly parallel tasks.

### Idea 8: Context / Memory Across Turns

Give the LLM short-term memory per conversation:

```json
{
  "query": "Now filter those results to only Python repos",
  "conversation_context": {
    "previous_results": { ... },
    "previous_workflow_id": "abc-123",
    "turn": 3
  }
}
```

Store in a `conversation_sessions` table. Lets the LLM reference previous outputs without re-running them.

### Idea 9: Self-Healing Execution

When a node fails during agentic execution, feed the error back to the LLM instead of failing the whole workflow:

```
Step 1: execute_node(type="http", config={url: "api.example.com"}) → 500 error
Step 2: LLM sees error → "API returned 500, trying fallback"
Step 3: execute_node(type="http", config={url: "backup.example.com"}) → 200 OK
```

This is the killer advantage of LLM orchestration over static DAGs — adaptive error recovery.

### Idea 10: MCP (Model Context Protocol) Gateway

Expose node types as MCP tools so external LLM agents (Claude, ChatGPT, etc.) can invoke BlitzOrch nodes directly.

```
External Agent → MCP tool_call: blitzorch.execute_http({url: "...", method: "GET"})
BlitzOrch MCP Server → NATS → Worker → Result
```

Positions BlitzOrch as a **universal workflow backend** for any LLM agent.

---

## Idea Comparison

| Idea | LLM Calls | Flexibility | User Control | Latency |
|------|-----------|-------------|--------------|---------|
| 1. Run Existing Workflow | 1 | Low | High | ⚡ Fast |
| 2. Compose DAG On-The-Fly | 1-2 | High | Medium | ⚡ Fast |
| 3. Step-by-Step ReAct | 3-10+ | Highest | Low | 🐢 Slow |
| 4. Plan → Approve → Execute | 2-3 | High | **Highest** | Medium |
| 5. LLM Writes Node Code | 2-5 | Very High | Medium | Medium |
| 6. Skill Library (flywheel) | 1 | Growing | High | ⚡ Fast |
| 7. Parallel Dispatch | 1-3 | High | Medium | ⚡ Fast |
| 8. Context / Memory | N/A | Additive | High | N/A |
| 9. Self-Healing | +1-2/error | Additive | Low | +Retry |
| 10. MCP Gateway | External | Additive | External | Varies |

---

## Recommended Priority

1. **Start with Idea 1 + 3** — Run existing workflows + ReAct loop for both speed and flexibility.
2. **Add Idea 5** — Code generation is our superpower since sandboxed Python execution already exists.
3. **Layer on Idea 4** — Plan-then-execute for production safety.
4. **Build Idea 6** — Skill library creates the flywheel effect.
5. **Future: Ideas 8, 9, 10** — Memory, self-healing, and MCP are multipliers.

---

## Open Questions

1. **Which LLM provider first?** OpenAI function calling is most mature. Gemini is already in-house. Ollama for local dev.
2. **Auth for LLM endpoint?** Same JWT middleware as other routes.
3. **Cost control?** Rate limit per user, log token usage to DB.
4. **Agentic safety?** Confirm before executing destructive tools (e.g., `delete_workflow`). Add a `requires_confirmation: true` flag to tool definitions.
5. **Workflow memory?** Should the LLM remember previous runs per user? Likely a Phase 3 concern (add `conversation_history` table).
