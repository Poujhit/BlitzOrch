package executor

import (
	"context"

	"blitzorch/internal/models"
)

// NodeHandler defines the interface for executing a specific type of node.
type NodeHandler interface {
	Execute(ctx context.Context, req *models.NodeExecutionRequest) (interface{}, error, models.NodeInstanceStatus)
}
