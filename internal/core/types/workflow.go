package types

import (
	"fmt"
	"time"
	// "encoding/json" // No longer needed here if all JSON is in api_models or handled by CompressedString
)

// --- In-Memory Business Logic Structs --- //

// Workflow represents an internally managed workflow definition (in-memory).
// This struct is assembled from WorkflowMetadataDB and its related TaskDB records.
type Workflow struct {
	ID                string           `json:"id"`
	Name              string           `json:"name"`
	Description       string           `json:"description"`
	UserID            string           `json:"user_id,omitempty"`
	GlobalPipPackages []PipPackage     `json:"global_pip_packages,omitempty"` // Kept in-memory with Workflow
	Tasks             map[string]*Task `json:"tasks"`
	StartTasks        []string         `json:"start_tasks"`
}

// Task represents an internally managed task within a workflow (in-memory).
// This struct is assembled from TaskDB records.
type Task struct {
	ID               string            `json:"id"` // This is the TaskID within the workflow context
	Type             string            `json:"type"`
	FunctionName     string            `json:"function_name"`
	PythonCode       CompressedString  `json:"python_code"` // CompressedString handles its own DB & JSON
	InitialInputs    map[string]string `json:"initial_inputs,omitempty"`
	DataDependencies map[string]string `json:"data_dependencies,omitempty"`
	NextTasks        []string          `json:"next_tasks,omitempty"`
	PrevTasks        []string          `json:"prev_tasks"`
}

// --- GORM Database Models --- //

// WorkflowMetadataDB is the GORM model for storing workflow-level metadata.
// The actual tasks are stored in the TaskDB table.
type WorkflowMetadataDB struct {
	ID                         string    `gorm:"primaryKey" json:"id"`
	Name                       string    `json:"name"`
	Description                string    `json:"description"`
	UserID                     string    `json:"user_id,omitempty"`
	GlobalPipPackagesByteArray []byte    `gorm:"type:blob" json:"-"` // Store as JSON blob
	CreatedAt                  time.Time `gorm:"autoCreateTime" json:"created_at"`
	UpdatedAt                  time.Time `gorm:"autoUpdateTime" json:"updated_at"`

	Tasks []TaskDB `gorm:"foreignKey:WorkflowID;constraint:OnUpdate:CASCADE,OnDelete:CASCADE;" json:"-"` // Has many relationship
}

func (w *WorkflowMetadataDB) TableName() string {
	return "workflow_metadata"
}

// TaskDB is the GORM model for storing individual task details.
type TaskDB struct {
	DBID             uint             `gorm:"primaryKey;autoIncrement" json:"-"` // Auto-incrementing primary key for the task record itself
	TaskID           string           `gorm:"index;not null" json:"task_id"`     // The user-defined TaskID, unique within a workflow
	WorkflowID       string           `gorm:"index;not null" json:"workflow_id"` // Foreign Key to WorkflowMetadataDB.ID
	Type             string           `json:"type"`
	FunctionName     string           `json:"function_name"`
	PythonCode       CompressedString `gorm:"type:blob" json:"python_code"`
	InitialInputs    []byte           `gorm:"type:blob" json:"-"` // Store as JSON blob
	DataDependencies []byte           `gorm:"type:blob" json:"-"` // Store as JSON blob
	NextTasks        []byte           `gorm:"type:blob" json:"-"` // Store as JSON blob
	CreatedAt        time.Time        `gorm:"autoCreateTime" json:"created_at"`
	UpdatedAt        time.Time        `gorm:"autoUpdateTime" json:"updated_at"`
}

func (t *TaskDB) TableName() string {
	return "tasks"
}

// ValidateDAG performs DAG validation including data dependencies and code references.
// This operates on the in-memory Workflow struct.
func (w *Workflow) ValidateDAG() error {
	visited := make(map[string]bool)
	recursionStack := make(map[string]bool)

	if len(w.Tasks) == 0 && len(w.StartTasks) > 0 {
		return fmt.Errorf("workflow '%s' has start_tasks defined but no tasks exist", w.ID)
	}
	if len(w.Tasks) > 0 && len(w.StartTasks) == 0 {
		hasTasks := false
		for range w.Tasks {
			hasTasks = true
			break
		}
		if hasTasks {
			return fmt.Errorf("workflow '%s' has tasks but no start_tasks defined (potential cycle or misconfiguration)", w.ID)
		}
	}

	for _, startTaskID := range w.StartTasks {
		if _, exists := w.Tasks[startTaskID]; !exists {
			return fmt.Errorf("start task '%s' for workflow '%s' does not exist in workflow tasks map", startTaskID, w.ID)
		}
	}

	for _, startTaskID := range w.StartTasks {
		if err := w.dfsDetectCycle(startTaskID, visited, recursionStack); err != nil {
			return err
		}
	}

	for taskID, task := range w.Tasks {
		if task.ID != taskID {
			return fmt.Errorf("task map key '%s' does not match task.ID '%s' in workflow '%s'", taskID, task.ID, w.ID)
		}
		for _, nextTaskID := range task.NextTasks {
			if _, exists := w.Tasks[nextTaskID]; !exists {
				return fmt.Errorf("task '%s' in workflow '%s' declares non-existent next_task '%s'", task.ID, w.ID, nextTaskID)
			}
		}
	}

	// Validate Task-specific fields and Data Dependencies
	for _, task := range w.Tasks {
		if task.FunctionName == "" {
			return fmt.Errorf("task '%s' in workflow '%s' is missing a 'function_name'", task.ID, w.ID)
		}
		if task.Type == "python" && task.PythonCode.IsEmpty() {
			return fmt.Errorf("task '%s' of type 'python' in workflow '%s' is missing 'python_code'", task.ID, w.ID)
		}

		for paramName, sourceTaskID := range task.DataDependencies {
			if _, exists := w.Tasks[sourceTaskID]; !exists {
				return fmt.Errorf("task '%s' in workflow '%s' has a data_dependency on non-existent source task '%s' for parameter '%s'", task.ID, w.ID, sourceTaskID, paramName)
			}

			if sourceTaskID == task.ID {
				return fmt.Errorf("task '%s' in workflow '%s' cannot have a data_dependency on itself (parameter '%s')", task.ID, w.ID, paramName)
			}

			// If task B (current task) has a DataDependency on task A (sourceTaskID),
			// then A must be an ancestor of B in the DAG.
			if !isAncestor(w, sourceTaskID, task.ID) {
				return fmt.Errorf("task '%s' in workflow '%s' has a data_dependency on task '%s' which is not its predecessor (parameter '%s')", task.ID, w.ID, sourceTaskID, paramName)
			}
		}
	}

	if len(w.Tasks) > 0 && len(w.Tasks) != len(visited) {
		unreachable := []string{}
		for taskID := range w.Tasks {
			if !visited[taskID] {
				unreachable = append(unreachable, taskID)
			}
		}
		return fmt.Errorf("workflow '%s' contains unreachable tasks: %v (disconnected graph)", w.ID, unreachable)
	}

	return nil
}

// isAncestor checks if potentialAncestorID is an ancestor of taskID in the workflow w.
func isAncestor(w *Workflow, potentialAncestorID string, taskID string) bool {
	if potentialAncestorID == taskID { // A task cannot be its own ancestor for data dependencies
		return false
	}
	queue := []string{potentialAncestorID}
	visited := make(map[string]bool)
	visited[potentialAncestorID] = true
	head := 0
	for head < len(queue) {
		current := queue[head]
		head++
		taskNode, exists := w.Tasks[current]
		if !exists {
			continue
		} // Should not happen if graph is consistent

		for _, nextTaskID := range taskNode.NextTasks {
			if nextTaskID == taskID {
				return true
			}
			if !visited[nextTaskID] {
				visited[nextTaskID] = true
				queue = append(queue, nextTaskID)
			}
		}
	}
	return false
}

// Helper function to check direct predecessor (optional, more robust check is isAncestor)
// This function is not strictly needed if isAncestor is correctly used for data dependency validation.
// func isDirectPredecessor(w *Workflow, sourceTaskID string, currentTaskID string) bool { ... }

// dfsDetectCycle (no change from previous version, ensures tasks exist)
func (w *Workflow) dfsDetectCycle(taskID string, visited, recursionStack map[string]bool) error {
	visited[taskID] = true
	recursionStack[taskID] = true

	task, exists := w.Tasks[taskID]
	if !exists {
		return fmt.Errorf("task '%s' for workflow '%s' involved in DFS does not exist in workflow tasks map", taskID, w.ID)
	}

	for _, nextTaskID := range task.NextTasks {
		if recursionStack[nextTaskID] {
			return fmt.Errorf("cycle detected in workflow '%s' involving task '%s'", w.ID, nextTaskID)
		}
		if !visited[nextTaskID] {
			if err := w.dfsDetectCycle(nextTaskID, visited, recursionStack); err != nil {
				return err
			}
		}
	}
	recursionStack[taskID] = false
	return nil
}
