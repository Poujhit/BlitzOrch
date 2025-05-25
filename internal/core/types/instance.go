package types

import (
	"errors" // Make sure this is imported
	"fmt"
	"sync"
	"time"
)

// WorkflowInstanceStatus represents the possible statuses of a workflow instance.
type WorkflowInstanceStatus string

const (
	InstanceStatusPending   WorkflowInstanceStatus = "PENDING"
	InstanceStatusQueued    WorkflowInstanceStatus = "QUEUED" // Ready to start, waiting for initial task dispatch
	InstanceStatusRunning   WorkflowInstanceStatus = "RUNNING"
	InstanceStatusCompleted WorkflowInstanceStatus = "COMPLETED"
	InstanceStatusFailed    WorkflowInstanceStatus = "FAILED"
	InstanceStatusCancelled WorkflowInstanceStatus = "CANCELLED" // Future: For manual cancellation
)

// TaskInstanceStatus represents the possible statuses of a task instance.
type TaskInstanceStatus string

const (
	TaskStatusInstancePending    TaskInstanceStatus = "PENDING"    // Not yet ready, dependencies not met
	TaskStatusInstanceReady      TaskInstanceStatus = "READY"      // Dependencies met, ready for dispatch
	TaskStatusInstanceDispatched TaskInstanceStatus = "DISPATCHED" // Sent to Execution Coordinator
	TaskStatusInstanceRunning    TaskInstanceStatus = "RUNNING"    // Actively being executed
	TaskStatusInstanceCompleted  TaskInstanceStatus = "COMPLETED"
	TaskStatusInstanceFailed     TaskInstanceStatus = "FAILED"
	TaskStatusInstanceSkipped    TaskInstanceStatus = "SKIPPED" // Future: For conditional logic
)

// WorkflowInstance represents the runtime state of a single workflow execution.
type WorkflowInstance struct {
	InstanceID     string                   `json:"instance_id"`
	WorkflowID     string                   `json:"workflow_id"` // ID of the WorkflowDefinition
	UserID         string                   `json:"user_id,omitempty"`
	Status         WorkflowInstanceStatus   `json:"status"`
	Tasks          map[string]*TaskInstance `json:"tasks"`                     // Map of TaskID (from definition) to its runtime instance
	InitialContext map[string]string        `json:"initial_context,omitempty"` // Initial data provided at trigger time
	DataStore      map[string]interface{}   `json:"-"`                         // In-memory store for task outputs (task_id -> output_data)
	Definition     *Workflow                `json:"-"`                         // Pointer to the original Workflow definition
	CreatedAt      time.Time                `json:"created_at"`
	UpdatedAt      time.Time                `json:"updated_at"`
	CompletedAt    *time.Time               `json:"completed_at,omitempty"`
	ErrorMessage   string                   `json:"error_message,omitempty"`
	EventLog       []string                 `json:"event_log"` // Simple log of major instance events

	Mu sync.RWMutex `json:"-"` // Mutex for concurrent access to this specific instance's state
}

// TaskInstance represents the runtime state of a single task within a workflow instance.
type TaskInstance struct {
	TaskID         string                 `json:"task_id"` // Corresponds to Task.ID in WorkflowDefinition
	InstanceID     string                 `json:"instance_id"`
	Status         TaskInstanceStatus     `json:"status"`
	FunctionName   string                 `json:"function_name"`
	PythonCode     CompressedString       `json:"-"` // For Python tasks, populated at dispatch time
	ResolvedInputs map[string]interface{} `json:"-"` // Inputs resolved just before dispatch
	Output         interface{}            `json:"-"` // Actual output from the task execution
	RetryCount     int                    `json:"retry_count"`
	StartedAt      *time.Time             `json:"started_at,omitempty"`
	CompletedAt    *time.Time             `json:"completed_at,omitempty"`
	ErrorMessage   string                 `json:"error_message,omitempty"`
	ExecutionNode  string                 `json:"execution_node,omitempty"` // ID of the worker/node that executed it (future)
}

// NewWorkflowInstance creates a new WorkflowInstance based on a definition and initial context.
func NewWorkflowInstance(definition *Workflow, instanceID, userID string, initialContext map[string]string) (*WorkflowInstance, error) {
	if definition == nil {
		return nil, errors.New("workflow definition cannot be nil for new instance")
	}

	now := time.Now()
	instance := &WorkflowInstance{
		InstanceID:     instanceID,
		WorkflowID:     definition.ID,
		UserID:         userID,
		Status:         InstanceStatusPending,
		Tasks:          make(map[string]*TaskInstance),
		InitialContext: initialContext,
		DataStore:      make(map[string]interface{}),
		Definition:     definition,
		CreatedAt:      now,
		UpdatedAt:      now,
		EventLog:       []string{fmt.Sprintf("%s: Instance created.", now.Format(time.RFC3339))},
	}

	for taskID, taskDef := range definition.Tasks {
		instance.Tasks[taskID] = &TaskInstance{
			TaskID:       taskID,
			InstanceID:   instanceID,
			Status:       TaskStatusInstancePending,
			FunctionName: taskDef.FunctionName,
			PythonCode:   taskDef.PythonCode,
		}
	}
	return instance, nil
}

// ToAPITaskStatus converts TaskInstance to API's TaskStatus for GetWorkflowStatus response
func (ti *TaskInstance) ToAPITaskStatus() TaskStatus {
	var outputMap map[string]string
	if ti.Output != nil {
		if m, ok := ti.Output.(map[string]interface{}); ok {
			outputMap = make(map[string]string)
			for k, v := range m {
				outputMap[k] = fmt.Sprintf("%v", v)
			}
		} else {
			outputMap = map[string]string{"result": fmt.Sprintf("%v", ti.Output)}
		}
	}

	apiStatus := TaskStatus{
		Status:  string(ti.Status),
		Message: ti.ErrorMessage,
		Outputs: outputMap,
		// RetryCount:   ti.RetryCount, // This field wasn't in API TaskStatus before, add if needed
	}
	if ti.StartedAt != nil {
		apiStatus.StartTimeUnix = ti.StartedAt.Unix()
	}
	if ti.CompletedAt != nil {
		apiStatus.EndTimeUnix = ti.CompletedAt.Unix()
	}
	return apiStatus
}
