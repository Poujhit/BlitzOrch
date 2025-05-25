package state_manager

import (
	"context"
	"fmt"
	"time"

	"BlitzOrch/internal/core/types"
	"BlitzOrch/internal/logging"
)

// scheduleAndDispatchTasks is the core scheduling logic.
// It's called when an instance is created or a task completes.
// It iterates through tasks, checks dependencies, and dispatches ready ones.
func (sm *Manager) scheduleAndDispatchTasks(ctx context.Context, instanceID string) {
	sm.instancesMu.RLock()
	instance, exists := sm.instances[instanceID]
	sm.instancesMu.RUnlock()

	if !exists {
		logging.LogError(fmt.Sprintf("Scheduler: Instance '%s' not found for scheduling.", instanceID))
		return
	}

	instance.Mu.Lock() // Lock the specific instance for the duration of scheduling
	defer instance.Mu.Unlock()

	if instance.Status == types.InstanceStatusCompleted || instance.Status == types.InstanceStatusFailed {
		logging.Info(fmt.Sprintf("Scheduler: Instance '%s' is already in a terminal state (%s). No new tasks will be scheduled.", instanceID, instance.Status))
		return
	}

	if instance.Definition == nil {
		logging.Info(fmt.Sprintf("Scheduler: Instance '%s' has no definition loaded, cannot schedule tasks.", instanceID))
		return
	}

	madeProgress := false // To track if any task was dispatched in this cycle

	for taskID, taskInstance := range instance.Tasks {
		if taskInstance.Status == types.TaskStatusInstancePending {
			taskDef := instance.Definition.Tasks[taskID]
			if taskDef == nil {
				logging.LogError(fmt.Sprintf("Scheduler: Task definition for '%s' not found in instance '%s'. Skipping.", taskID, instanceID))
				// Potentially fail the instance here if a task def is missing from a loaded instance
				continue
			}

			// Check if all direct predecessors (PrevTasks from definition) are COMPLETED
			readyToRun := true
			if len(taskDef.PrevTasks) == 0 { // This is a start task (or has no explicit predecessors in DAG)
				if instance.Status == types.InstanceStatusQueued || instance.Status == types.InstanceStatusRunning {
					readyToRun = true
				} else {
					readyToRun = false // Not ready if instance isn't active
				}
			} else { // Has predecessors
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
				logging.LogError(fmt.Sprintf("Scheduler: Instance '%s', Task '%s' is READY.", instanceID, taskID))

				// Resolve inputs for the task
				resolvedInputs, err := sm.resolveTaskInputsLocked(instance, taskDef)
				if err != nil {
					errMsg := fmt.Sprintf("Input resolution failed for task '%s': %v", taskID, err)
					logging.LogError(fmt.Sprintf("Scheduler: Instance '%s': %s", instanceID, errMsg))
					// Update status to FAILED directly using the main UpdateTaskStatus method
					// to ensure consistent event logging and state transitions.
					// This requires temporarily unlocking, which is tricky.
					// For now, we'll log and the task won't be dispatched. It will be re-evaluated.
					// A better approach might be to set a "FAILED_PRECONDITION" status.
					taskInstance.Status = types.TaskStatusInstanceFailed // Mark as failed to prevent re-dispatch attempts
					taskInstance.ErrorMessage = errMsg
					now := time.Now()
					taskInstance.CompletedAt = &now
					instance.EventLog = append(instance.EventLog, fmt.Sprintf("%s: Task '%s' FAILED PRECONDITION: %s", now.Format(time.RFC3339), taskID, errMsg))
					sm.checkWorkflowCompletionLocked(instance) // Check if this failure makes the workflow terminal
					continue                                   // Move to next task
				}
				taskInstance.ResolvedInputs = resolvedInputs

				// Python code is already stored as CompressedString in taskInstance.PythonCode
				// from NewWorkflowInstance. No need to decompress here - decompression will
				// happen during actual execution in the execution coordinator.

				// MOCK DISPATCH to Execution Coordinator
				codePreview := "N/A"
				if taskDef.Type == "python" && !taskInstance.PythonCode.IsEmpty() {
					codePreview = "[compressed python code]"
				}
				logging.Info(fmt.Sprintf("MOCK DISPATCH: Instance '%s', Task '%s', Function: '%s'. Inputs: %+v. Code: %s",
					instanceID, taskID, taskInstance.FunctionName, taskInstance.ResolvedInputs, codePreview))
				// In future: err := sm.execCoordinator.ExecuteTask(ctx, instance, taskInstance)
				// if err != nil { handle dispatch error, maybe retry or fail task }

				taskInstance.Status = types.TaskStatusInstanceDispatched
				instance.EventLog = append(instance.EventLog, fmt.Sprintf("%s: Task '%s' DISPATCHED for execution.", time.Now().Format(time.RFC3339), taskID))
				logging.Info(fmt.Sprintf("Scheduler: Instance '%s', Task '%s' DISPATCHED.", instanceID, taskID))

				// Simulate EC updating status to RUNNING almost immediately
				// This is a hack for this phase without a real EC.
				// Must be done carefully to avoid deadlocks if UpdateTaskStatus re-acquires instance.Mu
				// Solution: UpdateTaskStatus should handle this without re-acquiring if called from scheduler.
				// Or, use a separate goroutine with a slight delay, but ensure instance is unlocked first.
				// For now, direct update while lock is held for simplicity of this phase.
				// This will be properly handled when EC is built.
				now := time.Now()
				taskInstance.Status = types.TaskStatusInstanceRunning
				taskInstance.StartedAt = &now
				instance.EventLog = append(instance.EventLog, fmt.Sprintf("%s: Task '%s' status set to RUNNING (simulated EC).", now.Format(time.RFC3339), taskID))

				if instance.Status == types.InstanceStatusQueued {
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

// resolveTaskInputsLocked gathers data for a task based on its definition.
// Assumes instance.Mu is already locked.
func (sm *Manager) resolveTaskInputsLocked(instance *types.WorkflowInstance, taskDef *types.Task) (map[string]interface{}, error) {
	resolved := make(map[string]interface{})

	// 1. Add InitialInputs from the task definition (these are static strings)
	if taskDef.InitialInputs != nil {
		for k, v := range taskDef.InitialInputs {
			resolved[k] = v
		}
	}

	// 2. Add data from InitialContext provided at workflow trigger time
	// This could overwrite task-level InitialInputs if keys collide.
	if instance.InitialContext != nil {
		for k, v := range instance.InitialContext {
			resolved[k] = v // InitialContext values are also strings
		}
	}

	// 3. Resolve DataDependencies (outputs from other tasks)
	if taskDef.DataDependencies != nil {
		for paramName, sourceTaskID := range taskDef.DataDependencies {
			output, dataExists := instance.DataStore[sourceTaskID]
			if !dataExists {
				// Check if the source task even exists in this instance
				if _, taskKnown := instance.Tasks[sourceTaskID]; !taskKnown {
					return nil, fmt.Errorf("data dependency source task '%s' not defined in workflow instance for parameter '%s'", sourceTaskID, paramName)
				}
				// Check if the source task has completed yet
				sourceTaskInstance := instance.Tasks[sourceTaskID]
				if sourceTaskInstance.Status != types.TaskStatusInstanceCompleted {
					return nil, fmt.Errorf("data dependency source task '%s' has not completed (status: %s) for parameter '%s'", sourceTaskID, sourceTaskInstance.Status, paramName)
				}
				// If it completed but no output was stored, it's an issue.
				return nil, fmt.Errorf("output from source task '%s' not found in DataStore for parameter '%s' (task completed but no output recorded)", sourceTaskID, paramName)

			}
			resolved[paramName] = output
		}
	}

	return resolved, nil
}

// checkWorkflowCompletionLocked checks if all tasks in an instance are completed or failed.
// Assumes instance.Mu is already locked.
func (sm *Manager) checkWorkflowCompletionLocked(instance *types.WorkflowInstance) {
	if instance.Status == types.InstanceStatusCompleted || instance.Status == types.InstanceStatusFailed {
		return // Already terminal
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
