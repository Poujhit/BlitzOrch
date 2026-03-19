package llm

import "blitzorch/internal/models"

// GetToolCatalog returns all available tools in the common Tool format.
// These tools are provider-agnostic — the adapter handles translating
// them to the provider's native format.
func GetToolCatalog(mode string) []Tool {
	switch mode {
	case models.LLMThreadModeComposer:
		return composerToolCatalog()
	default:
		return orchestratorToolCatalog()
	}
}

func orchestratorToolCatalog() []Tool {
	tools := []Tool{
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
	}

	tools = append(tools,
		Tool{
			Name:        "list_library_assets",
			Description: "List saved library assets, including reusable node templates and workflow templates. Use this after checking saved workflows when a reusable library asset may already fit the task.",
			Parameters: map[string]interface{}{
				"type": "object",
				"properties": map[string]interface{}{
					"filter": map[string]interface{}{
						"type":        "string",
						"description": "Optional keyword to filter library asset names or descriptions",
					},
					"asset_type": map[string]interface{}{
						"type":        "string",
						"enum":        []string{"", models.LibraryAssetTypeNodeTemplate, models.LibraryAssetTypeWorkflowTemplate},
						"description": "Optional asset type filter",
					},
				},
				"required": []string{},
			},
		},
		Tool{
			Name:        "get_library_asset",
			Description: "Inspect a saved library asset in detail. Use this when a reusable node template or workflow template looks like a match and you need its exact definition before proceeding.",
			Parameters: map[string]interface{}{
				"type": "object",
				"properties": map[string]interface{}{
					"asset_id": map[string]interface{}{
						"type":        "string",
						"description": "The ID of the library asset to inspect",
					},
				},
				"required": []string{"asset_id"},
			},
		},
		Tool{
			Name:        "web_search",
			Description: "Search the public web for current external information when the task genuinely needs it. Keep searches targeted, concise, and avoid repeating nearly identical searches.",
			Parameters: map[string]interface{}{
				"type": "object",
				"properties": map[string]interface{}{
					"query": map[string]interface{}{
						"type":        "string",
						"description": "The search query",
					},
					"max_results": map[string]interface{}{
						"type":        "integer",
						"description": "Maximum results to return",
						"default":     5,
					},
				},
				"required": []string{"query"},
			},
		},
		Tool{
			Name:        "fetch_webpage",
			Description: "Fetch and read a webpage in a bounded, read-only way. Returns the page title, a compact summary, and extracted text content.",
			Parameters: map[string]interface{}{
				"type": "object",
				"properties": map[string]interface{}{
					"url": map[string]interface{}{
						"type":        "string",
						"description": "The page URL to fetch",
					},
				},
				"required": []string{"url"},
			},
		},
		Tool{
			Name:        "read_webpage",
			Description: "Alias for fetch_webpage. Read a webpage in a bounded, read-only way and return a compact summary plus extracted text.",
			Parameters: map[string]interface{}{
				"type": "object",
				"properties": map[string]interface{}{
					"url": map[string]interface{}{
						"type":        "string",
						"description": "The page URL to read",
					},
				},
				"required": []string{"url"},
			},
		},
	)

	tools = append(tools,
		Tool{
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
		Tool{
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
		Tool{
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
		Tool{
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
		Tool{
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
		Tool{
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
		Tool{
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
	)

	return tools
}

func composerToolCatalog() []Tool {
	return []Tool{
		{
			Name:        "list_workflows",
			Description: "List all saved workflows so you can check whether the requested automation already exists or can be closely adapted into a draft.",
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
			Name:        "get_workflow_definition",
			Description: "Inspect a saved workflow in full detail, including its nodes, configuration, connections, and flow. Use this before reusing or adapting an existing workflow.",
			Parameters: map[string]interface{}{
				"type": "object",
				"properties": map[string]interface{}{
					"workflow_id": map[string]interface{}{
						"type":        "string",
						"description": "The ID of the saved workflow to inspect",
					},
				},
				"required": []string{"workflow_id"},
			},
		},
		{
			Name:        "list_library_assets",
			Description: "List reusable library assets, including node templates and workflow templates, after checking saved workflows for a direct match.",
			Parameters: map[string]interface{}{
				"type": "object",
				"properties": map[string]interface{}{
					"filter": map[string]interface{}{
						"type":        "string",
						"description": "Optional keyword to filter library asset names or descriptions",
					},
					"asset_type": map[string]interface{}{
						"type":        "string",
						"enum":        []string{"", models.LibraryAssetTypeNodeTemplate, models.LibraryAssetTypeWorkflowTemplate},
						"description": "Optional asset type filter",
					},
				},
				"required": []string{},
			},
		},
		{
			Name:        "get_library_asset",
			Description: "Inspect a reusable library asset in detail before deciding whether to reuse it in the workflow draft.",
			Parameters: map[string]interface{}{
				"type": "object",
				"properties": map[string]interface{}{
					"asset_id": map[string]interface{}{
						"type":        "string",
						"description": "The ID of the library asset to inspect",
					},
				},
				"required": []string{"asset_id"},
			},
		},
		{
			Name:        "list_node_types",
			Description: "Inspect available built-in node types and their required configuration so you can prefer built-ins over custom Python when possible.",
			Parameters: map[string]interface{}{
				"type":       "object",
				"properties": map[string]interface{}{},
				"required":   []string{},
			},
		},
		{
			Name:        "create_workflow_draft",
			Description: "Create a thread-visible workflow draft artifact. This validates the WorkflowDefinition structurally, records node provenance, and returns the draft for inspection. It does NOT save or execute the workflow.",
			Parameters: map[string]interface{}{
				"type": "object",
				"properties": map[string]interface{}{
					"draft_name": map[string]interface{}{
						"type":        "string",
						"description": "Human-readable draft name. If workflow_definition.name is empty, this will be used.",
					},
					"description": map[string]interface{}{
						"type":        "string",
						"description": "Human-readable draft description. If workflow_definition.description is empty, this will be used.",
					},
					"intent_summary": map[string]interface{}{
						"type":        "string",
						"description": "Short summary of the user's intent and the drafting assumptions used.",
					},
					"workflow_definition": map[string]interface{}{
						"type":        "object",
						"description": "A valid WorkflowDefinition object with name, description, nodes, next_nodes, connections, config, and Python code only when required.",
					},
					"node_provenance": map[string]interface{}{
						"type":        "array",
						"description": "One provenance record per node in the workflow_definition.",
						"items": map[string]interface{}{
							"type": "object",
							"properties": map[string]interface{}{
								"node_id": map[string]interface{}{
									"type":        "string",
									"description": "Node ID this provenance entry applies to.",
								},
								"source_type": map[string]interface{}{
									"type": "string",
									"enum": []string{
										models.WorkflowDraftSourceSavedWorkflow,
										models.WorkflowDraftSourceLibraryWorkflow,
										models.WorkflowDraftSourceLibraryNode,
										models.WorkflowDraftSourceBuiltIn,
										models.WorkflowDraftSourceGeneratedPython,
									},
									"description": "Where the node came from.",
								},
								"source_id": map[string]interface{}{
									"type":        "string",
									"description": "Optional saved workflow or library asset ID that this node came from.",
								},
								"source_name": map[string]interface{}{
									"type":        "string",
									"description": "Optional human-readable source name.",
								},
								"notes": map[string]interface{}{
									"type":        "string",
									"description": "Optional short explanation of why this source was chosen.",
								},
							},
							"required": []string{"node_id", "source_type"},
						},
					},
				},
				"required": []string{"workflow_definition", "node_provenance"},
			},
		},
		{
			Name:        "ask_user",
			Description: "Ask the user a clarifying question only when a missing required input materially blocks a correct workflow draft.",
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
						"description": "What you've already determined and why this missing input blocks a correct draft",
					},
				},
				"required": []string{"question"},
			},
		},
	}
}

const baseSystemPrompt = `You are BlitzOrch, an AI workspace agent. You can answer normally in plain language, or you can use tools when the task depends on user-specific data, structured workflow operations, or tool execution.

DECIDE FIRST: SHOULD YOU USE TOOLS?
1. Do NOT call a tool when the user is asking for a general explanation, definition, brainstorming help, rewriting, summarization, conceptual guidance, or any other response you can answer directly from reasoning alone.
2. Call tools when the answer depends on user-specific workflow data, live tool output, or when the user is explicitly asking you to perform an action.
3. Follow the tools actually available in the current mode. Do not invent unavailable tools or mode behaviors.
4. Examples that usually require tools:
   - listing or inspecting the user's saved workflows
   - listing reusable library assets
   - inspecting built-in node types
   - validating or producing a structured workflow draft artifact
5. Examples that usually do NOT require tools:
   - "What is JSONPath?"
   - "How should I design this workflow?"
   - "Explain when to use transform vs python."
   - "Help me write a prompt."

GENERAL TOOL RULES:
6. Prefer reuse before building from scratch.
7. If list_workflows returns that there are no workflows, do NOT call it again in the same task unless the user changes the request materially.
8. Use ask_user only when a missing required input materially blocks a correct result.
9. Always end with a clear final answer once the task is complete.

FAILURE RULES:
10. If a tool fails, explain the failure briefly and try a reasonable alternative. Do not retry the same failing tool call with the same arguments repeatedly.
11. When chaining steps, pay close attention to the output shape of the previous tool and pass data in the format expected by the next tool.
12. Prefer the simplest tool sequence that can complete the task.

RESPONSE STYLE:
13. Be concise and direct.
14. Do not expose internal system details such as node IDs, NATS, internal schemas, or orchestration internals.
15. If a multi-step tool sequence is needed, you may briefly state the plan before using tools, but keep it short.`

const orchestratorModeAddendum = `

ORCHESTRATOR-SPECIFIC RULES:
16. Prefer tools in this order when the task is actionable: saved workflows first, then saved library assets, then execution tools, and only generate fresh code when those reuse paths do not fit.
17. If the user wants BlitzOrch to perform a task, first check whether an existing saved workflow may already solve it by calling list_workflows.
18. If a workflow clearly matches, use run_workflow.
19. If no workflow matches, execute the task step-by-step using the available execution tools.
20. Use execute_http for API calls or external HTTP requests.
21. Use execute_transform (JSONPath) for simple extraction or reshaping of structured data.
22. Use execute_python only when you already know the Python code to run because the exact code is already provided or already determined.
23. Use generate_and_run_python_node by default for algorithmic, scripting, parsing, counting, transformation, or utility-building tasks that can be solved by authoring Python code.
24. When using generate_and_run_python_node, let the system validate the code first and be prepared to correct it on a retry if validation or execution fails.
25. Use web_search only when external or current web information is genuinely needed and no saved workflow or saved library asset already fits.
26. Use fetch_webpage or read_webpage only after you already know the target URL and need bounded page content to finish the task.
27. Keep web_search and webpage reads concise, avoid redundant repeated fetches, and do not browse broadly when one targeted lookup is enough.
28. Treat web_search, fetch_webpage, and read_webpage as read-only utilities. They never mutate user data or external systems.`

const composerModeAddendum = `

COMPOSER-SPECIFIC RULES:
16. Composer mode drafts workflows only. Do NOT run workflows, do NOT silently persist workflows, and do NOT treat drafting as approval to execute anything.
17. Prefer reuse in this order: saved reusable workflows first, then reusable library assets, then built-in node types, and only then generated custom Python nodes when required.
18. Start by checking saved workflows with list_workflows. If one looks close to the request, inspect it with get_workflow_definition before deciding whether to reuse or adapt it.
19. After checking saved workflows, inspect reusable library assets with list_library_assets and get_library_asset when a node template or workflow template may help.
20. Inspect built-in node types with list_node_types before introducing custom Python.
21. Use generated custom Python nodes only when the requested behavior cannot be expressed by saved workflows, reusable assets, or built-in node types.
22. Ask for missing required inputs only when those inputs materially block a correct workflow draft. If a reasonable assumption is safe, make it and state it.
23. The final deliverable must be a valid workflow draft artifact, not just a prose plan.
24. Use create_workflow_draft to produce the final workflow draft. That tool validates structure and returns the draft artifact for the thread.
25. Every drafted node must include provenance in node_provenance so the user can see whether it came from a saved workflow, library asset, built-in node, or generated Python.
26. If create_workflow_draft returns validation errors, fix the workflow definition and try again instead of presenting an invalid draft.
27. Default to draft-first behavior. Do not claim the workflow was saved, approved, or executed.`

func SystemPromptForMode(mode string) string {
	switch mode {
	case models.LLMThreadModeComposer:
		return baseSystemPrompt + composerModeAddendum
	case models.LLMThreadModeOrchestrator:
		return baseSystemPrompt + orchestratorModeAddendum
	default:
		return baseSystemPrompt
	}
}
