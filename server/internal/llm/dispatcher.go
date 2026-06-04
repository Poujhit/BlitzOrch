package llm

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"blitzorch/internal/config"
	"blitzorch/internal/executor"
	"blitzorch/internal/logging"
	"blitzorch/internal/models"
	"blitzorch/internal/state"
	"blitzorch/internal/workflow"
)

// Dispatcher routes tool calls from the LLM to the correct handler.
// It wraps existing handlers (workflow manager, state manager, NATS client)
// without modifying them — creating synthetic requests where needed.
type Dispatcher struct {
	workflowManager *workflow.Manager
	stateManager    *state.Manager
	executorManager *executor.Manager
	natsClient      *executor.NATSClient
	webService      *WebService
}

// NewDispatcher creates a new tool call dispatcher.
func NewDispatcher(
	cfg *config.Config,
	wm *workflow.Manager,
	sm *state.Manager,
	em *executor.Manager,
	nc *executor.NATSClient,
) *Dispatcher {
	return &Dispatcher{
		workflowManager: wm,
		stateManager:    sm,
		executorManager: em,
		natsClient:      nc,
		webService:      NewWebService(cfg),
	}
}

// Dispatch routes a tool call to the appropriate handler and returns the result.
// toolName is the function name from the LLM's tool_call.
// argsJSON is the raw JSON arguments string.
func (d *Dispatcher) Dispatch(ctx context.Context, toolCall ToolCall, userID string, threadID string) *ToolResult {
	result := &ToolResult{
		ToolCallID: toolCall.ID,
	}

	switch toolCall.Name {
	case "list_workflows":
		startedAt := time.Now()
		output, err := d.handleListWorkflows(ctx, toolCall.Arguments, userID)
		if err != nil {
			result.Error = err.Error()
		} else {
			result.Output = output
		}
		result.Metadata = buildToolMetadata(toolCall.Name, "catalog", time.Since(startedAt), err == nil, result.Error)

	case "list_library_assets":
		startedAt := time.Now()
		output, err := d.handleListLibraryAssets(ctx, toolCall.Arguments, userID)
		if err != nil {
			result.Error = err.Error()
		} else {
			result.Output = output
		}
		result.Metadata = buildToolMetadata(toolCall.Name, "library", time.Since(startedAt), err == nil, result.Error)

	case "get_library_asset":
		startedAt := time.Now()
		output, err := d.handleGetLibraryAsset(ctx, toolCall.Arguments, userID)
		if err != nil {
			result.Error = err.Error()
		} else {
			result.Output = output
		}
		result.Metadata = buildToolMetadata(toolCall.Name, "library", time.Since(startedAt), err == nil, result.Error)

	case "get_workflow_definition":
		startedAt := time.Now()
		output, err := d.handleGetWorkflowDefinition(ctx, toolCall.Arguments, userID)
		if err != nil {
			result.Error = err.Error()
		} else {
			result.Output = output
		}
		result.Metadata = buildToolMetadata(toolCall.Name, "workflow", time.Since(startedAt), err == nil, result.Error)

	case "list_node_types":
		startedAt := time.Now()
		output, err := d.handleListNodeTypes(ctx, toolCall.Arguments)
		if err != nil {
			result.Error = err.Error()
		} else {
			result.Output = output
		}
		result.Metadata = buildToolMetadata(toolCall.Name, "node_catalog", time.Since(startedAt), err == nil, result.Error)

	case "preview_workflow":
		output, metadata, err := d.handlePreviewWorkflow(ctx, toolCall, userID, threadID)
		if err != nil {
			result.Error = err.Error()
		}
		result.Output = output
		result.Metadata = metadata

	case "save_workflow":
		output, metadata, err := d.handleSaveWorkflow(ctx, toolCall, userID, threadID)
		if err != nil {
			result.Error = err.Error()
		}
		result.Output = output
		result.Metadata = metadata

	case "update_workflow":
		output, metadata, err := d.handleUpdateWorkflow(ctx, toolCall, userID, threadID)
		if err != nil {
			result.Error = err.Error()
		}
		result.Output = output
		result.Metadata = metadata

	case "run_workflow":
		output, metadata, err := d.handleRunWorkflow(ctx, toolCall, userID)
		if err != nil {
			result.Error = err.Error()
		}
		result.Output = output
		result.Metadata = metadata

	case "handoff_to_composer":
		output, metadata, err := d.handleHandoffToComposer(ctx, toolCall, userID, threadID)
		if err != nil {
			result.Error = err.Error()
		}
		result.Output = output
		result.Metadata = metadata

	case "execute_python":
		output, metadata, err := d.handleExecutePython(ctx, toolCall, userID)
		if err != nil {
			result.Error = err.Error()
		}
		result.Output = output
		result.Metadata = metadata

	case "execute_http":
		output, metadata, err := d.handleExecuteHTTP(ctx, toolCall, userID)
		if err != nil {
			result.Error = err.Error()
		}
		result.Output = output
		result.Metadata = metadata

	case "execute_transform":
		output, metadata, err := d.handleExecuteTransform(ctx, toolCall, userID)
		if err != nil {
			result.Error = err.Error()
		}
		result.Output = output
		result.Metadata = metadata

	case "execute_conditional":
		output, metadata, err := d.handleExecuteConditional(ctx, toolCall, userID)
		if err != nil {
			result.Error = err.Error()
		}
		result.Output = output
		result.Metadata = metadata

	case "execute_delay":
		output, metadata, err := d.handleExecuteDelay(ctx, toolCall, userID)
		if err != nil {
			result.Error = err.Error()
		}
		result.Output = output
		result.Metadata = metadata

	case "web_search":
		startedAt := time.Now()
		output, err := d.handleWebSearch(ctx, toolCall.Arguments)
		if err != nil {
			result.Error = err.Error()
		} else {
			result.Output = output
		}
		result.Metadata = buildToolMetadata(toolCall.Name, "web_search", time.Since(startedAt), err == nil, result.Error)

	case "fetch_webpage", "read_webpage":
		startedAt := time.Now()
		output, err := d.handleReadWebpage(ctx, toolCall.Arguments)
		if err != nil {
			result.Error = err.Error()
		} else {
			result.Output = output
		}
		result.Metadata = buildToolMetadata(toolCall.Name, "webpage", time.Since(startedAt), err == nil, result.Error)

	case "generate_and_run_python_node":
		output, metadata, err := d.handleGenerateAndRunPython(ctx, toolCall, userID)
		if err != nil {
			result.Error = err.Error()
		}
		result.Output = output
		result.Metadata = metadata

	case "ask_user":
		// ask_user is handled specially by the orchestrator — pass through the args
		var args map[string]interface{}
		if err := json.Unmarshal([]byte(toolCall.Arguments), &args); err != nil {
			result.Error = fmt.Sprintf("failed to parse ask_user args: %v", err)
		} else {
			result.Output = args
		}
		result.Metadata = buildToolMetadata(toolCall.Name, "ask_user", 0, result.Error == "", result.Error)

	default:
		result.Error = fmt.Sprintf("unknown tool: %s", toolCall.Name)
		result.Metadata = buildToolMetadata(toolCall.Name, toolCall.Name, 0, false, result.Error)
	}

	return result
}

type inlineNodeExecutionResult struct {
	output   interface{}
	err      error
	metadata *ToolResultMetadata
}

type generatedPythonNodeArgs struct {
	Code         string                 `json:"code"`
	FunctionName string                 `json:"function_name"`
	Inputs       map[string]interface{} `json:"inputs"`
	Dependencies []string               `json:"dependencies"`
	Description  string                 `json:"description"`
	DryRun       bool                   `json:"dry_run"`
}

type workflowDefinitionArg models.WorkflowDefinition

func (a *workflowDefinitionArg) UnmarshalJSON(data []byte) error {
	trimmed := bytes.TrimSpace(data)
	if len(trimmed) == 0 || bytes.Equal(trimmed, []byte("null")) {
		*a = workflowDefinitionArg(models.WorkflowDefinition{})
		return nil
	}

	// Some model tool calls incorrectly stringify nested JSON objects.
	if trimmed[0] == '"' {
		var encoded string
		if err := json.Unmarshal(trimmed, &encoded); err != nil {
			return fmt.Errorf("decode stringified workflow_definition: %w", err)
		}
		trimmed = bytes.TrimSpace([]byte(encoded))
	}

	if len(trimmed) == 0 || trimmed[0] != '{' {
		return fmt.Errorf("workflow_definition must be a JSON object")
	}

	var def models.WorkflowDefinition
	if err := json.Unmarshal(trimmed, &def); err != nil {
		return fmt.Errorf("decode workflow_definition object: %w", err)
	}

	*a = workflowDefinitionArg(def)
	return nil
}

func (a workflowDefinitionArg) definition() models.WorkflowDefinition {
	return models.WorkflowDefinition(a)
}

type previewWorkflowArgs struct {
	IntentSummary      string                 `json:"intent_summary"`
	InitialContext     map[string]interface{} `json:"initial_context"`
	ReuseSourceType    string                 `json:"reuse_source_type"`
	ReuseSourceID      string                 `json:"reuse_source_id"`
	ReuseSourceName    string                 `json:"reuse_source_name"`
	WorkflowDefinition workflowDefinitionArg  `json:"workflow_definition"`
}

type saveWorkflowArgs struct {
	WorkflowID         string                `json:"workflow_id"`
	WorkflowDefinition workflowDefinitionArg `json:"workflow_definition"`
}

type updateWorkflowArgs struct {
	WorkflowID         string                `json:"workflow_id"`
	WorkflowDefinition workflowDefinitionArg `json:"workflow_definition"`
}

type runWorkflowArgs struct {
	WorkflowID     string                 `json:"workflow_id"`
	InitialContext map[string]interface{} `json:"initial_context"`
}

type composerHandoffArgs struct {
	Title                    string                 `json:"title"`
	IntentSummary            string                 `json:"intent_summary"`
	WorkflowGoal             string                 `json:"workflow_goal"`
	Constraints              []string               `json:"constraints"`
	RelevantOutputs          map[string]interface{} `json:"relevant_outputs"`
	InitialContext           map[string]interface{} `json:"initial_context"`
	SuggestedWorkflowOutline string                 `json:"suggested_workflow_outline"`
	CreateThread             *bool                  `json:"create_thread"`
}

type pythonTaskExecution struct {
	result          *executor.NATSTaskResult
	workerAvailable bool
	errMsg          string
}

func (d *Dispatcher) handleListWorkflows(ctx context.Context, argsJSON string, userID string) (interface{}, error) {
	logging.LogInfo("LLM tool call: list_workflows")
	var args struct {
		Filter string `json:"filter"`
	}
	if argsJSON != "" {
		_ = json.Unmarshal([]byte(argsJSON), &args)
	}

	workflows, err := d.workflowManager.ListWorkflows(ctx, userID)
	if err != nil {
		return nil, fmt.Errorf("failed to list workflows: %w", err)
	}

	if len(workflows) == 0 {
		return "No workflows found for this user. DO NOT retry this tool. There are zero workflows saved. Proceed with the task using step-by-step node execution tools instead, or inform the user that no workflows exist.", nil
	}

	type nodeSummary struct {
		NodeID       string                 `json:"node_id"`
		NodeType     string                 `json:"node_type"`
		InputSchema  map[string]interface{} `json:"input_schema,omitempty"`
		OutputSchema map[string]interface{} `json:"output_schema,omitempty"`
	}

	type workflowSummary struct {
		ID          string        `json:"id"`
		Name        string        `json:"name"`
		Description string        `json:"description"`
		Nodes       []nodeSummary `json:"nodes,omitempty"`
	}

	var results []workflowSummary
	filter := strings.ToLower(strings.TrimSpace(args.Filter))
	for _, wf := range workflows {
		if filter != "" {
			candidate := strings.ToLower(strings.TrimSpace(wf.Name + " " + wf.Description))
			if !strings.Contains(candidate, filter) {
				continue
			}
		}

		var nodes []nodeSummary
		for _, node := range wf.Nodes {
			nodes = append(nodes, nodeSummary{
				NodeID:       node.NodeID,
				NodeType:     node.NodeType,
				InputSchema:  node.InputSchema,
				OutputSchema: node.OutputSchema,
			})
		}

		results = append(results, workflowSummary{
			ID:          wf.WorkflowID,
			Name:        wf.Name,
			Description: wf.Description,
			Nodes:       nodes,
		})
	}
	if len(results) == 0 {
		return "No saved workflows matched the current task.", nil
	}
	return results, nil
}

func (d *Dispatcher) handleListLibraryAssets(ctx context.Context, argsJSON string, userID string) (interface{}, error) {
	logging.LogInfo("LLM tool call: list_library_assets")

	var args struct {
		Filter    string `json:"filter"`
		AssetType string `json:"asset_type"`
	}
	if argsJSON != "" {
		if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
			return nil, fmt.Errorf("failed to parse list_library_assets args: %w", err)
		}
	}

	assets, err := d.workflowManager.ListLibraryAssets(ctx, userID, strings.TrimSpace(args.AssetType), models.LibraryAssetStatusActive)
	if err != nil {
		return nil, fmt.Errorf("failed to list library assets: %w", err)
	}

	filter := strings.ToLower(strings.TrimSpace(args.Filter))
	results := make([]map[string]interface{}, 0, len(assets))
	for _, asset := range assets {
		if filter != "" {
			candidate := strings.ToLower(strings.TrimSpace(asset.Name + " " + asset.Description + " " + asset.NodeType))
			if !strings.Contains(candidate, filter) {
				continue
			}
		}

		results = append(results, map[string]interface{}{
			"id":                  asset.ID,
			"name":                asset.Name,
			"description":         asset.Description,
			"asset_type":          asset.AssetType,
			"status":              asset.Status,
			"node_type":           asset.NodeType,
			"workflow_node_count": asset.WorkflowNodeCount,
			"updated_at":          asset.UpdatedAt,
		})
	}

	if len(results) == 0 {
		return "No active library assets matched. Continue with execution tools only if saved workflows are also not a fit.", nil
	}

	return results, nil
}

func (d *Dispatcher) handleGetLibraryAsset(ctx context.Context, argsJSON string, userID string) (interface{}, error) {
	logging.LogInfo("LLM tool call: get_library_asset")

	var args struct {
		AssetID string `json:"asset_id"`
	}
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return nil, fmt.Errorf("failed to parse get_library_asset args: %w", err)
	}
	if strings.TrimSpace(args.AssetID) == "" {
		return nil, fmt.Errorf("asset_id is required")
	}

	asset, err := d.workflowManager.GetLibraryAsset(ctx, strings.TrimSpace(args.AssetID), userID)
	if err != nil {
		return nil, fmt.Errorf("failed to get library asset: %w", err)
	}

	return asset, nil
}

func (d *Dispatcher) handleGetWorkflowDefinition(ctx context.Context, argsJSON string, userID string) (interface{}, error) {
	logging.LogInfo("LLM tool call: get_workflow_definition")

	var args struct {
		WorkflowID string `json:"workflow_id"`
	}
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return nil, fmt.Errorf("failed to parse get_workflow_definition args: %w", err)
	}
	if strings.TrimSpace(args.WorkflowID) == "" {
		return nil, fmt.Errorf("workflow_id is required")
	}

	workflowDefinition, err := d.workflowManager.GetWorkflowForUser(ctx, strings.TrimSpace(args.WorkflowID), userID)
	if err != nil {
		return nil, fmt.Errorf("failed to get workflow definition: %w", err)
	}

	return workflowDefinition, nil
}

func (d *Dispatcher) handleListNodeTypes(_ context.Context, _ string) (interface{}, error) {
	logging.LogInfo("LLM tool call: list_node_types")

	nodeTypes := models.ListNodeTypes()

	return map[string]interface{}{
		"node_types": nodeTypes,
		"count":      len(nodeTypes),
	}, nil
}

func (d *Dispatcher) handlePreviewWorkflow(ctx context.Context, toolCall ToolCall, userID string, threadID string) (interface{}, *ToolResultMetadata, error) {
	logging.LogInfo("LLM tool call: preview_workflow")

	var args previewWorkflowArgs
	if err := json.Unmarshal([]byte(toolCall.Arguments), &args); err != nil {
		return nil, nil, fmt.Errorf("failed to parse preview_workflow args: %w", err)
	}
	if strings.TrimSpace(threadID) == "" {
		return nil, nil, fmt.Errorf("thread context is required to create a workflow preview")
	}

	startedAt := time.Now()
	message, err := d.workflowManager.CreateLLMThreadWorkflowPreview(ctx, threadID, userID, &models.CreateWorkflowPreviewRequest{
		WorkflowDefinition: args.WorkflowDefinition.definition(),
		IntentSummary:      strings.TrimSpace(args.IntentSummary),
		InitialContext:     args.InitialContext,
		ReuseSourceType:    strings.TrimSpace(args.ReuseSourceType),
		ReuseSourceID:      strings.TrimSpace(args.ReuseSourceID),
		ReuseSourceName:    strings.TrimSpace(args.ReuseSourceName),
	})
	metadata := buildToolMetadata(toolCall.Name, "preview", time.Since(startedAt), err == nil, errorText(err))
	if metadata != nil {
		metadata.FlowKind = "workflow_preview"
	}
	if err != nil {
		return nil, metadata, err
	}

	meta := models.DecodePersistedThreadMessageMetadata(message.Metadata)
	if metadata != nil && meta.Preview != nil {
		metadata.WorkflowID = meta.Preview.WorkflowDefinition.WorkflowID
		metadata.ReuseSourceType = meta.Preview.ReuseSourceType
		metadata.ReuseSourceID = meta.Preview.ReuseSourceID
		metadata.ReuseSourceName = meta.Preview.ReuseSourceName
	}

	return buildWorkflowPreviewToolOutput(message), metadata, nil
}

func (d *Dispatcher) handleSaveWorkflow(ctx context.Context, toolCall ToolCall, userID string, threadID string) (interface{}, *ToolResultMetadata, error) {
	logging.LogInfo("LLM tool call: save_workflow")

	var args saveWorkflowArgs
	if err := json.Unmarshal([]byte(toolCall.Arguments), &args); err != nil {
		return nil, nil, fmt.Errorf("failed to parse save_workflow args: %w", err)
	}

	definition, err := d.normalizeWorkflowToolDefinition(args.WorkflowID, args.WorkflowDefinition.definition(), userID)
	if err != nil {
		return nil, nil, err
	}

	if _, err := d.workflowManager.GetWorkflowForUser(ctx, definition.WorkflowID, userID); err == nil {
		return nil, nil, fmt.Errorf("workflow '%s' already exists; use update_workflow instead", definition.WorkflowID)
	} else if !strings.Contains(err.Error(), "not found") {
		return nil, nil, fmt.Errorf("failed to check existing workflow: %w", err)
	}

	startedAt := time.Now()
	_, err = d.workflowManager.CreateWorkflow(ctx, &definition)
	metadata := buildToolMetadata(toolCall.Name, "workflow", time.Since(startedAt), err == nil, errorText(err))
	if metadata != nil {
		metadata.FlowKind = "workflow_save"
		metadata.WorkflowID = definition.WorkflowID
	}
	if err != nil {
		return nil, metadata, err
	}

	savedDefinition, fetchErr := d.workflowManager.GetWorkflowForUser(ctx, definition.WorkflowID, userID)
	if fetchErr != nil {
		return nil, metadata, fmt.Errorf("workflow saved but could not be reloaded: %w", fetchErr)
	}

	previewMessage, err := d.workflowManager.MarkLatestLLMThreadWorkflowPreviewSaved(ctx, threadID, userID, savedDefinition)
	if err != nil {
		return nil, metadata, err
	}

	return buildSaveWorkflowToolOutput(savedDefinition, "created", previewMessage), metadata, nil
}

func (d *Dispatcher) handleUpdateWorkflow(ctx context.Context, toolCall ToolCall, userID string, threadID string) (interface{}, *ToolResultMetadata, error) {
	logging.LogInfo("LLM tool call: update_workflow")

	var args updateWorkflowArgs
	if err := json.Unmarshal([]byte(toolCall.Arguments), &args); err != nil {
		return nil, nil, fmt.Errorf("failed to parse update_workflow args: %w", err)
	}

	definition, err := d.normalizeWorkflowToolDefinition(args.WorkflowID, args.WorkflowDefinition.definition(), userID)
	if err != nil {
		return nil, nil, err
	}

	if _, err := d.workflowManager.GetWorkflowForUser(ctx, definition.WorkflowID, userID); err != nil {
		if strings.Contains(err.Error(), "not found") {
			return nil, nil, fmt.Errorf("workflow '%s' does not exist yet; use save_workflow instead", definition.WorkflowID)
		}
		return nil, nil, fmt.Errorf("failed to check existing workflow: %w", err)
	}

	startedAt := time.Now()
	_, err = d.workflowManager.UpdateWorkflow(ctx, &definition)
	metadata := buildToolMetadata(toolCall.Name, "workflow", time.Since(startedAt), err == nil, errorText(err))
	if metadata != nil {
		metadata.FlowKind = "workflow_update"
		metadata.WorkflowID = definition.WorkflowID
	}
	if err != nil {
		return nil, metadata, err
	}

	savedDefinition, fetchErr := d.workflowManager.GetWorkflowForUser(ctx, definition.WorkflowID, userID)
	if fetchErr != nil {
		return nil, metadata, fmt.Errorf("workflow updated but could not be reloaded: %w", fetchErr)
	}

	previewMessage, err := d.workflowManager.MarkLatestLLMThreadWorkflowPreviewSaved(ctx, threadID, userID, savedDefinition)
	if err != nil {
		return nil, metadata, err
	}

	return buildSaveWorkflowToolOutput(savedDefinition, "updated", previewMessage), metadata, nil
}

func (d *Dispatcher) handleRunWorkflow(ctx context.Context, toolCall ToolCall, userID string) (interface{}, *ToolResultMetadata, error) {
	logging.LogInfo("LLM tool call: run_workflow")

	var args runWorkflowArgs
	if err := json.Unmarshal([]byte(toolCall.Arguments), &args); err != nil {
		return nil, nil, fmt.Errorf("failed to parse run_workflow args: %w", err)
	}

	workflowID := strings.TrimSpace(args.WorkflowID)
	if workflowID == "" {
		return nil, nil, fmt.Errorf("workflow_id is required")
	}
	if d.stateManager == nil {
		return nil, nil, fmt.Errorf("state manager not available")
	}

	if _, err := d.workflowManager.GetWorkflowForUser(ctx, workflowID, userID); err != nil {
		return nil, nil, fmt.Errorf("failed to load workflow '%s': %w", workflowID, err)
	}

	startedAt := time.Now()
	runResult, err := d.executeWorkflowNow(ctx, workflowID, args.InitialContext, userID)
	metadata := buildToolMetadata(toolCall.Name, "workflow", time.Since(startedAt), err == nil, errorText(err))
	if metadata != nil {
		metadata.FlowKind = "workflow_run"
		metadata.WorkflowID = workflowID
	}
	if err != nil {
		return nil, metadata, err
	}
	if metadata != nil && runResult != nil {
		metadata.InstanceID = strings.TrimSpace(runResult.InstanceID)
	}

	return runResult, metadata, nil
}

func (d *Dispatcher) handleHandoffToComposer(ctx context.Context, toolCall ToolCall, userID string, threadID string) (interface{}, *ToolResultMetadata, error) {
	logging.LogInfo("LLM tool call: handoff_to_composer")

	var args composerHandoffArgs
	if err := json.Unmarshal([]byte(toolCall.Arguments), &args); err != nil {
		return nil, nil, fmt.Errorf("failed to parse handoff_to_composer args: %w", err)
	}
	if strings.TrimSpace(threadID) == "" {
		return nil, nil, fmt.Errorf("thread context is required to create a composer handoff")
	}

	createThread := true
	if args.CreateThread != nil {
		createThread = *args.CreateThread
	}

	startedAt := time.Now()
	message, destinationThread, err := d.workflowManager.CreateComposerHandoff(ctx, threadID, userID, &models.CreateComposerHandoffRequest{
		Title:                    strings.TrimSpace(args.Title),
		IntentSummary:            strings.TrimSpace(args.IntentSummary),
		WorkflowGoal:             strings.TrimSpace(args.WorkflowGoal),
		Constraints:              args.Constraints,
		RelevantOutputs:          args.RelevantOutputs,
		InitialContext:           args.InitialContext,
		SuggestedWorkflowOutline: strings.TrimSpace(args.SuggestedWorkflowOutline),
		CreateThread:             createThread,
	})
	metadata := buildToolMetadata(toolCall.Name, "handoff", time.Since(startedAt), err == nil, errorText(err))
	if metadata != nil {
		metadata.FlowKind = "composer_handoff"
	}
	if err != nil {
		return nil, metadata, err
	}

	return buildHandoffToolOutput(message, destinationThread), metadata, nil
}

func (d *Dispatcher) handleWebSearch(ctx context.Context, argsJSON string) (interface{}, error) {
	logging.LogInfo("LLM tool call: web_search")

	var args struct {
		Query      string `json:"query"`
		MaxResults int    `json:"max_results"`
	}
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return nil, fmt.Errorf("failed to parse web_search args: %w", err)
	}

	return d.webService.Search(ctx, args.Query, args.MaxResults)
}

func (d *Dispatcher) handleReadWebpage(ctx context.Context, argsJSON string) (interface{}, error) {
	logging.LogInfo("LLM tool call: read_webpage")

	var args struct {
		URL string `json:"url"`
	}
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return nil, fmt.Errorf("failed to parse fetch_webpage args: %w", err)
	}

	return d.webService.ReadPage(ctx, args.URL)
}

func (d *Dispatcher) handleExecutePython(ctx context.Context, toolCall ToolCall, userID string) (interface{}, *ToolResultMetadata, error) {
	logging.LogInfo("LLM tool call: execute_python")

	var args struct {
		Code         string                 `json:"code"`
		FunctionName string                 `json:"function_name"`
		Inputs       map[string]interface{} `json:"inputs"`
		Dependencies []string               `json:"dependencies"`
	}
	if err := json.Unmarshal([]byte(toolCall.Arguments), &args); err != nil {
		return nil, nil, fmt.Errorf("failed to parse execute_python args: %w", err)
	}

	if strings.TrimSpace(args.Code) == "" {
		return nil, nil, fmt.Errorf("code is required")
	}
	if strings.TrimSpace(args.FunctionName) == "" {
		args.FunctionName = "main"
	}

	return d.executeSyntheticPython(ctx, toolCall, userID, args.Code, args.FunctionName, args.Inputs, args.Dependencies)
}

func (d *Dispatcher) handleExecuteHTTP(ctx context.Context, toolCall ToolCall, userID string) (interface{}, *ToolResultMetadata, error) {
	logging.LogInfo("LLM tool call: execute_http")

	var args map[string]interface{}
	if err := json.Unmarshal([]byte(toolCall.Arguments), &args); err != nil {
		return nil, nil, fmt.Errorf("failed to parse execute_http args: %w", err)
	}

	endpointURL, _ := args["url"].(string)
	method, _ := args["method"].(string)
	if endpointURL == "" {
		return nil, nil, fmt.Errorf("url is required")
	}
	if method == "" {
		method = "GET"
	}

	config := map[string]interface{}{
		"url":     endpointURL,
		"method":  strings.ToUpper(method),
		"timeout": 30000,
	}
	for _, key := range []string{"headers", "body", "timeout"} {
		if value, ok := args[key]; ok && value != nil {
			config[key] = value
		}
	}

	execResult := d.executeSyntheticNode(ctx, toolCall, userID, "http", config, map[string]interface{}{}, nil)
	if outputMap, ok := execResult.output.(map[string]interface{}); ok {
		normalized := make(map[string]interface{}, len(outputMap)+2)
		for key, value := range outputMap {
			normalized[key] = value
		}
		normalized["status_code"] = normalized["status"]
		requestInfo := map[string]interface{}{
			"url":     endpointURL,
			"method":  strings.ToUpper(method),
			"timeout": config["timeout"],
		}
		if headers, ok := config["headers"]; ok {
			requestInfo["headers"] = headers
		}
		if body, ok := config["body"]; ok {
			requestInfo["body"] = body
		}
		normalized["request"] = requestInfo
		execResult.output = normalized
	}

	return execResult.output, execResult.metadata, execResult.err
}

func (d *Dispatcher) handleExecuteTransform(ctx context.Context, toolCall ToolCall, userID string) (interface{}, *ToolResultMetadata, error) {
	logging.LogInfo("LLM tool call: execute_transform")

	var args struct {
		Expression string                 `json:"expression"`
		OutputKey  string                 `json:"output_key"`
		Data       map[string]interface{} `json:"data"`
	}
	if err := json.Unmarshal([]byte(toolCall.Arguments), &args); err != nil {
		return nil, nil, fmt.Errorf("failed to parse execute_transform args: %w", err)
	}

	if args.Expression == "" {
		return nil, nil, fmt.Errorf("expression is required")
	}

	config := map[string]interface{}{
		"expression": args.Expression,
		"output_key": "result",
	}
	if args.OutputKey != "" {
		config["output_key"] = args.OutputKey
	}

	execResult := d.executeSyntheticNode(ctx, toolCall, userID, "transform", config, args.Data, nil)
	if outputMap, ok := execResult.output.(map[string]interface{}); ok {
		normalized := make(map[string]interface{}, len(outputMap)+1)
		for key, value := range outputMap {
			normalized[key] = value
		}
		normalized["_transform"] = map[string]interface{}{
			"expression": args.Expression,
			"output_key": config["output_key"],
		}
		execResult.output = normalized
	}

	return execResult.output, execResult.metadata, execResult.err
}

func (d *Dispatcher) handleExecuteConditional(ctx context.Context, toolCall ToolCall, userID string) (interface{}, *ToolResultMetadata, error) {
	logging.LogInfo("LLM tool call: execute_conditional")

	var args struct {
		Condition string                 `json:"condition"`
		Data      map[string]interface{} `json:"data"`
	}
	if err := json.Unmarshal([]byte(toolCall.Arguments), &args); err != nil {
		return nil, nil, fmt.Errorf("failed to parse execute_conditional args: %w", err)
	}
	if strings.TrimSpace(args.Condition) == "" {
		return nil, nil, fmt.Errorf("condition is required")
	}

	return d.executeSyntheticConditional(ctx, toolCall, userID, args.Condition, args.Data)
}

func (d *Dispatcher) handleExecuteDelay(ctx context.Context, toolCall ToolCall, userID string) (interface{}, *ToolResultMetadata, error) {
	logging.LogInfo("LLM tool call: execute_delay")

	var args struct {
		DurationMs float64 `json:"duration_ms"`
	}
	if err := json.Unmarshal([]byte(toolCall.Arguments), &args); err != nil {
		return nil, nil, fmt.Errorf("failed to parse execute_delay args: %w", err)
	}
	if args.DurationMs <= 0 {
		return nil, nil, fmt.Errorf("duration_ms must be greater than 0")
	}

	execResult := d.executeSyntheticNode(ctx, toolCall, userID, "delay", map[string]interface{}{
		"duration_ms": args.DurationMs,
	}, map[string]interface{}{}, nil)
	if outputMap, ok := execResult.output.(map[string]interface{}); ok {
		normalized := make(map[string]interface{}, len(outputMap)+1)
		for key, value := range outputMap {
			normalized[key] = value
		}
		normalized["completed"] = execResult.err == nil
		execResult.output = normalized
	}

	return execResult.output, execResult.metadata, execResult.err
}

func (d *Dispatcher) handleGenerateAndRunPython(ctx context.Context, toolCall ToolCall, userID string) (interface{}, *ToolResultMetadata, error) {
	logging.LogInfo("LLM tool call: generate_and_run_python_node")

	var args generatedPythonNodeArgs
	if err := json.Unmarshal([]byte(toolCall.Arguments), &args); err != nil {
		return nil, nil, fmt.Errorf("failed to parse generate_and_run_python_node args: %w", err)
	}

	if strings.TrimSpace(args.Code) == "" {
		return nil, nil, fmt.Errorf("code is required")
	}
	if strings.TrimSpace(args.FunctionName) == "" {
		args.FunctionName = "main"
	}

	metadata := newSyntheticToolMetadata(toolCall, "python")
	metadata.FlowKind = "generated_code"
	startedAt := time.Now()

	cleanDeps := sanitizeDependencies(args.Dependencies)
	flowOutput := map[string]interface{}{
		"tool_kind":      "generated_code_flow",
		"generated_code": args.Code,
		"function_name":  args.FunctionName,
		"inputs":         args.Inputs,
		"description":    args.Description,
		"dry_run":        args.DryRun,
	}
	if len(cleanDeps) > 0 {
		flowOutput["dependencies"] = cleanDeps
	}

	if d.executorManager == nil {
		err := fmt.Errorf("executor manager not available")
		finalizeSyntheticMetadata(metadata, startedAt, false, err.Error())
		flowOutput["validation"] = map[string]interface{}{
			"attempted": false,
			"success":   false,
			"error":     err.Error(),
		}
		flowOutput["execution"] = map[string]interface{}{
			"attempted": false,
			"success":   false,
			"error":     "validation did not run",
		}
		return flowOutput, metadata, err
	}

	speedrunResult, speedrunErr := d.executorManager.Speedrun(ctx, models.SpeedrunRequest{
		NodeType:     "python",
		FunctionName: args.FunctionName,
		PythonCode:   args.Code,
		Dependencies: cleanDeps,
		TestInputs:   args.Inputs,
	}, userID)
	if speedrunErr != nil {
		finalizeSyntheticMetadata(metadata, startedAt, false, speedrunErr.Error())
		flowOutput["validation"] = map[string]interface{}{
			"attempted": false,
			"success":   false,
			"error":     speedrunErr.Error(),
		}
		flowOutput["execution"] = map[string]interface{}{
			"attempted": false,
			"success":   false,
			"error":     "validation did not complete",
		}
		return flowOutput, metadata, speedrunErr
	}

	flowOutput["validation"] = map[string]interface{}{
		"attempted":         true,
		"success":           speedrunResult.Success,
		"output":            speedrunResult.Output,
		"inferred_schema":   speedrunResult.InferredSchema,
		"execution_time_ms": speedrunResult.ExecutionTimeMs,
		"error":             speedrunResult.ErrorMessage,
	}

	if !speedrunResult.Success {
		errMsg := strings.TrimSpace(speedrunResult.ErrorMessage)
		if errMsg == "" {
			errMsg = "generated code validation failed"
		}
		finalizeSyntheticMetadata(metadata, startedAt, false, errMsg)
		flowOutput["execution"] = map[string]interface{}{
			"attempted": false,
			"success":   false,
			"error":     "validation failed; execution skipped",
		}
		return flowOutput, metadata, fmt.Errorf("%s", errMsg)
	}

	if args.DryRun {
		finalizeSyntheticMetadata(metadata, startedAt, true, "")
		flowOutput["execution"] = map[string]interface{}{
			"attempted": false,
			"success":   false,
			"skipped":   true,
			"reason":    "dry_run requested",
		}
		return flowOutput, metadata, nil
	}

	pythonExec, execErr := d.runPythonTask(ctx, metadata.NodeID, metadata.InstanceID, args.Code, args.FunctionName, args.Inputs, cleanDeps, 300)
	flowOutput["execution"] = buildGeneratedCodeExecutionResult(args.FunctionName, args.Inputs, cleanDeps, pythonExec, execErr == nil)
	if execErr != nil {
		finalizeSyntheticMetadata(metadata, startedAt, false, execErr.Error())
		return flowOutput, metadata, execErr
	}

	finalizeSyntheticMetadata(metadata, startedAt, true, "")
	return flowOutput, metadata, nil
}

func (d *Dispatcher) executeSyntheticNode(
	ctx context.Context,
	toolCall ToolCall,
	userID string,
	nodeType string,
	config map[string]interface{},
	resolvedInputs map[string]interface{},
	prepare func(*models.NodeExecutionRequest),
) inlineNodeExecutionResult {
	metadata := &ToolResultMetadata{
		Tool:       toolCall.Name,
		Status:     "failed",
		Success:    false,
		NodeType:   nodeType,
		WorkflowID: "llm-react",
	}

	if d.executorManager == nil {
		return inlineNodeExecutionResult{
			err:      fmt.Errorf("executor manager not available"),
			metadata: metadata,
		}
	}

	suffix := sanitizeSyntheticID(toolCall.ID)
	instanceID := fmt.Sprintf("llm-react-%s-%s", nodeType, suffix)
	nodeID := fmt.Sprintf("llm-tool-%s-%s", nodeType, suffix)
	metadata.InstanceID = instanceID
	metadata.NodeID = nodeID

	request := &models.NodeExecutionRequest{
		InstanceID:     instanceID,
		WorkflowID:     metadata.WorkflowID,
		NodeID:         nodeID,
		NodeType:       nodeType,
		Config:         config,
		ResolvedInputs: resolvedInputs,
		UserID:         userID,
	}
	if prepare != nil {
		prepare(request)
	}

	startedAt := time.Now()
	output, execErr, status := d.executorManager.ExecuteInProcess(ctx, request)
	metadata.ElapsedMs = time.Since(startedAt).Milliseconds()
	metadata.Status = normalizeNodeStatus(status)
	metadata.Success = execErr == nil && status == models.NodeStatusCompleted

	return inlineNodeExecutionResult{
		output:   output,
		err:      execErr,
		metadata: metadata,
	}
}

func normalizeNodeStatus(status models.NodeInstanceStatus) string {
	switch status {
	case models.NodeStatusCompleted:
		return "completed"
	case models.NodeStatusTimeout:
		return "timeout"
	case models.NodeStatusRunning:
		return "running"
	case models.NodeStatusSkipped:
		return "skipped"
	default:
		return "failed"
	}
}

func sanitizeSyntheticID(value string) string {
	if value == "" {
		return fmt.Sprintf("%d", time.Now().UnixNano())
	}

	var b strings.Builder
	for _, r := range value {
		switch {
		case r >= 'a' && r <= 'z':
			b.WriteRune(r)
		case r >= 'A' && r <= 'Z':
			b.WriteRune(r + ('a' - 'A'))
		case r >= '0' && r <= '9':
			b.WriteRune(r)
		default:
			b.WriteByte('-')
		}
	}

	sanitized := strings.Trim(b.String(), "-")
	if sanitized == "" {
		return fmt.Sprintf("%d", time.Now().UnixNano())
	}

	return sanitized
}

func buildToolMetadata(toolName string, nodeType string, duration time.Duration, success bool, errMsg string) *ToolResultMetadata {
	status := "completed"
	if !success {
		status = "failed"
		if strings.Contains(strings.ToLower(errMsg), "timeout") {
			status = "timeout"
		}
	}

	return &ToolResultMetadata{
		Tool:      toolName,
		Status:    status,
		Success:   success,
		ElapsedMs: duration.Milliseconds(),
		NodeType:  nodeType,
	}
}

func (d *Dispatcher) runPythonTask(
	ctx context.Context,
	taskID string,
	instanceID string,
	code string,
	functionName string,
	inputs map[string]interface{},
	dependencies []string,
	timeoutSeconds int,
) (*pythonTaskExecution, error) {
	cleanDeps := sanitizeDependencies(dependencies)
	if d.natsClient == nil || !d.natsClient.IsConnected() {
		err := fmt.Errorf("python execution unavailable: no connected NATS worker")
		return &pythonTaskExecution{
			workerAvailable: false,
			errMsg:          err.Error(),
		}, err
	}

	natsReq := &executor.NATSTaskRequest{
		TaskID:         taskID,
		InstanceID:     instanceID,
		UserCode:       code,
		FunctionName:   functionName,
		Inputs:         inputs,
		TimeoutSeconds: timeoutSeconds,
		Type:           "python",
		ResourceTier:   "default",
		Dependencies:   cleanDeps,
	}

	result, err := d.natsClient.ExecuteTask(ctx, natsReq)
	if err != nil {
		return &pythonTaskExecution{
			workerAvailable: true,
			errMsg:          err.Error(),
		}, err
	}

	if result.Status != "SUCCESS" {
		errMsg := "execution failed"
		if result.Error != nil {
			errMsg = fmt.Sprint(result.Error)
		}
		return &pythonTaskExecution{
			result:          result,
			workerAvailable: true,
			errMsg:          errMsg,
		}, fmt.Errorf("%s", errMsg)
	}

	return &pythonTaskExecution{
		result:          result,
		workerAvailable: true,
	}, nil
}

func (d *Dispatcher) executeSyntheticPython(
	ctx context.Context,
	toolCall ToolCall,
	_ string,
	code string,
	functionName string,
	inputs map[string]interface{},
	dependencies []string,
) (interface{}, *ToolResultMetadata, error) {
	metadata := newSyntheticToolMetadata(toolCall, "python")
	metadata.FlowKind = "known_code_execution"
	startedAt := time.Now()

	cleanDeps := sanitizeDependencies(dependencies)
	result, err := d.runPythonTask(ctx, metadata.NodeID, metadata.InstanceID, code, functionName, inputs, cleanDeps, 300)
	if err != nil {
		finalizeSyntheticMetadata(metadata, startedAt, false, err.Error())
		return buildPythonToolFailureOutput(functionName, inputs, cleanDeps, result.result, result.errMsg, result.workerAvailable), metadata, err
	}

	finalizeSyntheticMetadata(metadata, startedAt, true, "")
	return buildPythonToolSuccessOutput(functionName, inputs, cleanDeps, result.result), metadata, nil
}

func (d *Dispatcher) executeSyntheticConditional(
	ctx context.Context,
	toolCall ToolCall,
	_ string,
	condition string,
	data map[string]interface{},
) (interface{}, *ToolResultMetadata, error) {
	metadata := newSyntheticToolMetadata(toolCall, "conditional")
	startedAt := time.Now()

	if d.natsClient == nil || !d.natsClient.IsConnected() {
		err := fmt.Errorf("conditional evaluation unavailable: no connected NATS worker")
		finalizeSyntheticMetadata(metadata, startedAt, false, err.Error())
		return buildConditionalToolFailureOutput(condition, data, nil, err.Error(), false), metadata, err
	}

	natsReq := &executor.NATSTaskRequest{
		TaskID:         metadata.NodeID + "_eval",
		InstanceID:     metadata.InstanceID,
		UserCode:       wrapConditionalExpression(condition),
		FunctionName:   "evaluate_condition",
		Inputs:         data,
		TimeoutSeconds: 60,
		Type:           "python",
		ResourceTier:   "default",
	}

	result, err := d.natsClient.ExecuteTask(ctx, natsReq)
	if err != nil {
		err = fmt.Errorf("condition evaluation failed: %w", err)
		finalizeSyntheticMetadata(metadata, startedAt, false, err.Error())
		return buildConditionalToolFailureOutput(condition, data, nil, err.Error(), true), metadata, err
	}

	if result.Status != "SUCCESS" {
		errMsg := "condition evaluation failed"
		if result.Error != nil {
			errMsg = fmt.Sprint(result.Error)
		}
		finalizeSyntheticMetadata(metadata, startedAt, false, errMsg)
		return buildConditionalToolFailureOutput(condition, data, result, errMsg, true), metadata, fmt.Errorf("%s", errMsg)
	}

	finalizeSyntheticMetadata(metadata, startedAt, true, "")
	return buildConditionalToolSuccessOutput(condition, data, result), metadata, nil
}

func newSyntheticToolMetadata(toolCall ToolCall, nodeType string) *ToolResultMetadata {
	suffix := sanitizeSyntheticID(toolCall.ID)
	return &ToolResultMetadata{
		Tool:       toolCall.Name,
		Status:     "failed",
		Success:    false,
		NodeType:   nodeType,
		NodeID:     fmt.Sprintf("llm-tool-%s-%s", nodeType, suffix),
		InstanceID: fmt.Sprintf("llm-react-%s-%s", nodeType, suffix),
		WorkflowID: "llm-react",
		FlowKind:   "step_tool",
	}
}

func finalizeSyntheticMetadata(metadata *ToolResultMetadata, startedAt time.Time, success bool, errMsg string) {
	metadata.ElapsedMs = time.Since(startedAt).Milliseconds()
	metadata.Success = success
	metadata.Status = "completed"
	if !success {
		metadata.Status = "failed"
		if strings.Contains(strings.ToLower(errMsg), "timeout") {
			metadata.Status = "timeout"
		}
	}
}

func sanitizeDependencies(dependencies []string) []string {
	if len(dependencies) == 0 {
		return nil
	}

	filtered := make([]string, 0, len(dependencies))
	for _, dependency := range dependencies {
		dependency = strings.TrimSpace(dependency)
		if dependency != "" {
			filtered = append(filtered, dependency)
		}
	}
	return filtered
}

func buildPythonToolSuccessOutput(
	functionName string,
	inputs map[string]interface{},
	dependencies []string,
	result *executor.NATSTaskResult,
) map[string]interface{} {
	output := map[string]interface{}{
		"result":        result.Output,
		"function_name": functionName,
		"inputs":        inputs,
		"_python":       buildPythonToolDetails(result, "", true),
	}
	if len(dependencies) > 0 {
		output["dependencies"] = dependencies
	}
	return output
}

func buildPythonToolFailureOutput(
	functionName string,
	inputs map[string]interface{},
	dependencies []string,
	result *executor.NATSTaskResult,
	errMsg string,
	workerAvailable bool,
) map[string]interface{} {
	output := map[string]interface{}{
		"function_name": functionName,
		"inputs":        inputs,
		"_python":       buildPythonToolDetails(result, errMsg, workerAvailable),
	}
	if len(dependencies) > 0 {
		output["dependencies"] = dependencies
	}
	if result != nil && result.Output != nil {
		output["result"] = result.Output
	}
	return output
}

func buildPythonToolDetails(result *executor.NATSTaskResult, errMsg string, workerAvailable bool) map[string]interface{} {
	details := map[string]interface{}{
		"worker_available": workerAvailable,
	}
	if errMsg != "" {
		details["error"] = errMsg
	}
	if result != nil {
		if result.TaskID != "" {
			details["task_id"] = result.TaskID
		}
		if result.InstanceID != "" {
			details["instance_id"] = result.InstanceID
		}
		if result.Status != "" {
			details["worker_status"] = result.Status
		}
		if result.Stdout != "" {
			details["stdout"] = result.Stdout
		}
		if result.Stderr != "" {
			details["stderr"] = result.Stderr
		}
		if result.ExecutionTimeMS > 0 {
			details["execution_time_ms"] = result.ExecutionTimeMS
		}
	}
	return details
}

func buildGeneratedCodeExecutionResult(
	functionName string,
	inputs map[string]interface{},
	dependencies []string,
	exec *pythonTaskExecution,
	success bool,
) map[string]interface{} {
	result := map[string]interface{}{
		"attempted": true,
		"success":   success,
	}

	if success && exec != nil && exec.result != nil {
		result["result"] = exec.result.Output
		result["details"] = buildPythonToolDetails(exec.result, "", exec.workerAvailable)
	} else {
		var rawResult *executor.NATSTaskResult
		var errMsg string
		workerAvailable := true
		if exec != nil {
			rawResult = exec.result
			errMsg = exec.errMsg
			workerAvailable = exec.workerAvailable
		}
		result["error"] = errMsg
		result["details"] = buildPythonToolDetails(rawResult, errMsg, workerAvailable)
		if rawResult != nil && rawResult.Output != nil {
			result["result"] = rawResult.Output
		}
	}

	result["function_name"] = functionName
	result["inputs"] = inputs
	if len(dependencies) > 0 {
		result["dependencies"] = dependencies
	}

	return result
}

func buildConditionalToolSuccessOutput(
	condition string,
	data map[string]interface{},
	result *executor.NATSTaskResult,
) map[string]interface{} {
	boolResult := parseConditionalBoolean(result.Output)
	branchName := "false"
	if boolResult {
		branchName = "true"
	}

	output := map[string]interface{}{
		"_branch":           branchName,
		"_condition_result": boolResult,
		"_conditional":      buildConditionalToolDetails(condition, result, "", true),
	}
	for key, value := range data {
		output[key] = value
	}
	return output
}

func buildConditionalToolFailureOutput(
	condition string,
	data map[string]interface{},
	result *executor.NATSTaskResult,
	errMsg string,
	workerAvailable bool,
) map[string]interface{} {
	output := map[string]interface{}{
		"_branch":      "error",
		"_conditional": buildConditionalToolDetails(condition, result, errMsg, workerAvailable),
	}
	for key, value := range data {
		output[key] = value
	}
	if result != nil && result.Output != nil {
		output["_condition_raw_result"] = result.Output
	}
	return output
}

func buildConditionalToolDetails(
	condition string,
	result *executor.NATSTaskResult,
	errMsg string,
	workerAvailable bool,
) map[string]interface{} {
	details := map[string]interface{}{
		"condition":        condition,
		"worker_available": workerAvailable,
	}
	if errMsg != "" {
		details["error"] = errMsg
	}
	if result != nil {
		if result.TaskID != "" {
			details["task_id"] = result.TaskID
		}
		if result.InstanceID != "" {
			details["instance_id"] = result.InstanceID
		}
		if result.Status != "" {
			details["worker_status"] = result.Status
		}
		if result.Stdout != "" {
			details["stdout"] = result.Stdout
		}
		if result.Stderr != "" {
			details["stderr"] = result.Stderr
		}
		if result.ExecutionTimeMS > 0 {
			details["execution_time_ms"] = result.ExecutionTimeMS
		}
	}
	return details
}

func wrapConditionalExpression(condition string) string {
	return fmt.Sprintf(`
def evaluate_condition(inputs):
    return %s
`, condition)
}

func parseConditionalBoolean(output interface{}) bool {
	if value, ok := output.(bool); ok {
		return value
	}

	normalized := strings.ToLower(strings.TrimSpace(fmt.Sprint(output)))
	return normalized == "true" || normalized == "1" || normalized == "yes" || normalized == "on"
}

func buildWorkflowPreviewToolOutput(message *models.LLMThreadMessage) map[string]interface{} {
	response := map[string]interface{}{
		"status": "created",
	}
	if message == nil {
		return response
	}

	response["preview_message_id"] = message.ID
	meta := models.DecodePersistedThreadMessageMetadata(message.Metadata)
	if meta.Preview == nil {
		return response
	}

	response["workflow_id"] = meta.Preview.WorkflowDefinition.WorkflowID
	response["workflow_name"] = meta.Preview.WorkflowDefinition.Name
	response["intent_summary"] = meta.Preview.IntentSummary
	response["saved"] = meta.Preview.SavedAt != nil
	if meta.Preview.ReuseSourceType != "" {
		response["reuse_source_type"] = meta.Preview.ReuseSourceType
	}
	if meta.Preview.ReuseSourceID != "" {
		response["reuse_source_id"] = meta.Preview.ReuseSourceID
	}
	if meta.Preview.ReuseSourceName != "" {
		response["reuse_source_name"] = meta.Preview.ReuseSourceName
	}

	return response
}

func buildSaveWorkflowToolOutput(
	definition *models.WorkflowDefinition,
	action string,
	previewMessage *models.LLMThreadMessage,
) map[string]interface{} {
	response := map[string]interface{}{
		"status": "saved",
		"action": action,
	}
	if definition != nil {
		response["workflow_id"] = definition.WorkflowID
		response["workflow_name"] = definition.Name
	}
	if previewMessage != nil {
		response["preview_message_id"] = previewMessage.ID
	}
	return response
}

func buildHandoffToolOutput(message *models.LLMThreadMessage, destinationThread *models.LLMThread) map[string]interface{} {
	response := map[string]interface{}{
		"status": "created",
	}
	if message == nil {
		return response
	}

	response["handoff_message_id"] = message.ID
	meta := models.DecodePersistedThreadMessageMetadata(message.Metadata)
	if meta.Handoff == nil {
		return response
	}

	response["title"] = meta.Handoff.Title
	response["workflow_goal"] = meta.Handoff.WorkflowGoal
	response["source_thread_id"] = meta.Handoff.SourceThreadID
	if meta.Handoff.DestinationThreadID != "" {
		response["destination_thread_id"] = meta.Handoff.DestinationThreadID
	}
	if destinationThread != nil {
		response["destination_thread"] = map[string]interface{}{
			"id":    destinationThread.ID,
			"title": destinationThread.Title,
			"mode":  destinationThread.Mode,
		}
	}

	return response
}

func (d *Dispatcher) executeWorkflowNow(
	ctx context.Context,
	workflowID string,
	initialContext map[string]interface{},
	userID string,
) (*models.ExecuteWorkflowResponse, error) {
	instance, err := d.stateManager.CreateAndStartWorkflowInstance(
		ctx,
		workflowID,
		userID,
		initialContext,
		state.WithInvocationMode("sync"),
		state.WithCallerContext(models.CallerContext{
			Type:   models.CallerAgent,
			UserID: userID,
		}),
	)
	if err != nil {
		return nil, err
	}

	return d.stateManager.WaitForWorkflowCompletion(ctx, instance.InstanceID, 600)
}

func errorText(err error) string {
	if err == nil {
		return ""
	}
	return err.Error()
}

func (d *Dispatcher) normalizeWorkflowToolDefinition(
	workflowID string,
	definition models.WorkflowDefinition,
	userID string,
) (models.WorkflowDefinition, error) {
	workflowID = strings.TrimSpace(workflowID)
	if workflowID == "" {
		return models.WorkflowDefinition{}, fmt.Errorf("workflow_id is required")
	}

	if strings.TrimSpace(definition.WorkflowID) != "" && strings.TrimSpace(definition.WorkflowID) != workflowID {
		return models.WorkflowDefinition{}, fmt.Errorf("workflow_id must match workflow_definition.workflow_id when both are provided")
	}

	definition.WorkflowID = workflowID
	definition.UserID = userID
	for idx := range definition.Nodes {
		if definition.Nodes[idx].NodeType == "python" && strings.TrimSpace(definition.Nodes[idx].FunctionName) == "" {
			definition.Nodes[idx].FunctionName = "main"
		}
	}
	if _, err := d.workflowManager.ValidateWorkflowDefinition(&definition); err != nil {
		return models.WorkflowDefinition{}, fmt.Errorf("invalid workflow definition: %w", err)
	}

	return definition, nil
}
