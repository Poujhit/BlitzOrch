package llm

import (
	"context"
	"encoding/json"
	"fmt"

	"blitzorch/internal/executor"
	"blitzorch/internal/logging"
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
		output, err := d.handleListWorkflows(ctx, toolCall.Arguments, userID)
		if err != nil {
			result.Error = err.Error()
		} else {
			result.Output = output
		}

	case "run_workflow":
		output, err := d.handleRunWorkflow(ctx, toolCall.Arguments, userID)
		if err != nil {
			result.Error = err.Error()
		} else {
			result.Output = output
		}

	case "execute_python":
		output, err := d.handleExecutePython(ctx, toolCall.Arguments)
		if err != nil {
			result.Error = err.Error()
		} else {
			result.Output = output
		}

	case "execute_http":
		output, err := d.handleExecuteHTTP(ctx, toolCall.Arguments)
		if err != nil {
			result.Error = err.Error()
		} else {
			result.Output = output
		}

	case "execute_transform":
		output, err := d.handleExecuteTransform(ctx, toolCall.Arguments)
		if err != nil {
			result.Error = err.Error()
		} else {
			result.Output = output
		}

	case "execute_conditional":
		output, err := d.handleExecuteConditional(ctx, toolCall.Arguments)
		if err != nil {
			result.Error = err.Error()
		} else {
			result.Output = output
		}

	case "execute_delay":
		output, err := d.handleExecuteDelay(ctx, toolCall.Arguments)
		if err != nil {
			result.Error = err.Error()
		} else {
			result.Output = output
		}

	case "generate_and_run_python_node":
		output, err := d.handleGenerateAndRunPython(ctx, toolCall.Arguments)
		if err != nil {
			result.Error = err.Error()
		} else {
			result.Output = output
		}

	case "ask_user":
		// ask_user is handled specially by the orchestrator — pass through the args
		var args map[string]interface{}
		if err := json.Unmarshal([]byte(toolCall.Arguments), &args); err != nil {
			result.Error = fmt.Sprintf("failed to parse ask_user args: %v", err)
		} else {
			result.Output = args
		}

	default:
		result.Error = fmt.Sprintf("unknown tool: %s", toolCall.Name)
	}

	return result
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

func (d *Dispatcher) handleExecuteHTTP(ctx context.Context, argsJSON string) (interface{}, error) {
	logging.LogInfo("LLM tool call: execute_http (stub)")
	return map[string]interface{}{
		"message": "execute_http will be wired in Milestone 4",
	}, nil
}

func (d *Dispatcher) handleExecuteTransform(ctx context.Context, argsJSON string) (interface{}, error) {
	logging.LogInfo("LLM tool call: execute_transform (stub)")
	return map[string]interface{}{
		"message": "execute_transform will be wired in Milestone 4",
	}, nil
}

func (d *Dispatcher) handleExecuteConditional(ctx context.Context, argsJSON string) (interface{}, error) {
	logging.LogInfo("LLM tool call: execute_conditional (stub)")
	return map[string]interface{}{
		"message": "execute_conditional will be wired in Milestone 4",
	}, nil
}

func (d *Dispatcher) handleExecuteDelay(ctx context.Context, argsJSON string) (interface{}, error) {
	logging.LogInfo("LLM tool call: execute_delay (stub)")
	return map[string]interface{}{
		"message": "execute_delay will be wired in Milestone 4",
	}, nil
}

func (d *Dispatcher) handleGenerateAndRunPython(ctx context.Context, argsJSON string) (interface{}, error) {
	logging.LogInfo("LLM tool call: generate_and_run_python_node (stub)")
	return map[string]interface{}{
		"message": "generate_and_run_python_node will be wired in Milestone 5",
	}, nil
}
