package models

// NodeExecutionRequest is the message sent to the executor to run a node.
// Renamed from TaskExecutionRequest to use Node terminology.
type NodeExecutionRequest struct {
	InstanceID     string                 `json:"instance_id"`
	WorkflowID     string                 `json:"workflow_id"`
	NodeID         string                 `json:"node_id"`   // Renamed from TaskID
	NodeType       string                 `json:"node_type"` // "python", "http", "transform", "conditional"
	FunctionName   string                 `json:"function_name,omitempty"`
	PythonCode     string                 `json:"python_code,omitempty"` // For python nodes
	Config         map[string]interface{} `json:"config,omitempty"`      // For prebuilt nodes
	ResolvedInputs map[string]interface{} `json:"resolved_inputs"`       // Inputs after connection resolution
	UserID         string                 `json:"user_id,omitempty"`
}

// NodeExecutionResult represents the result of executing a node
type NodeExecutionResult struct {
	NodeID          string                 `json:"node_id"`
	Success         bool                   `json:"success"`
	Output          map[string]interface{} `json:"output,omitempty"`
	Error           string                 `json:"error,omitempty"`
	ExecutionTimeMs int64                  `json:"execution_time_ms"`
}
