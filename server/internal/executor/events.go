package executor

import (
	"blitzorch/internal/models"
	"time"
)

// ExecutionEvent represents a status update for a node execution.
type ExecutionEvent struct {
	InstanceID   string
	NodeID       string
	Status       models.NodeInstanceStatus
	Timestamp    time.Time
	Message      string
	Output       interface{}
	ErrorMessage string
}
