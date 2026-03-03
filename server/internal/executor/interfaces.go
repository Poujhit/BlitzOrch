package executor

import (
	"blitzorch/internal/models"
	"context"
)

// ExecutionDispatcher is an interface for executing nodes.
type ExecutionDispatcher interface {
	ExecuteNode(ctx context.Context, request *models.NodeExecutionRequest, stateUpdater StateUpdater) error
	Shutdown()
}

// StateUpdater is an interface for the StateManager to update node statuses.
type StateUpdater interface {
	UpdateNodeStatus(ctx context.Context, instanceID, nodeID string, newStatus models.NodeInstanceStatus, message string, output interface{}) error
}

// AgentActuator is an interface for agentic node execution hooks.
type AgentActuator interface {
	ProcessAgenticNode(ctx context.Context, nodeDef *models.NodeRuntime, resolvedInputs map[string]interface{}) (interface{}, error, models.NodeInstanceStatus)
}
