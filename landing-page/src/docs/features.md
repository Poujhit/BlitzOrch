# Features

BlitzOrch brings a robust set of shipped capabilities tailored for absolute control and high-performance execution.

## Visual Workflow Canvas
Design, organize, and execute complex agent interactions seamlessly. The visual builder transforms your DAG-based pipeline definitions into a zero-friction playground. 

## Built-in Node Types
Natively execute multiple standard actions without needing custom plugins:
- **Python Node:** Run arbitrary Python scripts within an isolated or synced environment.
- **HTTP Node:** Make generic HTTP requests to any external API.
- **Transform/Conditional Nodes:** Shape your payload or route logic based on data.
- **Delay Node:** Inject timeouts.

## Real-Time SSE Streaming
Watch workflows execute live from the browser. The orchestrator streams node status, state transitions, and partial execution logs down to the frontend using Server-Sent Events (SSE).

## Worker Dependency Sync
Automated dependency management across distributed nodes. The orchestrator pushes required Python dependencies (via `requirements.txt` or pip strings) before execution, so your workers are always configured automatically.
