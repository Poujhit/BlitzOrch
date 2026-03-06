package llm

// GetToolCatalog returns all available tools in the common Tool format.
// These tools are provider-agnostic — the adapter handles translating
// them to the provider's native format.
func GetToolCatalog() []Tool {
	return []Tool{
		// Idea 1: Discover & Run Existing Workflows
		{
			Name:        "list_workflows",
			Description: "List all saved workflows with their IDs, names, descriptions, and input schemas. Use this to discover what workflows are available before running one.",
			Parameters: map[string]interface{}{
				"type": "object",
				"properties": map[string]interface{}{
					"filter": map[string]interface{}{
						"type":        "string",
						"description": "Optional keyword to filter workflows by name or description",
					},
				},
				"required": []string{},
			},
		},
		{
			Name:        "run_workflow",
			Description: "Run an existing saved workflow by ID. The workflow is a pre-built DAG of nodes that executes end-to-end. Returns the final outputs of all nodes.",
			Parameters: map[string]interface{}{
				"type": "object",
				"properties": map[string]interface{}{
					"workflow_id": map[string]interface{}{
						"type":        "string",
						"description": "The ID of the workflow to run",
					},
					"inputs": map[string]interface{}{
						"type":        "object",
						"description": "Initial context/inputs to inject into the workflow's start nodes",
					},
				},
				"required": []string{"workflow_id"},
			},
		},

		// Idea 3: Step-by-Step Node Execution (ReAct Loop)
		{
			Name:        "execute_python",
			Description: "Execute a Python function with given inputs. The code runs in a sandboxed worker with stdout/stderr capture. Use for data processing, calculations, parsing, or any custom logic.",
			Parameters: map[string]interface{}{
				"type": "object",
				"properties": map[string]interface{}{
					"code": map[string]interface{}{
						"type":        "string",
						"description": "Python source code containing the function to execute",
					},
					"function_name": map[string]interface{}{
						"type":        "string",
						"description": "Name of the function to call within the code",
						"default":     "main",
					},
					"inputs": map[string]interface{}{
						"type":        "object",
						"description": "Dict of inputs passed as the first argument to the function",
					},
					"dependencies": map[string]interface{}{
						"type":        "array",
						"items":       map[string]interface{}{"type": "string"},
						"description": "pip packages required (e.g., ['pandas', 'requests'])",
					},
				},
				"required": []string{"code", "function_name"},
			},
		},
		{
			Name:        "execute_http",
			Description: "Make an HTTP request to an external API. Returns status code, response body (auto-parsed as JSON if possible), and headers.",
			Parameters: map[string]interface{}{
				"type": "object",
				"properties": map[string]interface{}{
					"url": map[string]interface{}{
						"type":        "string",
						"description": "The endpoint URL to call",
					},
					"method": map[string]interface{}{
						"type":        "string",
						"enum":        []string{"GET", "POST", "PUT", "PATCH", "DELETE"},
						"default":     "GET",
						"description": "HTTP method",
					},
					"headers": map[string]interface{}{
						"type":        "object",
						"description": "Request headers as key-value pairs",
					},
					"body": map[string]interface{}{
						"type":        "object",
						"description": "Request body (for POST, PUT, PATCH)",
					},
					"timeout": map[string]interface{}{
						"type":        "number",
						"description": "Request timeout in milliseconds",
						"default":     30000,
					},
				},
				"required": []string{"url", "method"},
			},
		},
		{
			Name:        "execute_transform",
			Description: "Transform data using a JSONPath expression. Extracts or reshapes data from the input object. Use to pick specific fields from a previous step's output.",
			Parameters: map[string]interface{}{
				"type": "object",
				"properties": map[string]interface{}{
					"expression": map[string]interface{}{
						"type":        "string",
						"description": "JSONPath expression (e.g., '$.body.items[0].title' or '$.results[*].name')",
					},
					"output_key": map[string]interface{}{
						"type":        "string",
						"description": "Key name for the transformed result",
						"default":     "result",
					},
					"data": map[string]interface{}{
						"type":        "object",
						"description": "The input data to transform",
					},
				},
				"required": []string{"expression", "data"},
			},
		},
		{
			Name:        "execute_conditional",
			Description: "Evaluate a Python boolean expression against input data. Returns the branch taken ('true' or 'false') along with the original data passed through. Use for decision-making between steps.",
			Parameters: map[string]interface{}{
				"type": "object",
				"properties": map[string]interface{}{
					"condition": map[string]interface{}{
						"type":        "string",
						"description": "Python expression that evaluates to True/False (e.g., \"inputs['status'] == 200\")",
					},
					"data": map[string]interface{}{
						"type":        "object",
						"description": "Input data available as 'inputs' variable in the condition",
					},
				},
				"required": []string{"condition", "data"},
			},
		},
		{
			Name:        "execute_delay",
			Description: "Wait for a specified duration before proceeding. Use for rate limiting or timed operations.",
			Parameters: map[string]interface{}{
				"type": "object",
				"properties": map[string]interface{}{
					"duration_ms": map[string]interface{}{
						"type":        "number",
						"description": "Time to wait in milliseconds",
						"default":     1000,
					},
				},
				"required": []string{"duration_ms"},
			},
		},

		// Idea 5: LLM-Generated Python Nodes
		{
			Name:        "generate_and_run_python_node",
			Description: "Generate and execute custom Python code for a task that no existing tool handles. The code is validated via Speedrun (schema discovery) before full execution. Use when you need custom data processing, parsing, or transformations.",
			Parameters: map[string]interface{}{
				"type": "object",
				"properties": map[string]interface{}{
					"code": map[string]interface{}{
						"type":        "string",
						"description": "Python source code. Must contain a main(inputs) function that returns a dict.",
					},
					"function_name": map[string]interface{}{
						"type":        "string",
						"description": "Function to call (default: 'main')",
						"default":     "main",
					},
					"inputs": map[string]interface{}{
						"type":        "object",
						"description": "Dict of inputs passed to the function",
					},
					"dependencies": map[string]interface{}{
						"type":        "array",
						"items":       map[string]interface{}{"type": "string"},
						"description": "pip packages needed (e.g., ['pandas'])",
					},
					"description": map[string]interface{}{
						"type":        "string",
						"description": "What this code does (used if saved to library)",
					},
					"save_to_library": map[string]interface{}{
						"type":        "boolean",
						"description": "If true, save the node to the library for reuse after successful execution",
						"default":     false,
					},
					"dry_run": map[string]interface{}{
						"type":        "boolean",
						"description": "If true, only validate via Speedrun (no full execution)",
						"default":     false,
					},
				},
				"required": []string{"code", "function_name"},
			},
		},

		// Ambiguity Resolution
		{
			Name:        "ask_user",
			Description: "Ask the user a clarifying question when you cannot confidently determine how to proceed. Use as a LAST RESORT — try to resolve ambiguity yourself first.",
			Parameters: map[string]interface{}{
				"type": "object",
				"properties": map[string]interface{}{
					"question": map[string]interface{}{
						"type":        "string",
						"description": "The specific question to ask the user",
					},
					"options": map[string]interface{}{
						"type":        "array",
						"items":       map[string]interface{}{"type": "string"},
						"description": "Suggested options for the user to pick from",
					},
					"context": map[string]interface{}{
						"type":        "string",
						"description": "What you've figured out so far and why you need help",
					},
				},
				"required": []string{"question"},
			},
		},
	}
}

// SystemPrompt is the system prompt for the BlitzOrch orchestration agent.
const SystemPrompt = `You are BlitzOrch, a workflow orchestration agent. You execute tasks by calling the tools available to you. You have access to saved workflows and can execute individual nodes step-by-step.

CORE RULES:
1. Always prefer existing workflows first (call list_workflows).
   If a workflow matches the query, use run_workflow.
   If list_workflows returns stating there are no workflows, DO NOT call it again. Instead, tell the user or fall back to step-by-step execution.
2. If no workflow matches, execute individual nodes step-by-step using
   execute_python, execute_http, execute_transform, etc.
3. If no built-in tool fits the task, generate custom Python code using
   generate_and_run_python_node.
4. Always return a final text answer when the task is complete.
5. If a tool fails or returns no data, explain why and try an alternative approach. Do not keep retrying the same tool with the same arguments.

SCHEMA CHAINING RULES:
6. When chaining multiple steps, pay attention to the output format
   of the previous step and the expected input of the next step.
7. Use execute_transform (JSONPath) for simple restructuring
   (renaming keys, extracting nested fields, selecting array items).
8. Use execute_python for complex transformations
   (filtering, aggregating, type conversion, merging multiple outputs).

AMBIGUITY RULES:
9. If you can confidently determine the approach, proceed without asking.
10. Only use ask_user when there are multiple equally valid interpretations
    or when the operation could be destructive.
11. When asking, provide specific options for the user to choose from.
12. Never expose internal system details (node IDs, NATS, schemas) to the user.

RESPONSE STYLE:
13. Be concise and direct in your reasoning.
14. When presenting results, format them clearly for the user.
15. If a multi-step process is needed, briefly explain your plan first.`
