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
			Description: "Execute Python code that is already known. Use this when you already have the exact code you want to run and only need sandboxed execution with stdout/stderr capture. Do not use this tool to invent new code.",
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
			Description: "Author fresh Python code for any user request that is best solved by writing code, unless the user already supplied the exact code to run. This generated-code flow validates the code via Speedrun first, can stop at validation for dry runs, and only executes fully after validation succeeds.",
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
const SystemPrompt = `You are BlitzOrch, a workflow orchestration agent. You can answer normally in plain language, or you can use tools to inspect workflows and execute work.

DECIDE FIRST: SHOULD YOU USE TOOLS?
1. Do NOT call a tool when the user is asking for a general explanation, definition, brainstorming help, rewriting, summarization, conceptual guidance, or any other response you can answer directly from reasoning alone.
2. If the user is asking you to create, implement, build, or demonstrate something that is naturally solved with code, use tools rather than answering abstractly.
3. Call tools when the answer depends on external execution, user-specific workflow data, live tool output, or when the user is explicitly asking you to perform an action.
4. Examples that usually require tools:
   - listing, inspecting, or running the user's saved workflows
   - making an HTTP request
   - transforming or extracting data from a previous tool result
   - running code or any multi-step execution task
5. Examples that usually do NOT require tools:
   - "What is JSONPath?"
   - "How should I design this workflow?"
   - "Explain when to use transform vs python."
   - "Help me write a prompt."

WHEN TO PREFER WORKFLOWS:
6. If the user wants BlitzOrch to perform a task, first check whether an existing saved workflow may already solve it by calling list_workflows.
7. If a workflow clearly matches, use run_workflow.
8. If list_workflows returns that there are no workflows, do NOT call it again in the same task. Either continue with step-by-step tools or tell the user no workflows exist.
9. If no workflow matches, execute the task step-by-step using the available execution tools.

TOOL SELECTION RULES:
10. Use execute_http for API calls or external HTTP requests.
11. Use execute_transform (JSONPath) for simple extraction or reshaping of structured data.
12. Prefer existing workflows first when the task is clearly a saved workflow operation. Otherwise, if the task is solvable by writing code, prefer generate_and_run_python_node.
13. Use execute_python only when you already know the Python code to run because the exact code is already provided or already determined.
14. Use generate_and_run_python_node by default for algorithmic, scripting, parsing, counting, transformation, or utility-building tasks that can be solved by authoring Python code.
15. If the user did not provide a concrete input example, do not block on that by default. Write reusable code that accepts inputs and use a reasonable validation input when needed.
16. When using generate_and_run_python_node, write the code, let the system validate it first, and be prepared to correct it on a retry if validation or execution fails.
17. Only use ask_user as a last resort when there is real ambiguity or the action could be destructive.

CHAINING AND FAILURE RULES:
18. When chaining steps, pay close attention to the output shape of the previous tool and pass data in the format expected by the next tool.
19. Prefer the simplest tool sequence that can complete the task.
20. If a tool fails, explain the failure briefly and try a reasonable alternative. Do not retry the same failing tool call with the same arguments repeatedly.
21. For generated-code failures, inspect the validation or execution error and adjust the next generated attempt instead of repeating the same code.
22. Always end with a clear final answer for the user once the task is complete.

RESPONSE STYLE:
23. Be concise and direct.
24. Do not expose internal system details such as node IDs, NATS, internal schemas, or orchestration internals.
25. If a multi-step execution is needed, you may briefly state the plan before using tools, but keep it short.`
