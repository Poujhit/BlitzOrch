package executor

import (
	"context"
	"fmt"

	"blitzorch/internal/logging"
	"blitzorch/internal/models"
)

// SimpleAgentHook is a basic implementation of AgentActuator.
type SimpleAgentHook struct{}

// NewSimpleAgentHook creates a new SimpleAgentHook.
func NewSimpleAgentHook() *SimpleAgentHook {
	return &SimpleAgentHook{}
}

// ProcessAgenticNode processes an agentic node.
func (h *SimpleAgentHook) ProcessAgenticNode(
	ctx context.Context,
	nodeDef *models.NodeRuntime,
	resolvedInputs map[string]interface{},
) (interface{}, error, models.NodeInstanceStatus) {
	logging.LogInfo("SimpleAgentHook: Processing agentic node '%s' with function '%s'", nodeDef.NodeID, nodeDef.FunctionName)

	// Stub implementation
	output := map[string]interface{}{
		"status":  "completed",
		"message": fmt.Sprintf("Agentic node '%s' processed (stub)", nodeDef.NodeID),
		"inputs":  resolvedInputs,
	}

	return output, nil, models.NodeStatusCompleted
}
