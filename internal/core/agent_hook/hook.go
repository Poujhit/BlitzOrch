package agent_hook

import (
	"context"
	"fmt"
	"time"

	"BlitzOrch/internal/core/types"
	"BlitzOrch/internal/logging"
)

// AgentActuator is an interface for processing agentic tasks.
type AgentActuator interface {
	ProcessAgenticTask(ctx context.Context, taskDefinition *types.Task, inputs map[string]interface{}) (output interface{}, err error, finalStatus types.TaskInstanceStatus)
}

// SimpleAgentHook is a basic implementation of AgentActuator.
type SimpleAgentHook struct{}

// NewSimpleAgentHook creates a new SimpleAgentHook.
func NewSimpleAgentHook() *SimpleAgentHook {
	return &SimpleAgentHook{}
}

// ProcessAgenticTask is the placeholder implementation for agentic tasks.
func (h *SimpleAgentHook) ProcessAgenticTask(
	ctx context.Context,
	taskDefinition *types.Task,
	inputs map[string]interface{},
) (output interface{}, err error, finalStatus types.TaskInstanceStatus) {

	logging.Info(fmt.Sprintf("AgentHook: Processing agentic task ID '%s', function '%s'", taskDefinition.ID, taskDefinition.FunctionName))
	logging.Info(fmt.Sprintf("AgentHook: Inputs received for '%s': %+v", taskDefinition.ID, inputs))

	time.Sleep(150 * time.Millisecond)

	mockOutput := map[string]interface{}{
		"agent_hook_message":   fmt.Sprintf("Placeholder agentic action for '%s' completed.", taskDefinition.FunctionName),
		"received_inputs_echo": inputs,
		"processed_at":         time.Now().UTC().Format(time.RFC3339),
	}

	logging.Info(fmt.Sprintf("AgentHook: Task '%s' processed. Output: %+v", taskDefinition.ID, mockOutput))
	return mockOutput, nil, types.TaskStatusInstanceCompleted
}
