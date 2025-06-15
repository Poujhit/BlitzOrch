package execution_coordinator

import (
	"context"
	"encoding/json" // For unmarshalling PEP output if it's JSON string
	"fmt"
	"sync"
	"time"

	"BlitzOrch/internal/core/agent_hook"
	pep_pb "BlitzOrch/internal/core/execution_coordinator/pep_db" // Generated gRPC client
	"BlitzOrch/internal/core/types"
	"BlitzOrch/internal/logging"

	"google.golang.org/grpc"
	"google.golang.org/grpc/codes" // For checking gRPC error codes
	"google.golang.org/grpc/credentials/insecure"
	"google.golang.org/grpc/status" // For checking gRPC error codes
)

// Manager orchestrates task execution by distributing work to a pool of workers.
type Manager struct {
	taskQueue      chan types.TaskExecutionRequest
	workerPoolSize int
	stateManager   StateUpdater // Interface for STM
	agentHook      agent_hook.AgentActuator

	// Execution mode configuration
	executionMode string // "grpc" or "direct"

	// gRPC mode fields
	pepClient pep_pb.PythonExecutionServiceClient // gRPC client for PEP
	pepConn   *grpc.ClientConn                    // gRPC connection to PEP

	// Direct execution mode fields
	directExecutor *PythonExecutor // Direct Python executor

	wg   sync.WaitGroup
	quit chan struct{}
}

// NewManager creates a new ExecutionCoordinator Manager.
// If executionMode is "direct", pepServiceAddress can be empty and directExecutor config is used.
// If executionMode is "grpc", pepServiceAddress is required and gRPC client is initialized.
func NewManager(
	poolSize int,
	stm StateUpdater,
	ah agent_hook.AgentActuator,
	executionMode string,
	pepServiceAddress string, // Address for the PEP gRPC server (used only in gRPC mode)
	pythonInterpreter string, // Python interpreter path (used only in direct mode)
	allowedBaseIOPath string, // Base I/O path for direct execution (used only in direct mode)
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

	if executionMode != "grpc" && executionMode != "direct" {
		return nil, fmt.Errorf("invalid execution mode '%s'. Must be 'grpc' or 'direct'", executionMode)
	}

	ec := &Manager{
		taskQueue:      make(chan types.TaskExecutionRequest, poolSize*2),
		workerPoolSize: poolSize,
		stateManager:   stm,
		agentHook:      ah,
		executionMode:  executionMode,
		quit:           make(chan struct{}),
	}

	// Initialize based on execution mode
	if executionMode == "grpc" {
		if pepServiceAddress == "" {
			return nil, fmt.Errorf("PEP service address cannot be empty in gRPC mode")
		}

		// --- Connect to PEP gRPC Server ---
		// For UDS (recommended if on same host/pod): "unix:///tmp/orchestrator_pep.sock"
		// For TCP: "localhost:50052" or "pep-service:50052"
		conn, err := grpc.NewClient(pepServiceAddress,
			grpc.WithTransportCredentials(insecure.NewCredentials()), // Use secure credentials in production!
		)
		if err != nil {
			return nil, fmt.Errorf("failed to connect to Python Execution Plane at %s: %w", pepServiceAddress, err)
		}
		pepClient := pep_pb.NewPythonExecutionServiceClient(conn)
		logging.Info(fmt.Sprintf("Successfully connected to Python Execution Plane at %s", pepServiceAddress))

		ec.pepClient = pepClient
		ec.pepConn = conn
	} else { // direct mode
		if allowedBaseIOPath == "" {
			return nil, fmt.Errorf("allowed base I/O path cannot be empty in direct mode")
		}

		defaultTimeout := 5 * time.Minute // Default timeout for direct execution
		directExecutor := NewPythonExecutor(pythonInterpreter, allowedBaseIOPath, defaultTimeout)
		ec.directExecutor = directExecutor

		logging.Info(fmt.Sprintf("Initialized direct Python executor with interpreter '%s' and base I/O path '%s'",
			pythonInterpreter, allowedBaseIOPath))

		// Add debug logging to verify worker pool initialization
		CheckWorkerRunnerScript()
		logging.LogInfo("Direct mode: Worker pool will be initialized with %d workers", poolSize)
	}

	ec.wg.Add(poolSize)
	for i := range poolSize {
		go ec.worker(i + 1) // Use 1-based ID for logging
	}
	logging.Info(fmt.Sprintf("Execution Coordinator initialized with %d workers in %s mode.", poolSize, executionMode))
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
	processingCtx := context.Background() // Base context for task processing

	for {
		select {
		case taskReq, ok := <-ec.taskQueue:
			if !ok {
				logging.Info(fmt.Sprintf("EC Worker %d: Task queue closed unexpectedly. Exiting.", id))
				return
			}
			logging.Info(fmt.Sprintf("EC Worker %d: Processing task '%s' (Instance: %s, Type: %s)", id, taskReq.TaskID, taskReq.InstanceID, taskReq.TaskType))

			// Inform STM that task is now RUNNING.
			// This is a critical state update.
			err := ec.stateManager.UpdateTaskStatus(processingCtx, taskReq.InstanceID, taskReq.TaskID, types.TaskStatusInstanceRunning, "Execution started by EC worker", nil)
			if err != nil {
				logging.LogError(fmt.Sprintf("EC Worker %d: CRITICAL - Failed to update task '%s' status to RUNNING in STM: %v. Task may not be processed correctly.", id, taskReq.TaskID, err))
				// Decide how to handle this: retry update? fail task? For now, continue processing.
			}

			var output interface{}
			// var err error // Shadowing outer err, be careful. Let's rename.
			var execErr error
			var finalStatus types.TaskInstanceStatus
			var errMsg string

			switch taskReq.TaskType {
			case "python":
				output, execErr, finalStatus = ec.handlePythonTask(processingCtx, &taskReq)
			case "agentic":
				// We need the *types.Task for the agent hook.
				// This info is not directly in TaskExecutionRequest.
				// Ideally, STM passes the *types.Task pointer, or EC fetches it if needed.
				// For now, we'll create a minimal one.
				agentTaskDef := &types.Task{ID: taskReq.TaskID, FunctionName: taskReq.FunctionName, Type: taskReq.TaskType}
				output, execErr, finalStatus = ec.agentHook.ProcessAgenticTask(processingCtx, agentTaskDef, taskReq.ResolvedInputs)
			default:
				errMsg = fmt.Sprintf("Unsupported task type '%s'", taskReq.TaskType)
				execErr = fmt.Errorf("%s", errMsg) // Create an error object
				finalStatus = types.TaskStatusInstanceFailed
			}

			if execErr != nil {
				// If errMsg wasn't explicitly set by the handlers, use execErr.Error()
				if errMsg == "" {
					errMsg = execErr.Error()
				}
				logging.LogError(fmt.Sprintf("EC Worker %d: Error processing task '%s' (Instance: %s): %s", id, taskReq.TaskID, taskReq.InstanceID, errMsg))
				// Ensure finalStatus is FAILED if an error occurred but status wasn't explicitly set
				if finalStatus != types.TaskStatusInstanceFailed && finalStatus != types.TaskStatusInstanceTIMEOUT {
					finalStatus = types.TaskStatusInstanceFailed
				}
			}

			// Report final status back to StateManager
			updateErr := ec.stateManager.UpdateTaskStatus(processingCtx, taskReq.InstanceID, taskReq.TaskID, finalStatus, errMsg, output)
			if updateErr != nil {
				logging.LogError(fmt.Sprintf("EC Worker %d: Failed to update final task status for '%s' (Instance: %s) to STM: %v", id, taskReq.TaskID, taskReq.InstanceID, updateErr))
			} else {
				logging.Info(fmt.Sprintf("EC Worker %d: Task '%s' (Instance: %s) final status updated to %s in STM.", id, taskReq.TaskID, taskReq.InstanceID, finalStatus))
			}

		case <-ec.quit:
			logging.Info(fmt.Sprintf("EC Worker %d: Received quit signal. Exiting.", id))
			return
		}
	}
}

// handlePythonTask executes a Python task using the configured execution mode (gRPC or direct).
func (ec *Manager) handlePythonTask(ctx context.Context, req *types.TaskExecutionRequest) (interface{}, error, types.TaskInstanceStatus) {
	if ec.executionMode == "direct" {
		if ec.directExecutor == nil {
			return nil, fmt.Errorf("direct executor not initialized"), types.TaskStatusInstanceFailed
		}
		logging.Info(fmt.Sprintf("EC: Executing Python task '%s' directly for instance '%s'", req.TaskID, req.InstanceID))
		return ec.directExecutor.ExecutePythonTask(ctx, req)
	} else {
		return ec.handlePythonTaskGRPC(ctx, req)
	}
}

// handlePythonTaskGRPC makes a real gRPC call to the PEP.
func (ec *Manager) handlePythonTaskGRPC(ctx context.Context, req *types.TaskExecutionRequest) (interface{}, error, types.TaskInstanceStatus) {
	logging.Info(fmt.Sprintf("EC: Preparing to execute Python task '%s' via PEP for instance '%s'", req.TaskID, req.InstanceID))

	resolvedInputsJSON, err := json.Marshal(req.ResolvedInputs)
	if err != nil {
		errMsg := fmt.Sprintf("failed to marshal resolved_inputs for PEP: %v", err)
		logging.LogError(errMsg)
		return nil, fmt.Errorf("%s", errMsg), types.TaskStatusInstanceFailed
	}

	pepPipPackages := make([]*pep_pb.PipPackageInfo, len(req.GlobalPipPackages))
	for i, pkg := range req.GlobalPipPackages {
		pepPipPackages[i] = &pep_pb.PipPackageInfo{
			Name:    pkg.Name,
			Version: pkg.Version,
			Source:  pkg.Source,
		}
	}

	// Construct allowed I/O path based on UserID, WorkflowID, TaskID
	// Ensure these identifiers are filesystem-safe or sanitized before use.
	// The base path `/mnt/orchestrator_data` should be configured in PEP.
	allowedIOPath := fmt.Sprintf("%s/%s/%s", req.UserID, req.WorkflowID, req.TaskID)
	if req.UserID == "" || req.WorkflowID == "" || req.TaskID == "" {
		// Fallback or error if identifiers are missing for path construction
		logging.LogError(fmt.Sprintf("EC: Missing identifiers for allowedIOPath construction for task '%s'. UserID: '%s', WorkflowID: '%s', TaskID: '%s'", req.TaskID, req.UserID, req.WorkflowID, req.TaskID))
		allowedIOPath = "default_task_io_path" // A less specific path, or error out
	}

	pepRequest := &pep_pb.ExecutePythonTaskRequest{
		TaskId:                  req.TaskID,
		InstanceId:              req.InstanceID,
		FunctionName:            req.FunctionName,
		PythonCode:              req.PythonCode,
		ResolvedInputsJsonStr:   string(resolvedInputsJSON),
		GlobalPipPackages:       pepPipPackages,
		UserId:                  req.UserID,
		WorkflowId:              req.WorkflowID,
		ExecutionTimeoutSeconds: 300, // TODO: Make this configurable per task/workflow
		AllowedIoPath:           allowedIOPath,
	}

	// Timeout for the gRPC call itself, slightly longer than PEP's internal execution timeout
	callTimeout := time.Duration(pepRequest.ExecutionTimeoutSeconds+15) * time.Second // Add 15s buffer
	callCtx, cancel := context.WithTimeout(ctx, callTimeout)
	defer cancel()

	logging.Info(fmt.Sprintf("EC: Sending request to PEP for task '%s', function '%s'. Timeout: %v", req.TaskID, pepRequest.FunctionName, callTimeout))
	// Avoid logging full PythonCode and ResolvedInputs in production logs unless in debug mode
	// logging.LogDebug(fmt.Sprintf("EC: PEP Request Details: %+v", pepRequest))

	pepResponse, err := ec.pepClient.ExecuteTask(callCtx, pepRequest)

	if err != nil {
		// Check for gRPC-specific errors
		s, ok := status.FromError(err)
		if ok {
			errMsg := fmt.Sprintf("gRPC call to PEP failed for task '%s' with status %s: %s", req.TaskID, s.Code(), s.Message())
			logging.LogError(errMsg)
			if s.Code() == codes.DeadlineExceeded {
				return nil, fmt.Errorf("PEP call timed out: %s", s.Message()), types.TaskStatusInstanceTIMEOUT // Or FAILED
			}
			return nil, fmt.Errorf("PEP call error: %s", s.Message()), types.TaskStatusInstanceFailed
		}
		// Non-gRPC error (e.g., network issue before call)
		errMsg := fmt.Sprintf("Connection/other error calling PEP for task '%s': %v", req.TaskID, err)
		logging.LogError(errMsg)
		return nil, fmt.Errorf("%s", errMsg), types.TaskStatusInstanceFailed
	}

	logging.Info(fmt.Sprintf("EC: Received response from PEP for task '%s'. PEP Status: %s", req.TaskID, pepResponse.Status))
	if pepResponse.StdoutLog != "" {
		logging.LogInfo(fmt.Sprintf("EC: PEP Stdout for task '%s':\n%s", req.TaskID, pepResponse.StdoutLog)) // Log as Debug
	}
	if pepResponse.StderrLog != "" {
		// Stderr often indicates issues, so log as Warn or Error depending on PEP status
		if pepResponse.Status == pep_pb.Status_FAILED || pepResponse.Status == pep_pb.Status_TIMEOUT {
			logging.LogError(fmt.Sprintf("EC: PEP Stderr for failed/timeout task '%s':\n%s", req.TaskID, pepResponse.StderrLog))
		} else {
			logging.LogInfo(fmt.Sprintf("EC: PEP Stderr for task '%s':\n%s", req.TaskID, pepResponse.StderrLog))
		}
	}

	var taskOutput interface{}
	finalStatus := types.TaskStatusInstanceFailed // Default to failed

	switch pepResponse.Status {
	case pep_pb.Status_COMPLETED:
		finalStatus = types.TaskStatusInstanceCompleted
		if pepResponse.OutputJsonStr != "" {
			// PEP should return a JSON string representing a dictionary.
			var outputMap map[string]any
			if err := json.Unmarshal([]byte(pepResponse.OutputJsonStr), &outputMap); err != nil {
				errMsg := fmt.Sprintf("failed to unmarshal JSON output from PEP for task '%s': %v. Raw output: %s", req.TaskID, err, pepResponse.OutputJsonStr)
				logging.LogError(errMsg)
				return nil, fmt.Errorf("%s", errMsg), types.TaskStatusInstanceFailed
			}
			taskOutput = outputMap
		} else {
			// Task completed but returned no explicit output string, treat as empty map
			taskOutput = make(map[string]any)
		}
	case pep_pb.Status_FAILED:
		finalStatus = types.TaskStatusInstanceFailed
		return nil, fmt.Errorf("PEP reported failure: %s", pepResponse.ErrorMessage), finalStatus
	case pep_pb.Status_TIMEOUT:
		finalStatus = types.TaskStatusInstanceTIMEOUT // Use a specific status for timeout
		return nil, fmt.Errorf("PEP reported task timeout: %s", pepResponse.ErrorMessage), finalStatus
	default: // pep_pb.Status_UNKNOWN or any other
		return nil, fmt.Errorf("PEP reported unknown status for task '%s': %s", req.TaskID, pepResponse.Status), finalStatus
	}

	return taskOutput, nil, finalStatus
}

// Shutdown gracefully shuts down the ExecutionCoordinator.
func (ec *Manager) Shutdown() {
	logging.Info("EC: Shutting down...")
	close(ec.quit)

	// Close task queue
	close(ec.taskQueue)

	// Wait for all workers to finish
	ec.wg.Wait()

	// Shutdown execution mode specific resources
	if ec.executionMode == "grpc" && ec.pepConn != nil {
		if err := ec.pepConn.Close(); err != nil {
			logging.LogError("Failed to close PEP gRPC connection: %v", err)
		}
	} else if ec.executionMode == "direct" && ec.directExecutor != nil {
		if err := ec.directExecutor.Shutdown(); err != nil {
			logging.LogError("Failed to shutdown direct executor: %v", err)
		}
	}

	logging.Info("EC: Shutdown complete.")
}

// GetDirectExecutor returns the direct executor (for debugging purposes)
func (ec *Manager) GetDirectExecutor() *PythonExecutor {
	if ec.executionMode == "direct" {
		return ec.directExecutor
	}
	return nil
}

// CheckPEPStatus checks if the Python Execution Plane is reachable and responsive
func (ec *Manager) CheckPEPStatus(ctx context.Context) (bool, error) {
	if ec.executionMode == "direct" {
		// In direct mode, we check if the direct executor is available
		if ec.directExecutor == nil {
			return false, fmt.Errorf("direct executor not initialized")
		}
		// For direct mode, we can do a simple check to see if Python is available
		// This is always "healthy" if direct executor is initialized
		return true, nil
	}

	// gRPC mode health check
	if ec.pepClient == nil {
		return false, fmt.Errorf("PEP client not initialized")
	}

	// Create a minimal test request to check connectivity
	testRequest := &pep_pb.ExecutePythonTaskRequest{
		TaskId:                  "health_check",
		InstanceId:              "health_check",
		FunctionName:            "health_check",
		PythonCode:              "def health_check(): return {'status': 'ok'}",
		ResolvedInputsJsonStr:   "{}",
		GlobalPipPackages:       []*pep_pb.PipPackageInfo{},
		UserId:                  "system",
		WorkflowId:              "health_check",
		ExecutionTimeoutSeconds: 5, // Short timeout for health check
		AllowedIoPath:           "health_check",
	}

	// Use a short timeout for the health check
	checkCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()

	// Try to make a call to PEP
	_, err := ec.pepClient.ExecuteTask(checkCtx, testRequest)

	// We don't care about the actual response, just that we can connect
	// Any response (even error) means PEP is reachable
	if err != nil {
		// Check if it's a connection error vs execution error
		s, ok := status.FromError(err)
		if ok {
			switch s.Code() {
			case codes.Unavailable, codes.DeadlineExceeded:
				return false, fmt.Errorf("PEP unavailable: %s", s.Message())
			default:
				// Other gRPC errors mean PEP is reachable but had an execution issue
				// This is still considered "healthy" for connectivity purposes
				return true, nil
			}
		}
		// Non-gRPC errors usually indicate connection issues
		return false, fmt.Errorf("PEP connection error: %v", err)
	}

	return true, nil
}
