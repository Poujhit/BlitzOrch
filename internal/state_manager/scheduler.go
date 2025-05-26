package state_manager

import (
	"context"
	"fmt"
	"time"

	"BlitzOrch/internal/core/types"
	"BlitzOrch/internal/logging"
)

// scheduleAndDispatchTasks is the core scheduling logic.
func (sm *Manager) scheduleAndDispatchTasks(ctx context.Context, instanceID string) {
	sm.instancesMu.RLock()
	instance, exists := sm.instances[instanceID]
	sm.instancesMu.RUnlock()

	if !exists {
		logging.LogError(fmt.Sprintf("Scheduler: Instance '%s' not found for scheduling.", instanceID))
		return
	}

	instance.Mu.Lock()
	defer instance.Mu.Unlock()

	if instance.Status == types.InstanceStatusCompleted || instance.Status == types.InstanceStatusFailed {
		logging.Info(fmt.Sprintf("Scheduler: Instance '%s' is already in a terminal state (%s). No new tasks will be scheduled.", instanceID, instance.Status))
		return
	}
	if instance.Definition == nil { // Should not happen if instance created correctly
		logging.LogError(fmt.Sprintf("Scheduler: Instance '%s' has no definition loaded, cannot schedule tasks.", instanceID))
		return
	}

	madeProgress := false
	for taskID, taskInstance := range instance.Tasks {
		if taskInstance.Status == types.TaskStatusInstancePending {
			taskDef := instance.Definition.Tasks[taskID]
			if taskDef == nil {
				logging.LogError(fmt.Sprintf("Scheduler: Task definition for '%s' not found in instance '%s'. Skipping.", taskID, instanceID))
				continue
			}

			readyToRun := true
			if len(taskDef.PrevTasks) == 0 {
				if !(instance.Status == types.InstanceStatusQueued || instance.Status == types.InstanceStatusRunning) {
					readyToRun = false
				}
			} else {
				for _, prevTaskID := range taskDef.PrevTasks {
					prevTaskInstance, ok := instance.Tasks[prevTaskID]
					if !ok || prevTaskInstance.Status != types.TaskStatusInstanceCompleted {
						readyToRun = false
						break
					}
				}
			}

			if readyToRun {
				taskInstance.Status = types.TaskStatusInstanceReady
				instance.EventLog = append(instance.EventLog, fmt.Sprintf("%s: Task '%s' is READY.", time.Now().Format(time.RFC3339), taskID))
				logging.Info(fmt.Sprintf("Scheduler: Instance '%s', Task '%s' is READY.", instanceID, taskID))

				resolvedInputs, err := sm.resolveTaskInputsLocked(instance, taskDef)
				if err != nil {
					errMsg := fmt.Sprintf("Input resolution failed for task '%s': %v", taskID, err)
					logging.LogError(fmt.Sprintf("Scheduler: Instance '%s': %s", instanceID, errMsg))
					taskInstance.Status = types.TaskStatusInstanceFailed
					taskInstance.ErrorMessage = errMsg
					now := time.Now()
					taskInstance.CompletedAt = &now
					instance.EventLog = append(instance.EventLog, fmt.Sprintf("%s: Task '%s' FAILED PRECONDITION: %s", now.Format(time.RFC3339), taskID, errMsg))
					sm.checkWorkflowCompletionLocked(instance)
					continue
				}
				taskInstance.ResolvedInputs = resolvedInputs

				var pythonCodeForTask string
				if taskDef.Type == "python" {
					pyCode, codeErr := taskDef.PythonCode.String() // Decompress from types.Task
					if codeErr != nil {
						errMsg := fmt.Sprintf("Failed to decompress code for task '%s': %v", taskID, codeErr)
						logging.LogError(fmt.Sprintf("Scheduler: Instance '%s': %s", instanceID, errMsg))
						taskInstance.Status = types.TaskStatusInstanceFailed
						taskInstance.ErrorMessage = errMsg
						now := time.Now()
						taskInstance.CompletedAt = &now
						instance.EventLog = append(instance.EventLog, fmt.Sprintf("%s: Task '%s' FAILED PRECONDITION: %s", now.Format(time.RFC3339), taskID, errMsg))
						sm.checkWorkflowCompletionLocked(instance)
						continue
					}
					pythonCodeForTask = pyCode
				}

				execRequest := types.TaskExecutionRequest{
					InstanceID:        instanceID,
					WorkflowID:        instance.WorkflowID,
					TaskID:            taskID,
					TaskType:          taskDef.Type,
					FunctionName:      taskDef.FunctionName,
					PythonCode:        pythonCodeForTask,
					ResolvedInputs:    resolvedInputs,
					GlobalPipPackages: instance.Definition.GlobalPipPackages,
					UserID:            instance.UserID,
				}

				taskInstance.Status = types.TaskStatusInstanceDispatched
				instance.EventLog = append(instance.EventLog, fmt.Sprintf("%s: Task '%s' marked DISPATCHED.", time.Now().Format(time.RFC3339), taskID))
				logging.Info(fmt.Sprintf("Scheduler: Instance '%s', Task '%s' marked DISPATCHED. Preparing to send to EC.", instanceID, taskID))

				// Release instance.Mu before calling EC to prevent deadlocks if EC calls back into STM quickly.
				// This is a critical section. The task is marked DISPATCHED. If EC call fails,
				// the task will remain DISPATCHED until a timeout or manual intervention.
				// More robust error handling for EC dispatch is needed for production.
				instance.Mu.Unlock()

				err = sm.execCoordinator.ExecuteTask(ctx, execRequest)

				instance.Mu.Lock() // Re-acquire lock to update instance state or log

				if err != nil {
					errMsg := fmt.Sprintf("Failed to dispatch task '%s' to Execution Coordinator: %v", taskID, err)
					logging.LogError(fmt.Sprintf("Scheduler: Instance '%s': %s", instanceID, errMsg))
					taskInstance.Status = types.TaskStatusInstancePending // Revert to pending for re-evaluation
					taskInstance.ErrorMessage = "Dispatch to EC failed"
					instance.EventLog = append(instance.EventLog, fmt.Sprintf("%s: Task '%s' DISPATCH FAILED to EC, reverted to PENDING.", time.Now().Format(time.RFC3339), taskID))
				} else {
					logging.Info(fmt.Sprintf("Scheduler: Task '%s' (Instance: %s) successfully sent to EC.", taskID, instanceID))
					// EC will update status to RUNNING, etc.
				}

				if instance.Status == types.InstanceStatusQueued && taskInstance.Status != types.TaskStatusInstancePending { // If first task was successfully dispatched
					instance.Status = types.InstanceStatusRunning
					instance.EventLog = append(instance.EventLog, fmt.Sprintf("%s: Instance status changed to RUNNING.", time.Now().Format(time.RFC3339)))
				}
				madeProgress = true
			}
		}
	}

	if madeProgress {
		sm.checkWorkflowCompletionLocked(instance)
	}
}

func (sm *Manager) resolveTaskInputsLocked(instance *types.WorkflowInstance, taskDef *types.Task) (map[string]interface{}, error) {
	resolved := make(map[string]interface{})
	if taskDef.InitialInputs != nil {
		for k, v := range taskDef.InitialInputs {
			resolved[k] = v
		}
	}
	if instance.InitialContext != nil {
		for k, v := range instance.InitialContext {
			resolved[k] = v
		}
	}
	if taskDef.DataDependencies != nil {
		for paramName, sourceTaskID := range taskDef.DataDependencies {
			output, dataExists := instance.DataStore[sourceTaskID]
			if !dataExists {
				if _, taskKnown := instance.Tasks[sourceTaskID]; !taskKnown {
					return nil, fmt.Errorf("data dependency source task '%s' not defined in workflow instance for parameter '%s'", sourceTaskID, paramName)
				}
				sourceTaskInstance := instance.Tasks[sourceTaskID]
				if sourceTaskInstance.Status != types.TaskStatusInstanceCompleted {
					return nil, fmt.Errorf("data dependency source task '%s' has not completed (status: %s) for parameter '%s'", sourceTaskID, sourceTaskInstance.Status, paramName)
				}
				return nil, fmt.Errorf("output from source task '%s' not found in DataStore for parameter '%s' (task completed but no output recorded)", sourceTaskID, paramName)
			}
			resolved[paramName] = output
		}
	}
	return resolved, nil
}

func (sm *Manager) checkWorkflowCompletionLocked(instance *types.WorkflowInstance) {
	if instance.Status == types.InstanceStatusCompleted || instance.Status == types.InstanceStatusFailed {
		return
	}
	allDone := true
	hasFailures := false
	for _, taskInstance := range instance.Tasks {
		if taskInstance.Status != types.TaskStatusInstanceCompleted && taskInstance.Status != types.TaskStatusInstanceFailed {
			allDone = false
			break
		}
		if taskInstance.Status == types.TaskStatusInstanceFailed {
			hasFailures = true
		}
	}
	if allDone {
		now := time.Now()
		instance.UpdatedAt = now
		instance.CompletedAt = &now
		if hasFailures {
			instance.Status = types.InstanceStatusFailed
			if instance.ErrorMessage == "" { // If not already set by a specific task failure
				instance.ErrorMessage = "One or more tasks failed during execution."
			}
			instance.EventLog = append(instance.EventLog, fmt.Sprintf("%s: Instance FAILED.", now.Format(time.RFC3339)))
			logging.LogError(fmt.Sprintf("Scheduler: Workflow instance '%s' FAILED.", instance.InstanceID))
		} else {
			instance.Status = types.InstanceStatusCompleted
			instance.EventLog = append(instance.EventLog, fmt.Sprintf("%s: Instance COMPLETED successfully.", now.Format(time.RFC3339)))
			logging.Info(fmt.Sprintf("Scheduler: Workflow instance '%s' COMPLETED successfully.", instance.InstanceID))
		}
	}
}
