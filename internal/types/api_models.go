package types

// --- Workflow Definition Messages ---
type WorkflowDefinition struct {
	WorkflowID  string           `json:"workflow_id"`
	Name        string           `json:"name"`
	Description string           `json:"description"`
	Tasks       []TaskDefinition `json:"tasks"`
}

type TaskDefinition struct {
	TaskID    string            `json:"task_id"`
	Type      string            `json:"type"`       // e.g., "python", "agentic"
	Inputs    map[string]string `json:"inputs"`     // Key-value pairs for initial inputs
	Outputs   []string          `json:"outputs"`    // Expected output keys
	NextTasks []string          `json:"next_tasks"` // Task IDs that depend on this task's completion
}

// --- Request and Response Messages ---
type CreateWorkflowRequest struct {
	Definition WorkflowDefinition `json:"definition"`
}

type CreateWorkflowResponse struct {
	WorkflowID string `json:"workflow_id"`
	Success    bool   `json:"success"`
	Message    string `json:"message"` // e.g., "Workflow created successfully", "Validation error"
}

type TriggerWorkflowRequest struct {
	WorkflowID     string            `json:"workflow_id"`
	InitialContext map[string]string `json:"initial_context"` // Initial data/context for the workflow instance
}

type TriggerWorkflowResponse struct {
	InstanceID string `json:"instance_id"` // Unique ID for the workflow instance
	Success    bool   `json:"success"`
	Message    string `json:"message"`
}

type GetWorkflowStatusRequest struct {
	InstanceID string `json:"instance_id"`
}

type GetWorkflowStatusResponse struct {
	InstanceID    string                `json:"instance_id"`
	WorkflowID    string                `json:"workflow_id"`
	CurrentStatus string                `json:"current_status"` // e.g., "RUNNING", "COMPLETED", "FAILED", "PENDING"
	TaskStatuses  map[string]TaskStatus `json:"task_statuses"`  // Map of task_id to its status
	HistoricalLog string                `json:"historical_log"` // Simplified: just a string of events for now
}

type TaskStatus struct {
	Status        string            `json:"status"`          // e.g., "PENDING", "RUNNING", "COMPLETED", "FAILED"
	Message       string            `json:"message"`         // e.g., "Task started", "Error executing script"
	Outputs       map[string]string `json:"outputs"`         // Actual outputs produced by the task
	StartTimeUnix int64             `json:"start_time_unix"` // Unix timestamp
	EndTimeUnix   int64             `json:"end_time_unix"`   // Unix timestamp
}
