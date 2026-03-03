package state

import "time"

// WorkflowEventType categorizes events within a workflow execution.
type WorkflowEventType string

const (
	EventNodeStatusChanged WorkflowEventType = "node_status"
	EventWorkflowCompleted WorkflowEventType = "workflow_complete"
	EventWorkflowFailed    WorkflowEventType = "workflow_failed"
)

// WorkflowEvent is the payload pushed to event channels.
type WorkflowEvent struct {
	Type       WorkflowEventType      `json:"type"`
	InstanceID string                 `json:"instance_id"`
	WorkflowID string                 `json:"workflow_id,omitempty"`
	NodeID     string                 `json:"node_id,omitempty"`
	Status     string                 `json:"status"`
	Output     map[string]interface{} `json:"output,omitempty"`
	Error      string                 `json:"error,omitempty"`
	DurationMs int64                  `json:"duration_ms,omitempty"`
	Timestamp  time.Time              `json:"timestamp"`
}
