package models

import (
	"errors"
	"fmt"
	"sync"
	"time"
)

// WorkflowInstanceStatus represents the possible statuses of a workflow instance.
type WorkflowInstanceStatus string

const (
	InstanceStatusPending   WorkflowInstanceStatus = "PENDING"
	InstanceStatusQueued    WorkflowInstanceStatus = "QUEUED"
	InstanceStatusRunning   WorkflowInstanceStatus = "RUNNING"
	InstanceStatusCompleted WorkflowInstanceStatus = "COMPLETED"
	InstanceStatusFailed    WorkflowInstanceStatus = "FAILED"
	InstanceStatusCancelled WorkflowInstanceStatus = "CANCELLED"
)

// NodeInstanceStatus represents the possible statuses of a node instance.
type NodeInstanceStatus string

const (
	NodeStatusPending    NodeInstanceStatus = "PENDING"
	NodeStatusReady      NodeInstanceStatus = "READY"
	NodeStatusDispatched NodeInstanceStatus = "DISPATCHED"
	NodeStatusRunning    NodeInstanceStatus = "RUNNING"
	NodeStatusCompleted  NodeInstanceStatus = "COMPLETED"
	NodeStatusFailed     NodeInstanceStatus = "FAILED"
	NodeStatusSkipped    NodeInstanceStatus = "SKIPPED"
	NodeStatusTimeout    NodeInstanceStatus = "TIMEOUT"
)

// WorkflowInstance represents the runtime state of a single workflow execution.
type WorkflowInstance struct {
	InstanceID     string                   `json:"instance_id"`
	WorkflowID     string                   `json:"workflow_id"`
	UserID         string                   `json:"user_id,omitempty"`
	Status         WorkflowInstanceStatus   `json:"status"`
	Nodes          map[string]*NodeInstance `json:"nodes"` // Renamed from Tasks
	InitialContext map[string]interface{}   `json:"initial_context,omitempty"`
	DataStore      map[string]interface{}   `json:"-"` // Stores outputs from executed nodes
	Definition     *WorkflowRuntime         `json:"-"` // Reference to the runtime workflow definition
	CreatedAt      time.Time                `json:"created_at"`
	UpdatedAt      time.Time                `json:"updated_at"`
	CompletedAt    *time.Time               `json:"completed_at,omitempty"`
	ErrorMessage   string                   `json:"error_message,omitempty"`
	EventLog       []string                 `json:"event_log"`

	// Phase 1.8: Async invocation support
	InvocationMode string        `json:"invocation_mode,omitempty"` // "sync" or "async"
	Caller         CallerContext `json:"caller,omitempty"`          // Who triggered this run

	Mu sync.RWMutex `json:"-"`
}

// NodeInstance represents the runtime state of a single node within a workflow instance.
type NodeInstance struct {
	NodeID         string                 `json:"node_id"` // Renamed from TaskID
	InstanceID     string                 `json:"instance_id"`
	Status         NodeInstanceStatus     `json:"status"`
	NodeType       string                 `json:"node_type"`
	FunctionName   string                 `json:"function_name,omitempty"`
	PythonCode     string                 `json:"-"` // Plain text code (no compression)
	Config         map[string]interface{} `json:"-"` // For prebuilt nodes
	ResolvedInputs map[string]interface{} `json:"-"` // Inputs after resolving connections
	Output         interface{}            `json:"-"` // Output from execution
	RetryCount     int                    `json:"retry_count"`
	StartedAt      *time.Time             `json:"started_at,omitempty"`
	CompletedAt    *time.Time             `json:"completed_at,omitempty"`
	ErrorMessage   string                 `json:"error_message,omitempty"`
	ExecutionNode  string                 `json:"execution_node,omitempty"` // Which worker executed this
}

// NewWorkflowInstance creates a new WorkflowInstance from a runtime workflow definition.
func NewWorkflowInstance(definition *WorkflowRuntime, instanceID, userID string, initialContext map[string]interface{}) (*WorkflowInstance, error) {
	if definition == nil {
		return nil, errors.New("workflow definition cannot be nil for new instance")
	}
	now := time.Now()
	instance := &WorkflowInstance{
		InstanceID:     instanceID,
		WorkflowID:     definition.ID,
		UserID:         userID,
		Status:         InstanceStatusPending,
		Nodes:          make(map[string]*NodeInstance),
		InitialContext: initialContext,
		DataStore:      make(map[string]interface{}),
		Definition:     definition,
		CreatedAt:      now,
		UpdatedAt:      now,
		EventLog:       []string{fmt.Sprintf("%s: Instance created.", now.Format(time.RFC3339))},
	}

	// Initialize node instances from the workflow definition
	for nodeID, nodeDef := range definition.Nodes {
		instance.Nodes[nodeID] = &NodeInstance{
			NodeID:       nodeID,
			InstanceID:   instanceID,
			Status:       NodeStatusPending,
			NodeType:     nodeDef.NodeType,
			FunctionName: nodeDef.FunctionName,
			PythonCode:   nodeDef.PythonCode,
			Config:       nodeDef.Config,
		}
	}
	return instance, nil
}

// ToAPINodeStatus converts NodeInstance to API's NodeStatus.
func (ni *NodeInstance) ToAPINodeStatus() NodeStatus {
	var outputMap map[string]interface{}
	if ni.Output != nil {
		if m, ok := ni.Output.(map[string]interface{}); ok {
			outputMap = m
		} else {
			outputMap = map[string]interface{}{"result": ni.Output}
		}
	}
	apiStatus := NodeStatus{
		Status:  string(ni.Status),
		Message: ni.ErrorMessage,
		Outputs: outputMap,
	}
	if ni.StartedAt != nil {
		apiStatus.StartTimeUnix = ni.StartedAt.Unix()
	}
	if ni.CompletedAt != nil {
		apiStatus.EndTimeUnix = ni.CompletedAt.Unix()
	}
	return apiStatus
}

// AddEvent adds a timestamped event to the workflow instance log.
func (wi *WorkflowInstance) AddEvent(message string) {
	wi.Mu.Lock()
	defer wi.Mu.Unlock()
	entry := fmt.Sprintf("%s: %s", time.Now().Format(time.RFC3339), message)
	wi.EventLog = append(wi.EventLog, entry)
	wi.UpdatedAt = time.Now()
}

// GetNodeOutput retrieves the output of a completed node from the DataStore.
func (wi *WorkflowInstance) GetNodeOutput(nodeID string) (interface{}, bool) {
	wi.Mu.RLock()
	defer wi.Mu.RUnlock()
	output, exists := wi.DataStore[nodeID]
	return output, exists
}

// SetNodeOutput stores the output of a node in the DataStore.
func (wi *WorkflowInstance) SetNodeOutput(nodeID string, output interface{}) {
	wi.Mu.Lock()
	defer wi.Mu.Unlock()
	wi.DataStore[nodeID] = output
	wi.UpdatedAt = time.Now()
}
