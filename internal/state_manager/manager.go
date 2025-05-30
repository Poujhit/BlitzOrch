package state_manager

import (
	"context"
	"fmt"
	"strings"
	"sync"
	"time"

	"BlitzOrch/internal/core/execution_coordinator"
	"BlitzOrch/internal/core/types"
	"BlitzOrch/internal/core/workflow_manager"
	"BlitzOrch/internal/logging"
)

// Manager maintains the in-memory state of all active workflow instances
// and coordinates with the internal scheduler to dispatch tasks.
type Manager struct {
	instances       map[string]*types.WorkflowInstance // InstanceID -> WorkflowInstance
	instancesMu     sync.RWMutex                       // Mutex for the instances map
	workflowMgr     *workflow_manager.Manager          // To fetch definitions and task code
	execCoordinator *execution_coordinator.Manager     // Future: To dispatch tasks
}

// NewManager creates a new State Manager.
func NewManager(wm *workflow_manager.Manager, ec *execution_coordinator.Manager) *Manager {
	return &Manager{
		instances:       make(map[string]*types.WorkflowInstance),
		workflowMgr:     wm,
		execCoordinator: ec, // can be nil initially, set later
	}
}

// SetExecutionCoordinator allows setting the EC after STM initialization to break circular deps.
func (sm *Manager) SetExecutionCoordinator(ec *execution_coordinator.Manager) {
	sm.execCoordinator = ec
	logging.LogInfo("StateManager: ExecutionCoordinator has been set.")
}

// CreateWorkflowInstance initializes a new workflow instance in memory and triggers initial scheduling.
func (sm *Manager) CreateWorkflowInstance(ctx context.Context, workflowID, userID string, initialContext map[string]string) (*types.WorkflowInstance, error) {
	// 1. Get the internal workflow definition with compressed code directly
	internalDef, err := sm.workflowMgr.GetInternalWorkflowWithCompressedCode(ctx, workflowID)
	if err != nil {
		return nil, fmt.Errorf("failed to get internal workflow definition '%s': %w", workflowID, err)
	}

	// 2. Generate a unique instance ID
	instanceID := fmt.Sprintf("%s-%d", workflowID, time.Now().UnixNano())

	// 3. Create the WorkflowInstance
	instance, err := types.NewWorkflowInstance(internalDef, instanceID, userID, initialContext)
	if err != nil {
		return nil, fmt.Errorf("failed to create new workflow instance: %w", err)
	}

	// 4. Store the instance
	sm.instancesMu.Lock()
	sm.instances[instanceID] = instance
	sm.instancesMu.Unlock()

	instance.Mu.Lock()
	instance.Status = types.InstanceStatusQueued
	instance.EventLog = append(instance.EventLog, fmt.Sprintf("%s: Instance queued for execution.", time.Now().Format(time.RFC3339)))
	instance.Mu.Unlock()

	logging.Info(fmt.Sprintf("Workflow instance '%s' (from workflow '%s') created and queued.", instanceID, workflowID))

	// 5. Trigger initial task dispatching via the scheduler logic
	// This method will be defined in scheduler.go
	sm.scheduleAndDispatchTasks(ctx, instanceID)

	return instance, nil
}

// convertApiDefToInternalWorkflow converts the API model of a workflow definition
// to the internal *types.Workflow struct needed for creating an instance.
// This is crucial because the instance needs the full internal task structure.
// NOTE: This function is currently commented out as we now use GetInternalWorkflowWithCompressedCode
// directly from the workflow manager to get workflows with compressed Python code.
/*
func (sm *Manager) convertApiDefToInternalWorkflow(apiDef *types.WorkflowDefinition) (*types.Workflow, error) {
	internalDef := &types.Workflow{
		ID:                apiDef.WorkflowID,
		Name:              apiDef.Name,
		Description:       apiDef.Description,
		UserID:            apiDef.UserID,
		GlobalPipPackages: apiDef.GlobalPipPackages,
		Tasks:             make(map[string]*types.Task),
	}

	for _, taskDef := range apiDef.Tasks {
		var cs types.CompressedString // Default to empty CompressedString
		if taskDef.Type == "python" && taskDef.PythonCode != "" {
			csPtr, csErr := types.NewCompressedString(taskDef.PythonCode)
			if csErr != nil {
				return nil, fmt.Errorf("failed to compress python code for task %s: %w", taskDef.TaskID, csErr)
			}
			cs = *csPtr
		}

		internalDef.Tasks[taskDef.TaskID] = &types.Task{
			ID:               taskDef.TaskID,
			Type:             taskDef.Type,
			FunctionName:     taskDef.FunctionName,
			PythonCode:       cs, // Store the CompressedString
			InitialInputs:    taskDef.InitialInputs,
			DataDependencies: taskDef.DataDependencies,
			NextTasks:        taskDef.NextTasks,
			// PrevTasks will be populated if needed for validation/scheduling logic
		}
	}

	// Populate PrevTasks and StartTasks (important for the scheduler part)
	incomingDeps := make(map[string]int)
	for _, t := range internalDef.Tasks {
		incomingDeps[t.ID] = 0
	}
	for _, t := range internalDef.Tasks {
		for _, nextID := range t.NextTasks {
			if _, exists := internalDef.Tasks[nextID]; !exists {
				return nil, fmt.Errorf("task '%s' defines next_task '%s' which does not exist", t.ID, nextID)
			}
			internalDef.Tasks[nextID].PrevTasks = append(internalDef.Tasks[nextID].PrevTasks, t.ID)
			incomingDeps[nextID]++
		}
	}
	for id, count := range incomingDeps {
		if count == 0 {
			internalDef.StartTasks = append(internalDef.StartTasks, id)
		}
	}
	if len(internalDef.StartTasks) == 0 && len(internalDef.Tasks) > 0 {
		// This might indicate a cycle or misconfiguration where no task can start.
		// ValidateDAG on the internalDef after this conversion is a good idea.
		// For now, just log a warning or return an error.
		return nil, fmt.Errorf("no start tasks identified for workflow '%s' with %d tasks", internalDef.ID, len(internalDef.Tasks))
	}

	return internalDef, nil
}
*/

// GetWorkflowInstanceStatus retrieves the current status of a workflow instance.
func (sm *Manager) GetWorkflowInstanceStatus(ctx context.Context, instanceID string) (*types.GetWorkflowStatusResponse, error) {
	sm.instancesMu.RLock()
	instance, exists := sm.instances[instanceID]
	sm.instancesMu.RUnlock()

	if !exists {
		return nil, fmt.Errorf("workflow instance '%s' not found", instanceID)
	}

	instance.Mu.RLock() // Lock the specific instance for reading its state
	defer instance.Mu.RUnlock()

	apiTaskStatuses := make(map[string]types.TaskStatus)
	for taskID, taskInstance := range instance.Tasks {
		apiTaskStatuses[taskID] = taskInstance.ToAPITaskStatus()
	}

	resp := &types.GetWorkflowStatusResponse{
		InstanceID:    instance.InstanceID,
		WorkflowID:    instance.WorkflowID,
		CurrentStatus: string(instance.Status),
		TaskStatuses:  apiTaskStatuses,
		HistoricalLog: fmt.Sprintf("UserID: %s\nEvents:\n%s", instance.UserID, strings.Join(instance.EventLog, "\n")),
	}
	return resp, nil
}

// WaitForWorkflowCompletion waits for a workflow instance to complete and returns the results
func (sm *Manager) WaitForWorkflowCompletion(ctx context.Context, instanceID string, timeoutSeconds int) (*types.ExecuteWorkflowResponse, error) {
	sm.instancesMu.RLock()
	instance, exists := sm.instances[instanceID]
	sm.instancesMu.RUnlock()

	if !exists {
		return nil, fmt.Errorf("workflow instance '%s' not found", instanceID)
	}

	startTime := time.Now()
	timeout := time.Duration(timeoutSeconds) * time.Second
	ticker := time.NewTicker(10 * time.Millisecond) // Check every 10ms
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			return nil, fmt.Errorf("context cancelled while waiting for workflow completion")
		case <-time.After(timeout):
			return nil, fmt.Errorf("timeout waiting for workflow '%s' to complete after %d seconds", instanceID, timeoutSeconds)
		case <-ticker.C:
			instance.Mu.RLock()
			status := instance.Status
			instance.Mu.RUnlock()

			// Check if workflow is in a terminal state
			if status == types.InstanceStatusCompleted || status == types.InstanceStatusFailed {
				// Workflow completed, collect results
				instance.Mu.RLock()
				defer instance.Mu.RUnlock()

				apiTaskStatuses := make(map[string]types.TaskStatus)
				taskOutputs := make(map[string]interface{})

				for taskID, taskInstance := range instance.Tasks {
					apiTaskStatuses[taskID] = taskInstance.ToAPITaskStatus()
					if taskInstance.Output != nil {
						taskOutputs[taskID] = taskInstance.Output
					}
				}

				executionTime := time.Since(startTime).Seconds()
				success := (status == types.InstanceStatusCompleted)

				resp := &types.ExecuteWorkflowResponse{
					InstanceID:    instance.InstanceID,
					WorkflowID:    instance.WorkflowID,
					Success:       success,
					Status:        string(status),
					TaskOutputs:   taskOutputs,
					TaskStatuses:  apiTaskStatuses,
					ErrorMessage:  instance.ErrorMessage,
					ExecutionTime: int64(executionTime),
					HistoricalLog: fmt.Sprintf("UserID: %s\nEvents:\n%s", instance.UserID, strings.Join(instance.EventLog, "\n")),
				}

				return resp, nil
			}
		}
	}
}

// UpdateTaskStatus is called by the Execution Coordinator
func (sm *Manager) UpdateTaskStatus(ctx context.Context, instanceID, taskID string, newStatus types.TaskInstanceStatus, message string, output interface{}) error {
	sm.instancesMu.RLock()
	instance, exists := sm.instances[instanceID]
	sm.instancesMu.RUnlock()

	if !exists {
		return fmt.Errorf("instance '%s' not found for task update", instanceID)
	}

	instance.Mu.Lock() // Lock instance for modifications

	taskInstance, taskExists := instance.Tasks[taskID]
	if !taskExists {
		instance.Mu.Unlock()
		return fmt.Errorf("task '%s' not found in instance '%s'", taskID, instanceID)
	}

	oldStatus := taskInstance.Status
	taskInstance.Status = newStatus
	// taskInstance.UpdatedAt should be part of types.TaskInstance if needed and updated here
	taskInstance.ErrorMessage = ""

	event := fmt.Sprintf("%s: Task '%s' status changed from %s to %s.", time.Now().Format(time.RFC3339), taskID, oldStatus, newStatus)
	if message != "" {
		event += " Message: " + message
		if newStatus == types.TaskStatusInstanceFailed {
			taskInstance.ErrorMessage = message
		}
	}
	instance.EventLog = append(instance.EventLog, event)
	logging.Info(fmt.Sprintf("Instance '%s': %s", instanceID, event))

	if newStatus == types.TaskStatusInstanceRunning {
		now := time.Now()
		taskInstance.StartedAt = &now
	}

	if newStatus == types.TaskStatusInstanceCompleted {
		now := time.Now()
		taskInstance.CompletedAt = &now
		taskInstance.Output = output
		instance.DataStore[taskID] = output // Store output for data dependencies
		instance.EventLog = append(instance.EventLog, fmt.Sprintf("%s: Task '%s' output stored.", time.Now().Format(time.RFC3339), taskID))
	}

	if newStatus == types.TaskStatusInstanceFailed {
		now := time.Now()
		taskInstance.CompletedAt = &now              // Mark as completed (even if failed)
		instance.Status = types.InstanceStatusFailed // Mark the whole workflow as failed
		instance.ErrorMessage = fmt.Sprintf("Task '%s' failed: %s", taskID, message)
		instance.CompletedAt = &now
		instance.EventLog = append(instance.EventLog, fmt.Sprintf("%s: Instance failed due to task '%s'.", time.Now().Format(time.RFC3339), taskID))
		instance.Mu.Unlock() // Unlock before returning
		return nil           // Stop further processing for this instance on failure
	}

	// Check workflow completion BEFORE unlocking the instance,
	// so that scheduleAndDispatchTasks sees the consistent state.
	sm.checkWorkflowCompletionLocked(instance) // Use a locked version

	shouldSchedule := (newStatus == types.TaskStatusInstanceCompleted)
	instance.Mu.Unlock() // Unlock before scheduling

	if shouldSchedule && instance.Status != types.InstanceStatusCompleted && instance.Status != types.InstanceStatusFailed {
		if sm.execCoordinator == nil {
			logging.LogError(fmt.Sprintf("Instance '%s', task '%s' completed, but ExecutionCoordinator is not set. Cannot schedule next tasks.", instanceID, taskID))
		} else {
			sm.scheduleAndDispatchTasks(ctx, instanceID)
		}
	}
	return nil
}
