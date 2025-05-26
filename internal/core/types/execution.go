package types

// TaskExecutionRequest is the message sent from the State Manager
// to the Execution Coordinator to request a task to be run.
type TaskExecutionRequest struct {
	InstanceID        string                 `json:"instance_id"`
	WorkflowID        string                 `json:"workflow_id"`
	TaskID            string                 `json:"task_id"`
	TaskType          string                 `json:"task_type"` // e.g., "python", "agentic"
	FunctionName      string                 `json:"function_name"`
	PythonCode        string                 `json:"python_code,omitempty"` // Decompressed, for "python" tasks
	ResolvedInputs    map[string]interface{} `json:"resolved_inputs"`
	GlobalPipPackages []PipPackage           `json:"global_pip_packages,omitempty"` // For "python" tasks
	UserID            string                 `json:"user_id,omitempty"`
}
