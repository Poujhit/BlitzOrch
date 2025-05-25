package types

// PipPackage defines a Python package requirement.
type PipPackage struct {
	Name    string `json:"name"`
	Version string `json:"version,omitempty"` // Optional version (e.g., "==1.0.0")
	Source  string `json:"source,omitempty"`  // e.g., "pypi", "https://my.pypi.server/simple"
}

// --- Workflow Definition Messages (for API payload) ---
type WorkflowDefinition struct {
	WorkflowID        string           `json:"workflow_id"`
	Name              string           `json:"name"`
	Description       string           `json:"description"`
	GlobalPipPackages []PipPackage     `json:"global_pip_packages,omitempty"`
	Tasks             []TaskDefinition `json:"tasks"`
	UserID            string           `json:"user_id,omitempty"` // User ID for context/path construction (if needed later)
}

type TaskDefinition struct {
	TaskID           string            `json:"task_id"`
	Type             string            `json:"type"`          // e.g., "python", "agentic"
	FunctionName     string            `json:"function_name"` // Name of the function within the PythonCode
	PythonCode       string            `json:"python_code"`   // **Re-added: Raw Python code provided by user**
	InitialInputs    map[string]string `json:"initial_inputs,omitempty"`
	DataDependencies map[string]string `json:"data_dependencies,omitempty"` // Maps Python function parameter names to source task_id
	NextTasks        []string          `json:"next_tasks,omitempty"`        // Still needed for DAG control flow
}

// --- Request and Response Messages (remain the same) ---
type CreateWorkflowRequest struct {
	Definition WorkflowDefinition `json:"definition"`
}

type CreateWorkflowResponse struct {
	WorkflowID string `json:"workflow_id"`
	Success    bool   `json:"success"`
	Message    string `json:"message"`
}

type TriggerWorkflowRequest struct {
	WorkflowID     string            `json:"workflow_id"`
	UserID         string            `json:"user_id"`
	InitialContext map[string]string `json:"initial_context,omitempty"`
}

type TriggerWorkflowResponse struct {
	InstanceID string `json:"instance_id"`
	Success    bool   `json:"success"`
	Message    string `json:"message"`
}

type GetWorkflowStatusRequest struct {
	InstanceID string `json:"instance_id"`
}

type GetWorkflowStatusResponse struct {
	InstanceID    string                `json:"instance_id"`
	WorkflowID    string                `json:"workflow_id"`
	CurrentStatus string                `json:"current_status"`
	TaskStatuses  map[string]TaskStatus `json:"task_statuses"`
	HistoricalLog string                `json:"historical_log"`
}

type TaskStatus struct {
	Status        string            `json:"status"`
	Message       string            `json:"message"`
	Outputs       map[string]string `json:"outputs"`
	StartTimeUnix int64             `json:"start_time_unix"`
	EndTimeUnix   int64             `json:"end_time_unix"`
}
