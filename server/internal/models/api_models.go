package models

// PipPackage defines a Python package requirement.
type PipPackage struct {
	Name          string `json:"name"`
	Version       string `json:"version,omitempty"`        // Optional version (e.g., "==1.0.0")
	Source        string `json:"source,omitempty"`         // e.g., "pypi", "https://my.pypi.server/simple"
	Username      string `json:"username,omitempty"`       // Username for private PyPI server authentication
	Password      string `json:"password,omitempty"`       // Password for private PyPI server authentication
	InstallStatus string `json:"install_status,omitempty"` // "pending" | "installed" | "failed"
	InstallError  string `json:"install_error,omitempty"`  // Last pip error message (empty on success)
}

// --- Workflow Definition Messages (for API payload) ---

// WorkflowDefinition is the API request payload for creating/updating workflows
type WorkflowDefinition struct {
	WorkflowID  string           `json:"workflow_id"`
	Name        string           `json:"name"`
	Description string           `json:"description"`
	Nodes       []NodeDefinition `json:"nodes"` // Renamed from Tasks
	UserID      string           `json:"user_id,omitempty"`
}

// NodeDefinition is the API payload for a single node (renamed from TaskDefinition)
type NodeDefinition struct {
	NodeID       string                 `json:"node_id"`   // Renamed from TaskID
	NodeType     string                 `json:"node_type"` // "python", "http", "transform", "conditional"
	FunctionName string                 `json:"function_name,omitempty"`
	PythonCode   string                 `json:"python_code,omitempty"`   // For python type
	Config       map[string]interface{} `json:"config,omitempty"`        // For prebuilt types
	InputSchema  map[string]interface{} `json:"input_schema,omitempty"`  // Expected inputs
	OutputSchema map[string]interface{} `json:"output_schema,omitempty"` // Produced outputs
	Inputs       map[string]interface{} `json:"inputs,omitempty"`        // Static inputs
	Connections  map[string]string      `json:"connections,omitempty"`   // {"param": "node_id.output_key"}
	NextNodes    []string               `json:"next_nodes,omitempty"`    // DAG connections
	PositionX    int                    `json:"position_x"`              // Canvas position
	PositionY    int                    `json:"position_y"`              // Canvas position

	// NATS worker configuration
	ResourceTier string   `json:"resource_tier,omitempty"` // "default", "heavy", "gpu"
	Dependencies []string `json:"dependencies,omitempty"`  // pip packages needed
}

// --- Request and Response Messages ---

type CreateWorkflowRequest struct {
	Definition WorkflowDefinition `json:"definition"`
}

type CreateWorkflowResponse struct {
	WorkflowID string `json:"workflow_id"`
	Success    bool   `json:"success"`
	Message    string `json:"message"`
}

type TriggerWorkflowRequest struct {
	InitialContext map[string]interface{} `json:"initial_context,omitempty"`
	InvocationMode string                 `json:"invocation_mode,omitempty"` // "sync" (default) or "async"
	CallbackURL    string                 `json:"callback_url,omitempty"`    // URL to POST results to (async only)
}

// CallerType identifies who or what triggered a workflow run.
type CallerType string

const (
	CallerUser  CallerType = "user"
	CallerAgent CallerType = "agent"   // Phase 2: LLM agents
	CallerAPI   CallerType = "api_key" // Future: API key callers
)

// CallerContext carries metadata about the initiator of a workflow execution.
// In Phase 2, agents will pass their AgentID and ParentInstanceID here.
type CallerContext struct {
	Type             CallerType `json:"caller_type"`
	UserID           string     `json:"user_id"`
	AgentID          string     `json:"agent_id,omitempty"` // Phase 2
	CallbackURL      string     `json:"callback_url,omitempty"`
	ParentInstanceID string     `json:"parent_instance_id,omitempty"` // Phase 2: sub-workflow tracking
}

// AsyncTriggerResponse is returned when a workflow is triggered in async mode.
type AsyncTriggerResponse struct {
	InstanceID string `json:"instance_id"`
	WorkflowID string `json:"workflow_id"`
	Status     string `json:"status"` // "RUNNING"
	Message    string `json:"message"`
}

type TriggerWorkflowResponse struct {
	InstanceID string `json:"instance_id"`
	Success    bool   `json:"success"`
	Message    string `json:"message"`
}

// ExecuteWorkflowResponse is returned when executing a workflow synchronously
type ExecuteWorkflowResponse struct {
	InstanceID    string                 `json:"instance_id"`
	WorkflowID    string                 `json:"workflow_id"`
	Success       bool                   `json:"success"`
	Status        string                 `json:"status"` // COMPLETED or FAILED
	NodeOutputs   map[string]interface{} `json:"node_outputs"`
	NodeStatuses  map[string]NodeStatus  `json:"node_statuses"`
	ErrorMessage  string                 `json:"error_message,omitempty"`
	ExecutionTime int64                  `json:"execution_time_ms"`
}

type GetWorkflowStatusRequest struct {
	InstanceID string `json:"instance_id"`
}

type GetWorkflowStatusResponse struct {
	InstanceID    string                `json:"instance_id"`
	WorkflowID    string                `json:"workflow_id"`
	CurrentStatus string                `json:"current_status"`
	NodeStatuses  map[string]NodeStatus `json:"node_statuses"`
}

// NodeStatus represents the execution status of a single node (renamed from TaskStatus)
type NodeStatus struct {
	Status        string                 `json:"status"`
	Message       string                 `json:"message,omitempty"`
	Outputs       map[string]interface{} `json:"outputs,omitempty"`
	StartTimeUnix int64                  `json:"start_time_unix,omitempty"`
	EndTimeUnix   int64                  `json:"end_time_unix,omitempty"`
}

// SpeedrunRequest is the request payload for schema discovery
type SpeedrunRequest struct {
	NodeType     string                 `json:"node_type"`
	FunctionName string                 `json:"function_name,omitempty"`
	PythonCode   string                 `json:"python_code,omitempty"`
	Dependencies []string               `json:"dependencies,omitempty"`
	Config       map[string]interface{} `json:"config,omitempty"`
	TestInputs   map[string]interface{} `json:"test_inputs"`
}

// SpeedrunResponse is the response from schema discovery execution
type SpeedrunResponse struct {
	Success         bool                   `json:"success"`
	Output          interface{}            `json:"output,omitempty"`
	InferredSchema  map[string]interface{} `json:"inferred_schema,omitempty"`
	ExecutionTimeMs int64                  `json:"execution_time_ms"`
	ErrorMessage    string                 `json:"error_message,omitempty"`
}
