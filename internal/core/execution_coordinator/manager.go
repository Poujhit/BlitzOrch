package execution_coordinator

import (
	"context"
	"fmt"
	"sync"
	"time"

	"BlitzOrch/internal/core/agent_hook"
	"BlitzOrch/internal/core/types"
	"BlitzOrch/internal/logging"
)

// Manager orchestrates task execution by distributing work to a pool of workers.
type Manager struct {
	taskQueue      chan types.TaskExecutionRequest
	workerPoolSize int
	stateManager   StateUpdater // Use the interface
	agentHook      agent_hook.AgentActuator

	wg   sync.WaitGroup
	quit chan struct{}
}

// NewManager creates a new ExecutionCoordinator Manager.
func NewManager(
	poolSize int,
	stm StateUpdater, // Accept the interface
	ah agent_hook.AgentActuator,
) (*Manager, error) {

	if poolSize <= 0 {
		logging.LogError(fmt.Sprintf("Worker pool size configured to %d, defaulting to 4.", poolSize))
		poolSize = 4
	}
	if stm == nil {
		return nil, fmt.Errorf("stateManager (StateUpdater) cannot be nil for ExecutionCoordinator")
	}
	if ah == nil {
		return nil, fmt.Errorf("agentHook cannot be nil for ExecutionCoordinator")
	}

	ec := &Manager{
		taskQueue:      make(chan types.TaskExecutionRequest, poolSize*2),
		workerPoolSize: poolSize,
		stateManager:   stm,
		agentHook:      ah,
		quit:           make(chan struct{}),
	}

	ec.wg.Add(poolSize)
	for i := range poolSize {
		go ec.worker(i)
	}
	logging.Info(fmt.Sprintf("Execution Coordinator initialized with %d workers.", poolSize))
	return ec, nil
}

// ExecuteTask is called by the StateManager to submit a task for execution.
func (ec *Manager) ExecuteTask(ctx context.Context, request types.TaskExecutionRequest) error {
	// Non-blocking send to taskQueue, with timeout/cancellation check
	select {
	case ec.taskQueue <- request:
		logging.Info(fmt.Sprintf("EC: Task '%s' (Instance: %s) enqueued for execution.", request.TaskID, request.InstanceID))
		return nil
	case <-ctx.Done(): // If the calling context is cancelled
		logging.LogError(fmt.Sprintf("EC: Context cancelled before enqueuing task '%s' (Instance: %s): %v", request.TaskID, request.InstanceID, ctx.Err()))
		return ctx.Err()
	case <-ec.quit: // If the EC itself is shutting down
		logging.LogError(fmt.Sprintf("EC: Shutting down, cannot enqueue task '%s' (Instance: %s)", request.TaskID, request.InstanceID))
		return fmt.Errorf("execution coordinator is shutting down")
	case <-time.After(5 * time.Second): // Timeout for enqueuing
		logging.LogError(fmt.Sprintf("EC: Timeout enqueuing task '%s' (Instance: %s). Task queue might be full or workers busy.", request.TaskID, request.InstanceID))
		return fmt.Errorf("timeout enqueuing task %s", request.TaskID)
	}
}

// worker is the main loop for a worker goroutine.
func (ec *Manager) worker(id int) {
	defer ec.wg.Done()
	logging.Info(fmt.Sprintf("EC Worker %d: Started.", id))

	for {
		select {
		case taskReq, ok := <-ec.taskQueue:
			if !ok {
				logging.Info(fmt.Sprintf("EC Worker %d: Task queue closed unexpectedly. Exiting.", id))
				return
			}
			logging.Info(fmt.Sprintf("EC Worker %d: Processing task '%s' (Instance: %s, Type: %s)", id, taskReq.TaskID, taskReq.InstanceID, taskReq.TaskType))

			// Inform STM that task is now RUNNING (important for visibility)
			// This should happen before long-running task execution.
			ec.stateManager.UpdateTaskStatus(context.Background(), taskReq.InstanceID, taskReq.TaskID, types.TaskStatusInstanceRunning, "Execution started by worker", nil)

			var output interface{}
			var err error
			var finalStatus types.TaskInstanceStatus
			var errMsg string

			// Simulate base processing time, then specific task type handling
			time.Sleep(100 * time.Millisecond)

			switch taskReq.TaskType {
			case "python":
				output, err, finalStatus = ec.handlePythonTask(context.Background(), &taskReq)
			case "agentic":
				agentTaskDef := &types.Task{ID: taskReq.TaskID, FunctionName: taskReq.FunctionName, Type: taskReq.TaskType} // Simplified def for hook
				output, err, finalStatus = ec.agentHook.ProcessAgenticTask(context.Background(), agentTaskDef, taskReq.ResolvedInputs)
			default:
				errMsg = fmt.Sprintf("Unsupported task type '%s'", taskReq.TaskType)
				err = fmt.Errorf("%s", errMsg)
				finalStatus = types.TaskStatusInstanceFailed
			}

			if err != nil {
				errMsg = fmt.Sprintf("Task execution failed: %v", err) // Use existing errMsg if already set
				logging.LogError(fmt.Sprintf("EC Worker %d: Error processing task '%s' (Instance: %s): %s", id, taskReq.TaskID, taskReq.InstanceID, errMsg))
				// Ensure finalStatus is FAILED if an error occurred but status wasn't set.
				if finalStatus != types.TaskStatusInstanceFailed {
					finalStatus = types.TaskStatusInstanceFailed
				}
			}

			// Report final status back to StateManager
			updateErr := ec.stateManager.UpdateTaskStatus(context.Background(), taskReq.InstanceID, taskReq.TaskID, finalStatus, errMsg, output)
			if updateErr != nil {
				logging.LogError(fmt.Sprintf("EC Worker %d: Failed to update task status for '%s' (Instance: %s) to STM: %v", id, taskReq.TaskID, taskReq.InstanceID, updateErr))
			} else {
				logging.Info(fmt.Sprintf("EC Worker %d: Task '%s' (Instance: %s) final status updated to %s in STM.", id, taskReq.TaskID, taskReq.InstanceID, finalStatus))
			}

		case <-ec.quit:
			logging.Info(fmt.Sprintf("EC Worker %d: Received quit signal. Exiting.", id))
			return
		}
	}
}

// handlePythonTask simulates the interaction with a Python Execution Plane.
func (ec *Manager) handlePythonTask(_ context.Context, req *types.TaskExecutionRequest) (interface{}, error, types.TaskInstanceStatus) {
	logging.Info(fmt.Sprintf("EC: Simulating Python task execution for '%s', function '%s'.", req.TaskID, req.FunctionName))
	logging.Info(fmt.Sprintf("EC: Python Code for '%s' (first 100 chars):\n%s...\n---END CODE PREVIEW---", req.TaskID, req.PythonCode[:min(100, len(req.PythonCode))]))
	logging.Info(fmt.Sprintf("EC: Resolved Inputs for '%s': %+v", req.TaskID, req.ResolvedInputs))
	logging.Info(fmt.Sprintf("EC: Global PIP Packages for '%s': %+v", req.TaskID, req.GlobalPipPackages))

	time.Sleep(time.Duration(200+len(req.PythonCode)%300) * time.Millisecond) // Longer variable sleep

	if time.Now().UnixNano()%20 == 0 { // 5% chance of failure
		errMsg := "Simulated Python execution error: random infrastructure glitch."
		logging.LogError(fmt.Sprintf("EC: Python task '%s' SIMULATED FAILURE: %s", req.TaskID, errMsg))
		return nil, fmt.Errorf("%s", errMsg), types.TaskStatusInstanceFailed
	}

	// Mock successful output based on a common input pattern if present
	var resultValue string
	if urlVal, ok := req.ResolvedInputs["url"].(string); ok {
		resultValue = fmt.Sprintf("Processed content from %s", urlVal)
	} else {
		resultValue = fmt.Sprintf("Processed data for %s", req.TaskID)
	}

	mockOutput := map[string]interface{}{
		"python_task_id":      req.TaskID,
		"function_executed":   req.FunctionName,
		"simulated_result":    resultValue,
		"detail":              "Mock processing complete.",
		"execution_timestamp": time.Now().UTC().Format(time.RFC3339),
	}
	logging.Info(fmt.Sprintf("EC: Python task '%s' SIMULATED SUCCESS. Output: %+v", req.TaskID, mockOutput))
	return mockOutput, nil, types.TaskStatusInstanceCompleted
}

func min(a, b int) int {
	if a < b {
		return a
	}
	return b
}

// Shutdown gracefully stops all worker goroutines.
func (ec *Manager) Shutdown() {
	logging.Info("EC: Shutting down Execution Coordinator...")
	close(ec.quit)
	// Closing taskQueue here could cause panics if workers are still trying to read
	// or if StateManager tries to send after quit is closed but before wg.Wait completes.
	// It's generally safer to let workers drain the queue after `quit` is signaled.
	// close(ec.taskQueue)
	ec.wg.Wait()
	logging.Info("EC: All workers stopped. Execution Coordinator shut down.")
}
