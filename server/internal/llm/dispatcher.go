package llm

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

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
}

// NewDispatcher creates a new tool call dispatcher.
func NewDispatcher(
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
	}
}

// Dispatch routes a tool call to the appropriate handler and returns the result.
// toolName is the function name from the LLM's tool_call.
// argsJSON is the raw JSON arguments string.
func (d *Dispatcher) Dispatch(ctx context.Context, toolCall ToolCall, userID string) *ToolResult {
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

	case "run_workflow":
		startedAt := time.Now()
		output, err := d.handleRunWorkflow(ctx, toolCall.Arguments, userID)
		if err != nil {
			result.Error = err.Error()
		} else {
			result.Output = output
		}
		result.Metadata = buildToolMetadata(toolCall.Name, "workflow", time.Since(startedAt), err == nil, result.Error)

	case "execute_python":
		startedAt := time.Now()
		output, err := d.handleExecutePython(ctx, toolCall.Arguments)
		if err != nil {
			result.Error = err.Error()
		} else {
			result.Output = output
		}
		result.Metadata = buildToolMetadata(toolCall.Name, "python", time.Since(startedAt), err == nil, result.Error)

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
		startedAt := time.Now()
		output, err := d.handleExecuteConditional(ctx, toolCall.Arguments)
		if err != nil {
			result.Error = err.Error()
		} else {
			result.Output = output
		}
		result.Metadata = buildToolMetadata(toolCall.Name, "conditional", time.Since(startedAt), err == nil, result.Error)

	case "execute_delay":
		output, metadata, err := d.handleExecuteDelay(ctx, toolCall, userID)
		if err != nil {
			result.Error = err.Error()
		}
		result.Output = output
		result.Metadata = metadata

	case "generate_and_run_python_node":
		startedAt := time.Now()
		output, err := d.handleGenerateAndRunPython(ctx, toolCall.Arguments)
		if err != nil {
			result.Error = err.Error()
		} else {
			result.Output = output
		}
		result.Metadata = buildToolMetadata(toolCall.Name, "python", time.Since(startedAt), err == nil, result.Error)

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

// --- Stub handlers (wired in subsequent milestones) ---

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
	for _, wf := range workflows {
		// apply optional filtering
		if args.Filter != "" {
			// very basic contains
			// In production, we'd want case-insensitive matching, but let's keep it simple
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
	return results, nil
}

func (d *Dispatcher) handleRunWorkflow(ctx context.Context, argsJSON string, userID string) (interface{}, error) {
	logging.LogInfo("LLM tool call: run_workflow")
	var args struct {
		WorkflowID string                 `json:"workflow_id"`
		Inputs     map[string]interface{} `json:"inputs"`
	}
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return nil, fmt.Errorf("failed to parse run_workflow args: %w", err)
	}

	if args.WorkflowID == "" {
		return nil, fmt.Errorf("workflow_id is required")
	}

	// 1. Create and start instance
	instance, err := d.stateManager.CreateAndStartWorkflowInstance(
		ctx,
		args.WorkflowID,
		userID,
		args.Inputs,
		state.WithInvocationMode("sync"), // LLMs usually wait for result
	)
	if err != nil {
		return nil, fmt.Errorf("failed to start workflow: %w", err)
	}

	// 2. Wait for completion (60 seconds max)
	res, err := d.stateManager.WaitForWorkflowCompletion(ctx, instance.InstanceID, 60)
	if err != nil {
		return nil, fmt.Errorf("workflow execution failed or timed out: %w", err)
	}

	// 3. Return the result
	return res, nil
}

func (d *Dispatcher) handleExecutePython(ctx context.Context, argsJSON string) (interface{}, error) {
	logging.LogInfo("LLM tool call: execute_python (stub)")
	return map[string]interface{}{
		"message": "execute_python will be wired in Milestone 4",
	}, nil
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

	execResult := d.executeSyntheticNode(ctx, toolCall, userID, "http", config, map[string]interface{}{})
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

	execResult := d.executeSyntheticNode(ctx, toolCall, userID, "transform", config, args.Data)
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

func (d *Dispatcher) handleExecuteConditional(ctx context.Context, argsJSON string) (interface{}, error) {
	logging.LogInfo("LLM tool call: execute_conditional (stub)")
	return map[string]interface{}{
		"message": "execute_conditional will be wired in Milestone 4",
	}, nil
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
	}, map[string]interface{}{})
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

func (d *Dispatcher) handleGenerateAndRunPython(ctx context.Context, argsJSON string) (interface{}, error) {
	logging.LogInfo("LLM tool call: generate_and_run_python_node (stub)")
	return map[string]interface{}{
		"message": "generate_and_run_python_node will be wired in Milestone 5",
	}, nil
}

func (d *Dispatcher) executeSyntheticNode(
	ctx context.Context,
	toolCall ToolCall,
	userID string,
	nodeType string,
	config map[string]interface{},
	resolvedInputs map[string]interface{},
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
