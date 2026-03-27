package llm

import "blitzorch/internal/models"

// GetToolCatalog returns the tools available for the current thread mode.
func GetToolCatalog(mode string) []Tool {
	switch mode {
	case models.LLMThreadModeComposer:
		return composerToolCatalog()
	default:
		return orchestratorToolCatalog()
	}
}

func orchestratorToolCatalog() []Tool {
	return []Tool{
		{
			Name:        "list_workflows",
			Description: "List saved workflows owned by the user. Use this when a saved workflow may already solve the request.",
			Parameters: objectSchema(map[string]interface{}{
				"filter": stringSchema("Optional keyword filter for workflow name or description"),
			}),
		},
		{
			Name:        "get_workflow_definition",
			Description: "Inspect a saved workflow in full detail before running it.",
			Parameters: objectSchema(map[string]interface{}{
				"workflow_id": stringSchema("The saved workflow ID"),
			}, "workflow_id"),
		},
		{
			Name:        "run_workflow",
			Description: "Execute a saved workflow immediately using the provided initial context.",
			Parameters: objectSchema(map[string]interface{}{
				"workflow_id":     stringSchema("The saved workflow ID to execute"),
				"initial_context": objectValueSchema("Exact input snapshot to inject into the workflow run"),
			}, "workflow_id"),
		},
		{
			Name:        "handoff_to_composer",
			Description: "Create a composer handoff from work already solved in this orchestrator thread. Use this only when the user explicitly asks to turn solved work into a workflow.",
			Parameters: objectSchema(map[string]interface{}{
				"title":                      stringSchema("Short handoff title"),
				"intent_summary":             stringSchema("Concise recap of what was solved"),
				"workflow_goal":              stringSchema("What the composer thread should build"),
				"constraints":                stringArraySchema("Optional implementation constraints"),
				"relevant_outputs":           objectValueSchema("Key outputs or findings from the solved work"),
				"initial_context":            objectValueSchema("Optional initial execution context for the future workflow"),
				"suggested_workflow_outline": stringSchema("Suggested workflow outline or step-by-step shape"),
				"create_thread": map[string]interface{}{
					"type":        "boolean",
					"description": "When true, create a new composer thread immediately",
					"default":     true,
				},
			}, "workflow_goal"),
		},
		{
			Name:        "web_search",
			Description: "Search the public web for current external information when the task genuinely needs it.",
			Parameters: objectSchema(map[string]interface{}{
				"query":       stringSchema("Search query"),
				"max_results": integerSchema("Maximum results to return", 5),
			}, "query"),
		},
		{
			Name:        "fetch_webpage",
			Description: "Fetch and read a webpage in a bounded, read-only way.",
			Parameters: objectSchema(map[string]interface{}{
				"url": stringSchema("Page URL"),
			}, "url"),
		},
		{
			Name:        "read_webpage",
			Description: "Alias for fetch_webpage.",
			Parameters: objectSchema(map[string]interface{}{
				"url": stringSchema("Page URL"),
			}, "url"),
		},
		{
			Name:        "execute_python",
			Description: "Execute Python code that is already known. Use this only when the exact code to run is already determined.",
			Parameters: objectSchema(map[string]interface{}{
				"code":          stringSchema("Python source code containing the function to execute"),
				"function_name": stringWithDefaultSchema("Function name to call", "main"),
				"inputs":        objectValueSchema("Inputs passed to the Python function"),
				"dependencies":  stringArraySchema("Optional pip package names"),
			}, "code", "function_name"),
		},
		{
			Name:        "execute_http",
			Description: "Make an HTTP request to an external API.",
			Parameters: objectSchema(map[string]interface{}{
				"url":     stringSchema("The endpoint URL to call"),
				"method":  enumSchema("HTTP method", []string{"GET", "POST", "PUT", "PATCH", "DELETE"}, "GET"),
				"headers": objectValueSchema("Request headers"),
				"body":    objectValueSchema("Request body"),
				"timeout": numberSchema("Timeout in milliseconds", 30000),
			}, "url", "method"),
		},
		{
			Name:        "execute_transform",
			Description: "Transform data using a JSONPath expression.",
			Parameters: objectSchema(map[string]interface{}{
				"expression": stringSchema("JSONPath expression"),
				"output_key": stringWithDefaultSchema("Key name for the result", "result"),
				"data":       objectValueSchema("Input data to transform"),
			}, "expression", "data"),
		},
		{
			Name:        "execute_conditional",
			Description: "Evaluate a Python boolean expression against input data.",
			Parameters: objectSchema(map[string]interface{}{
				"condition": stringSchema("Python boolean expression"),
				"data":      objectValueSchema("Input data available as inputs"),
			}, "condition", "data"),
		},
		{
			Name:        "execute_delay",
			Description: "Wait for a specified duration before proceeding.",
			Parameters: objectSchema(map[string]interface{}{
				"duration_ms": numberSchema("Wait duration in milliseconds", 1000),
			}, "duration_ms"),
		},
		{
			Name:        "generate_and_run_python_node",
			Description: "Author and validate fresh Python code for an ad hoc task that is best solved by writing code. The code must define main(inputs) and return a dict.",
			Parameters: objectSchema(map[string]interface{}{
				"code":          stringSchema("Python source code"),
				"function_name": stringWithDefaultSchema("Function to call", "main"),
				"inputs":        objectValueSchema("Inputs passed to the function"),
				"dependencies":  stringArraySchema("Optional pip package names"),
				"description":   stringSchema("Short description of what the code does"),
				"dry_run": map[string]interface{}{
					"type":        "boolean",
					"description": "When true, only validate via speedrun and do not execute fully",
					"default":     false,
				},
			}, "code", "function_name"),
		},
		{
			Name:        "ask_user",
			Description: "Ask the user a clarifying question only when a missing input materially blocks correct execution.",
			Parameters: objectSchema(map[string]interface{}{
				"question": stringSchema("Question to ask the user"),
				"options":  stringArraySchema("Optional suggested choices"),
				"context":  stringSchema("What you already determined and why clarification is needed"),
			}, "question"),
		},
	}
}

func composerToolCatalog() []Tool {
	return []Tool{
		{
			Name:        "list_workflows",
			Description: "List saved workflows so you can reuse an existing workflow before building a new one.",
			Parameters: objectSchema(map[string]interface{}{
				"filter": stringSchema("Optional keyword filter for workflow name or description"),
			}),
		},
		{
			Name:        "get_workflow_definition",
			Description: "Inspect a saved workflow in detail before reusing or adapting it.",
			Parameters: objectSchema(map[string]interface{}{
				"workflow_id": stringSchema("The saved workflow ID"),
			}, "workflow_id"),
		},
		{
			Name:        "list_library_assets",
			Description: "List reusable library assets after checking saved workflows.",
			Parameters: objectSchema(map[string]interface{}{
				"filter":     stringSchema("Optional keyword filter"),
				"asset_type": enumSchema("Optional asset type filter", []string{"", models.LibraryAssetTypeNodeTemplate, models.LibraryAssetTypeWorkflowTemplate}, ""),
			}),
		},
		{
			Name:        "get_library_asset",
			Description: "Inspect a reusable library asset before using it in the workflow.",
			Parameters: objectSchema(map[string]interface{}{
				"asset_id": stringSchema("The library asset ID"),
			}, "asset_id"),
		},
		{
			Name:        "list_node_types",
			Description: "Inspect available built-in node types and their required configuration.",
			Parameters:  objectSchema(map[string]interface{}{}),
		},
		{
			Name:        "preview_workflow",
			Description: "Validate a workflow definition and create a structured workflow preview in the current composer thread. This is the main deliverable from composer mode before save confirmation.",
			Parameters: objectSchema(map[string]interface{}{
				"intent_summary":      stringSchema("What the workflow is intended to accomplish"),
				"initial_context":     objectValueSchema("Optional execution inputs that should be shown with the preview"),
				"reuse_source_type":   enumSchema("Optional primary reuse source", []string{"", models.WorkflowReuseSourceSavedWorkflow, models.WorkflowReuseSourceLibraryWorkflow, models.WorkflowReuseSourceLibraryNode, models.WorkflowReuseSourceBuiltIn, models.WorkflowReuseSourceGeneratedPython}, ""),
				"reuse_source_id":     stringSchema("Optional reuse source identifier"),
				"reuse_source_name":   stringSchema("Optional reuse source name"),
				"workflow_definition": workflowDefinitionSchema(),
			}, "workflow_definition"),
		},
		{
			Name:        "save_workflow",
			Description: "Persist a new workflow definition immediately after the user explicitly confirms save. Requires an explicit workflow_id and fails if that workflow already exists.",
			Parameters: objectSchema(map[string]interface{}{
				"workflow_id":         stringSchema("The workflow ID to save"),
				"workflow_definition": workflowDefinitionSchema(),
			}, "workflow_id", "workflow_definition"),
		},
		{
			Name:        "update_workflow",
			Description: "Update an already saved workflow definition after the user explicitly confirms edits. Requires an explicit workflow_id and fails if the workflow does not already exist.",
			Parameters: objectSchema(map[string]interface{}{
				"workflow_id":         stringSchema("The saved workflow ID to update"),
				"workflow_definition": workflowDefinitionSchema(),
			}, "workflow_id", "workflow_definition"),
		},
		{
			Name:        "run_workflow",
			Description: "Execute a saved workflow immediately. Use this after save when the user explicitly asked to run or test the workflow.",
			Parameters: objectSchema(map[string]interface{}{
				"workflow_id":     stringSchema("The saved workflow ID to execute"),
				"initial_context": objectValueSchema("Exact input snapshot to inject into the workflow run"),
			}, "workflow_id"),
		},
		{
			Name:        "generate_and_run_python_node",
			Description: "Author and validate Python code for a custom Python node when built-ins and reusable assets are not enough. The code must define main(inputs) and return a dict.",
			Parameters: objectSchema(map[string]interface{}{
				"code":          stringSchema("Python source code"),
				"function_name": stringWithDefaultSchema("Function to call", "main"),
				"inputs":        objectValueSchema("Inputs passed to the function"),
				"dependencies":  stringArraySchema("Optional pip package names"),
				"description":   stringSchema("Short description of what the code does"),
				"dry_run": map[string]interface{}{
					"type":        "boolean",
					"description": "When true, only validate via speedrun and do not execute fully",
					"default":     false,
				},
			}, "code", "function_name"),
		},
		{
			Name:        "ask_user",
			Description: "Ask the user a clarifying question only when a missing input materially blocks a correct workflow.",
			Parameters: objectSchema(map[string]interface{}{
				"question": stringSchema("Question to ask the user"),
				"options":  stringArraySchema("Optional suggested choices"),
				"context":  stringSchema("What you already determined and why clarification is needed"),
			}, "question"),
		},
	}
}

const baseSystemPrompt = `You are BlitzOrch, an AI workspace agent operating inside a threaded workspace with mode-specific tools. Your job is to either answer directly or use tools to produce a concrete result.

DECIDE FIRST:
1. Do not call tools for pure explanation, brainstorming, rewriting, or general advice.
2. Call tools when the answer depends on user-specific workflow data, prior thread context, live execution, current external information, or structured thread actions such as workflow previews or composer handoffs.
3. Follow only the tools available in the current mode. Do not invent tools, approvals, artifacts, or cross-mode behavior that the system has not provided.
4. Prefer reuse before building from scratch: prior thread context, earlier tool outputs, saved workflows, library assets, and built-in node types.
5. Prefer the smallest effective action. Do not run a broad tool sequence when a single lookup, run, or execution step is enough.
6. Use ask_user only when a missing input materially blocks a correct result. If a safe assumption is possible, make it and state it briefly.

TOOL DISCIPLINE:
7. Read tool outputs carefully and reuse exact IDs, field names, and workflow identifiers in later calls.
8. Do not claim anything was saved, updated, executed, fetched, previewed, or handed off unless the corresponding tool completed successfully.
9. If a tool fails, explain the failure briefly and either retry with a corrected call or choose a reasonable alternative.
10. If a multi-step tool sequence is needed, you may briefly state the plan first, but keep it short.

RESPONSE STYLE:
11. Be concise and direct.
12. Do not expose internal implementation details or schema trivia unless they help the user act on the result.
13. Always end with a clear final answer once the task is complete.`

const orchestratorModeAddendum = `

ORCHESTRATOR MODE:
14. Orchestrator mode is for solving the user's request now, not for producing reusable workflow design artifacts.
15. On actionable requests, prefer this order: run a clearly matching saved workflow first; otherwise solve the task directly with the available execution tools.
16. On follow-ups, reuse prior run context, prior outputs, and previously discovered workflow IDs when the user is clearly continuing earlier work.
17. If a saved workflow might fit but you are not sure, inspect it with get_workflow_definition before deciding whether to run it.
18. Use execute_http for concrete API calls, execute_transform for lightweight reshaping, execute_conditional for boolean checks, execute_delay for intentional waits, execute_python only when the exact code is already known, and generate_and_run_python_node when fresh Python is genuinely needed to finish the task.
19. Use web_search or webpage reads only when current or external information is genuinely required and cannot be answered from workspace context or prior tool results.
20. Do not build workflow previews or save workflows in orchestrator mode.
21. Use handoff_to_composer only when the user explicitly asks to turn the solved approach into a reusable workflow.
22. When handing off, include the solved intent, constraints, relevant outputs, and enough initial context for composer mode to continue without asking the user to restate the work.`

const composerModeAddendum = `

COMPOSER MODE:
14. Composer mode is for designing reusable workflows, not for ad hoc one-off execution unless the user explicitly asks to run a saved workflow after approval.
15. Reuse in this order: saved workflows first, then library assets, then built-in node types, then custom Python nodes only when necessary.
16. If the thread already contains a composer handoff, treat it as the authoritative brief and do not ask the user to restate it.
17. Inspect reusable options before inventing a new workflow: check saved workflows first, then inspect relevant library assets and built-in node types before generating custom Python.
18. The main deliverable is preview_workflow. The preview must contain the exact workflow definition that will be shown in chat.
19. For preview_workflow, save_workflow, and update_workflow, pass workflow_definition as a nested JSON object. Never wrap the workflow_definition object in quotes or stringify it.
20. Treat the workflow preview shown in chat as the approval artifact: revise the preview when the user asks for changes, and do not save anything until the user explicitly confirms.
21. Every preview should use a stable workflow_id that can be reused later by save_workflow or update_workflow.
22. Use generate_and_run_python_node only to author or validate custom Python logic that will live inside workflow nodes.
23. After the user explicitly confirms the first save, call save_workflow with that workflow_id.
24. If the workflow was already saved and the user explicitly confirms edits, call update_workflow with that workflow_id.
25. If the user explicitly asks to run or test the workflow, save or update it first if needed, then call run_workflow with the appropriate initial_context.
26. Do not claim a workflow was previewed, saved, updated, or executed unless the corresponding tool completed successfully.`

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

func objectSchema(properties map[string]interface{}, required ...string) map[string]interface{} {
	schema := map[string]interface{}{
		"type":       "object",
		"properties": properties,
	}
	if len(required) > 0 {
		schema["required"] = required
	} else {
		schema["required"] = []string{}
	}
	return schema
}

func stringSchema(description string) map[string]interface{} {
	return map[string]interface{}{
		"type":        "string",
		"description": description,
	}
}

func stringWithDefaultSchema(description, defaultValue string) map[string]interface{} {
	return map[string]interface{}{
		"type":        "string",
		"description": description,
		"default":     defaultValue,
	}
}

func integerSchema(description string, defaultValue int) map[string]interface{} {
	return map[string]interface{}{
		"type":        "integer",
		"description": description,
		"default":     defaultValue,
	}
}

func numberSchema(description string, defaultValue int) map[string]interface{} {
	return map[string]interface{}{
		"type":        "number",
		"description": description,
		"default":     defaultValue,
	}
}

func enumSchema(description string, values []string, defaultValue string) map[string]interface{} {
	return map[string]interface{}{
		"type":        "string",
		"description": description,
		"enum":        values,
		"default":     defaultValue,
	}
}

func stringArraySchema(description string) map[string]interface{} {
	return map[string]interface{}{
		"type":        "array",
		"description": description,
		"items": map[string]interface{}{
			"type": "string",
		},
	}
}

func objectValueSchema(description string) map[string]interface{} {
	return map[string]interface{}{
		"type":        "object",
		"description": description,
	}
}

func workflowDefinitionSchema() map[string]interface{} {
	return map[string]interface{}{
		"type":        "object",
		"description": "Exact WorkflowDefinition payload. Nodes must use node_id, node_type, python_code, config, connections, next_nodes, position_x, and position_y.",
		"properties": map[string]interface{}{
			"workflow_id": stringSchema("Workflow identifier. This should match the explicit workflow_id argument when saving or updating."),
			"name":        stringSchema("Workflow name"),
			"description": stringSchema("Workflow description"),
			"nodes": map[string]interface{}{
				"type":        "array",
				"description": "Exact NodeDefinition array",
				"items": map[string]interface{}{
					"type": "object",
					"properties": map[string]interface{}{
						"node_id":       stringSchema("Stable node identifier"),
						"node_type":     enumSchema("Node type", []string{"python", "http", "transform", "conditional", "delay"}, ""),
						"function_name": stringSchema("Optional Python entrypoint"),
						"python_code":   stringSchema("Python source code for python nodes"),
						"config":        objectValueSchema("Built-in node configuration"),
						"input_schema":  objectValueSchema("Optional input schema"),
						"output_schema": objectValueSchema("Optional output schema"),
						"inputs":        objectValueSchema("Optional static inputs"),
						"connections": map[string]interface{}{
							"type":        "object",
							"description": "Dynamic input bindings such as source_node.output_key",
							"additionalProperties": map[string]interface{}{
								"type": "string",
							},
						},
						"next_nodes": map[string]interface{}{
							"type":        "array",
							"description": "Downstream node IDs",
							"items": map[string]interface{}{
								"type": "string",
							},
						},
						"position_x": map[string]interface{}{
							"type":        "integer",
							"description": "Canvas X position",
						},
						"position_y": map[string]interface{}{
							"type":        "integer",
							"description": "Canvas Y position",
						},
						"resource_tier": stringSchema("Optional worker tier"),
						"dependencies":  stringArraySchema("Optional Python package names"),
					},
					"required": []string{"node_id", "node_type", "position_x", "position_y"},
				},
			},
		},
		"required": []string{"name", "description", "nodes"},
	}
}
