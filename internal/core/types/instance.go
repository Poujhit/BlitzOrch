package types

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

// TaskInstanceStatus represents the possible statuses of a task instance.
type TaskInstanceStatus string

const (
	TaskStatusInstancePending    TaskInstanceStatus = "PENDING"
	TaskStatusInstanceReady      TaskInstanceStatus = "READY"
	TaskStatusInstanceDispatched TaskInstanceStatus = "DISPATCHED"
	TaskStatusInstanceRunning    TaskInstanceStatus = "RUNNING"
	TaskStatusInstanceCompleted  TaskInstanceStatus = "COMPLETED"
	TaskStatusInstanceFailed     TaskInstanceStatus = "FAILED"
	TaskStatusInstanceSkipped    TaskInstanceStatus = "SKIPPED"
	TaskStatusInstanceTIMEOUT    TaskInstanceStatus = "TIMEOUT"
)

// WorkflowInstance represents the runtime state of a single workflow execution.
type WorkflowInstance struct {
	InstanceID     string                   `json:"instance_id"`
	WorkflowID     string                   `json:"workflow_id"`
	UserID         string                   `json:"user_id,omitempty"`
	Status         WorkflowInstanceStatus   `json:"status"`
	Tasks          map[string]*TaskInstance `json:"tasks"`
	InitialContext map[string]string        `json:"initial_context,omitempty"`
	DataStore      map[string]interface{}   `json:"-"`
	Definition     *Workflow                `json:"-"`
	CreatedAt      time.Time                `json:"created_at"`
	UpdatedAt      time.Time                `json:"updated_at"`
	CompletedAt    *time.Time               `json:"completed_at,omitempty"`
	ErrorMessage   string                   `json:"error_message,omitempty"`
	EventLog       []string                 `json:"event_log"`

	Mu sync.RWMutex `json:"-"`
}

// TaskInstance represents the runtime state of a single task within a workflow instance.
type TaskInstance struct {
	TaskID         string                 `json:"task_id"`
	InstanceID     string                 `json:"instance_id"`
	Status         TaskInstanceStatus     `json:"status"`
	FunctionName   string                 `json:"function_name"`
	PythonCode     CompressedString       `json:"-"` // Holds the compressed code from definition
	ResolvedInputs map[string]interface{} `json:"-"`
	Output         interface{}            `json:"-"`
	RetryCount     int                    `json:"retry_count"`
	StartedAt      *time.Time             `json:"started_at,omitempty"`
	CompletedAt    *time.Time             `json:"completed_at,omitempty"`
	ErrorMessage   string                 `json:"error_message,omitempty"`
	ExecutionNode  string                 `json:"execution_node,omitempty"`
}

// NewWorkflowInstance creates a new WorkflowInstance.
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
			PythonCode:   taskDef.PythonCode, // Copy compressed code from definition's task
		}
	}
	return instance, nil
}

// ToAPITaskStatus converts TaskInstance to API's TaskStatus.
func (ti *TaskInstance) ToAPITaskStatus() TaskStatus {
	var outputMap map[string]string
	if ti.Output != nil {
		if m, ok := ti.Output.(map[string]interface{}); ok {
			outputMap = make(map[string]string)
			for k, v := range m {
				outputMap[k] = fmt.Sprintf("%v", v)
			}
		} else if m, ok := ti.Output.(map[string]string); ok {
			outputMap = m // If it's already map[string]string
		} else {
			outputMap = map[string]string{"result": fmt.Sprintf("%v", ti.Output)}
		}
	}
	apiStatus := TaskStatus{
		Status:  string(ti.Status),
		Message: ti.ErrorMessage,
		Outputs: outputMap,
	}
	if ti.StartedAt != nil {
		apiStatus.StartTimeUnix = ti.StartedAt.Unix()
	}
	if ti.CompletedAt != nil {
		apiStatus.EndTimeUnix = ti.CompletedAt.Unix()
	}
	return apiStatus
}
