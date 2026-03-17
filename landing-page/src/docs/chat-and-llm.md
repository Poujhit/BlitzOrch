# Chat & LLM Orchestration

While BlitzOrch is primarily a workflow executor, it seamlessly embeds LLM interactions natively into your UI applications via Chat Workspaces.

## Thread Modes
BlitzOrch supports distinct thread modes designed to map the orchestrator's backend execution back to visual conversational formats natively.
- **Developer Workspaces:** Build, inspect, and run DAGs sequentially in an admin-layer interface.
- **Contextual Execution:** Launch background orchestration workloads while persisting a primary chat session as the primary interaction pattern.

## Tool Execution Visibility
Because BlitzOrch treats your workflow as data down to the node level, you get out-of-the-box granular visibility. Every tool call inside a DAG node surfaces in the chat window, detailing the prompt context, model outputs, and external system returns.

## How Chat Fits the Platform
BlitzOrch doesn't enforce tight coupling between "Chat" and "Workflow." The LLM features operate as a layer over the underlying Directed Acyclic Graph. An LLM might be just one node in a larger graph—or a complete workflow can act as a single tool given back to the LLM agent.
