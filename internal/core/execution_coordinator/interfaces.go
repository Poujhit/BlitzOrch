package execution_coordinator

import (
	"BlitzOrch/internal/core/types"
	"context"
)

// ExecutionDispatcher is an interface that the ExecutionCoordinator must implement
// for the StateManager to dispatch tasks.
type ExecutionDispatcher interface {
	ExecuteTask(ctx context.Context, request types.TaskExecutionRequest) error
	Shutdown() // For graceful shutdown
}

// StateUpdater is an interface that the StateManager must implement
// for the ExecutionCoordinator to update task statuses.
type StateUpdater interface {
	UpdateTaskStatus(ctx context.Context, instanceID, taskID string, newStatus types.TaskInstanceStatus, message string, output interface{}) error
}
