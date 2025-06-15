package execution_coordinator

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"time"

	"BlitzOrch/internal/core/types"
	"BlitzOrch/internal/logging"
)

// PythonExecutor handles Python execution via worker pool or direct subprocess fallback
type PythonExecutor struct {
	// Worker pool (primary execution method)
	workerPool *PythonWorkerPool

	// Direct execution fallback
	allowedBaseIOPath string
	runnerScriptPath  string // Path to the static runner.py file
	defaultTimeout    time.Duration
	pythonInterpreter string
	maxMemoryMB       int64 // Memory limit in MB
	maxCPUSeconds     int64 // CPU time limit in seconds

	// Configuration
	useWorkerPool bool
}

// NewPythonExecutor creates a new Python executor with worker pool support
func NewPythonExecutor(pythonInterpreter, allowedBaseIOPath string, defaultTimeout time.Duration) *PythonExecutor {
	useWorkerPool := true
	if pythonInterpreter == "" {
		pythonInterpreter = "python3" // Default to python3
	}

	// Convert base I/O path to absolute to avoid working directory issues
	absBaseIOPath, err := filepath.Abs(allowedBaseIOPath)
	if err != nil {
		logging.LogError(fmt.Sprintf("Failed to get absolute path for base I/O path '%s': %v", allowedBaseIOPath, err))
		absBaseIOPath = allowedBaseIOPath // fallback to original
	} else {
		logging.Info(fmt.Sprintf("EC: Using absolute base I/O path: %s (from: %s)", absBaseIOPath, allowedBaseIOPath))
	}

	// Find the static runner.py file (should be in the same directory as this Go file)
	_, currentFile, _, _ := runtime.Caller(0)
	runnerScriptPath := filepath.Join(filepath.Dir(currentFile), "runner.py")

	executor := &PythonExecutor{
		pythonInterpreter: pythonInterpreter,
		allowedBaseIOPath: absBaseIOPath,
		runnerScriptPath:  runnerScriptPath,
		defaultTimeout:    defaultTimeout,
		maxMemoryMB:       512, // Default 512MB memory limit
		maxCPUSeconds:     300, // Default 5 minutes CPU time
		useWorkerPool:     useWorkerPool,
	}

	// Initialize worker pool if enabled
	if useWorkerPool {
		config := DefaultWorkerPoolConfig()
		config.PythonInterpreter = pythonInterpreter
		config.AllowedBaseIOPath = absBaseIOPath

		executor.workerPool = NewPythonWorkerPool(config)

		// Start the worker pool
		if err := executor.workerPool.Start(); err != nil {
			logging.LogError(fmt.Sprintf("Failed to start worker pool, falling back to direct execution: %v", err))
			executor.useWorkerPool = false
			executor.workerPool = nil
		} else {
			logging.Info(fmt.Sprintf("EC: Started worker pool with %d workers", config.WorkerCount))
		}
	}

	return executor
}

// ExecutePythonTask executes a Python task using worker pool or direct execution
func (pe *PythonExecutor) ExecutePythonTask(ctx context.Context, req *types.TaskExecutionRequest) (interface{}, error, types.TaskInstanceStatus) {
	logging.Info(fmt.Sprintf("EC: Executing Python task '%s' for instance '%s' (pool: %t)", req.TaskID, req.InstanceID, pe.useWorkerPool))

	// Log task execution details for debugging
	LogTaskExecution(req.TaskID, req.FunctionName, req.ResolvedInputs)

	// Try worker pool first if enabled and available
	if pe.useWorkerPool && pe.workerPool != nil && pe.workerPool.IsRunning() {
		logging.LogInfo("EC: Task '%s' will be executed using WORKER POOL", req.TaskID)

		// Log worker pool status before execution
		LogWorkerPoolStatus(pe.workerPool)

		result, err, status := pe.executeWithWorkerPool(ctx, req)
		if err == nil {
			logging.LogInfo("EC: Task '%s' completed successfully via WORKER POOL", req.TaskID)
			return result, nil, status
		}

		// If worker pool fails, log the error and fall back to direct execution
		logging.LogError(fmt.Sprintf("EC: Worker pool execution failed for task '%s': %v, falling back to direct execution", req.TaskID, err))
	} else {
		// Log why worker pool is not being used
		if !pe.useWorkerPool {
			logging.LogInfo("EC: Task '%s' - worker pool is DISABLED", req.TaskID)
		} else if pe.workerPool == nil {
			logging.LogError("EC: Task '%s' - worker pool is NIL", req.TaskID)
		} else if !pe.workerPool.IsRunning() {
			logging.LogError("EC: Task '%s' - worker pool is NOT RUNNING", req.TaskID)
		}
	}

	// Fall back to direct execution
	logging.LogInfo("EC: Task '%s' will be executed using DIRECT EXECUTION", req.TaskID)
	result, err, status := pe.executeDirectly(ctx, req)
	if err == nil {
		logging.LogInfo("EC: Task '%s' completed successfully via DIRECT EXECUTION", req.TaskID)
	}
	return result, err, status
}

// executeWithWorkerPool executes a task using the worker pool
func (pe *PythonExecutor) executeWithWorkerPool(ctx context.Context, req *types.TaskExecutionRequest) (interface{}, error, types.TaskInstanceStatus) {
	logging.LogInfo("EC: Starting worker pool execution for task '%s'", req.TaskID)

	// Create task I/O directory
	taskIOPath := filepath.Join(pe.allowedBaseIOPath, req.UserID, req.WorkflowID, req.TaskID)
	absTaskIOPath, err := filepath.Abs(taskIOPath)
	if err != nil {
		logging.LogError("EC: Failed to get absolute path for task I/O directory: %v", err)
		return nil, fmt.Errorf("failed to get absolute path for task I/O directory: %w", err), types.TaskStatusInstanceFailed
	}

	logging.Info(fmt.Sprintf("EC: Creating task I/O directory for pool execution: %s", absTaskIOPath))
	if err := os.MkdirAll(absTaskIOPath, 0755); err != nil {
		logging.LogError("EC: Failed to create task I/O directory: %v", err)
		return nil, fmt.Errorf("failed to create task I/O directory: %w", err), types.TaskStatusInstanceFailed
	}

	// Convert request to worker task format
	workerTask := &TaskRequest{
		TaskID:         req.TaskID,
		InstanceID:     req.InstanceID,
		UserCode:       req.PythonCode,
		FunctionName:   req.FunctionName,
		Inputs:         req.ResolvedInputs,
		IOPath:         absTaskIOPath,
		TimeoutSeconds: int(pe.defaultTimeout.Seconds()),
		Type:           "python",
	}

	logging.LogInfo("EC: Submitting task '%s' to worker pool (function: %s, IO path: %s)",
		req.TaskID, req.FunctionName, absTaskIOPath)

	// Execute on worker pool
	result, err := pe.workerPool.ExecuteTask(ctx, workerTask)
	if err != nil {
		logging.LogError("EC: Worker pool returned error for task '%s': %v", req.TaskID, err)
		// Determine status based on error type
		if ctx.Err() == context.DeadlineExceeded {
			return nil, err, types.TaskStatusInstanceTIMEOUT
		}
		return nil, err, types.TaskStatusInstanceFailed
	}

	logging.LogInfo("EC: Worker pool returned result for task '%s' with status: %s", req.TaskID, result.Status)

	// Convert result status
	var status types.TaskInstanceStatus
	switch result.Status {
	case "SUCCESS":
		status = types.TaskStatusInstanceCompleted
	case "ERROR":
		status = types.TaskStatusInstanceFailed
	default:
		status = types.TaskStatusInstanceFailed
	}

	logging.LogInfo("EC: Task '%s' final status: %s", req.TaskID, status)
	return result.Output, nil, status
}

// executeDirectly executes a task using direct subprocess execution
func (pe *PythonExecutor) executeDirectly(ctx context.Context, req *types.TaskExecutionRequest) (interface{}, error, types.TaskInstanceStatus) {
	logging.Info(fmt.Sprintf("EC: Executing Python task '%s' directly for instance '%s'", req.TaskID, req.InstanceID))

	// Validate Python interpreter exists and is executable
	if err := pe.validatePythonInterpreter(); err != nil {
		return nil, fmt.Errorf("python interpreter validation failed: %w", err), types.TaskStatusInstanceFailed
	}

	// Verify runner script exists
	if _, err := os.Stat(pe.runnerScriptPath); os.IsNotExist(err) {
		return nil, fmt.Errorf("runner script not found at %s", pe.runnerScriptPath), types.TaskStatusInstanceFailed
	}

	// Create task I/O directory (user sandbox)
	taskIOPath := filepath.Join(pe.allowedBaseIOPath, req.UserID, req.WorkflowID, req.TaskID)

	// Convert to absolute path to avoid working directory issues in containers
	absTaskIOPath, err := filepath.Abs(taskIOPath)
	if err != nil {
		return nil, fmt.Errorf("failed to get absolute path for task I/O directory: %w", err), types.TaskStatusInstanceFailed
	}
	taskIOPath = absTaskIOPath

	logging.Info(fmt.Sprintf("EC: Creating task I/O directory: %s", taskIOPath))
	if err := os.MkdirAll(taskIOPath, 0755); err != nil {
		return nil, fmt.Errorf("failed to create task I/O directory: %w", err), types.TaskStatusInstanceFailed
	}

	// Verify the directory was created and is accessible
	if stat, err := os.Stat(taskIOPath); err != nil {
		return nil, fmt.Errorf("task I/O directory not accessible after creation: %w", err), types.TaskStatusInstanceFailed
	} else if !stat.IsDir() {
		return nil, fmt.Errorf("task I/O path exists but is not a directory: %s", taskIOPath), types.TaskStatusInstanceFailed
	}
	logging.Info(fmt.Sprintf("EC: Successfully created and verified task I/O directory: %s", taskIOPath))

	// Write user code to sandbox directory
	userCodeFile := filepath.Join(taskIOPath, "user_code.py")
	if err := os.WriteFile(userCodeFile, []byte(req.PythonCode), 0644); err != nil {
		return nil, fmt.Errorf("failed to write user code: %w", err), types.TaskStatusInstanceFailed
	}
	defer os.Remove(userCodeFile) // Clean up after execution

	// Prepare inputs as JSON
	resolvedInputsJSON, err := json.Marshal(req.ResolvedInputs)
	if err != nil {
		return nil, fmt.Errorf("failed to marshal resolved inputs: %w", err), types.TaskStatusInstanceFailed
	}

	// Set timeout
	timeout := pe.defaultTimeout
	if timeout <= 0 {
		timeout = 5 * time.Minute // Default 5 minutes
	}

	cmdCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	// Prepare command using static runner script
	cmd := exec.CommandContext(cmdCtx, pe.pythonInterpreter,
		pe.runnerScriptPath,
		userCodeFile,
		req.FunctionName,
		string(resolvedInputsJSON),
		taskIOPath,
	)

	// Set working directory to user sandbox
	cmd.Dir = taskIOPath

	// Restricted environment (remove potentially dangerous env vars)
	defaultPythonPath := "/usr/local/lib/python3.10/dist-packages:/usr/lib/python3/dist-packages:/app/.local/lib/python3.10/site-packages"

	cmd.Env = []string{
		"PATH=/usr/bin:/bin:/usr/local/bin",
		"PYTHONPATH=" + taskIOPath + ":" + defaultPythonPath,
		"PYTHONUNBUFFERED=1",
		"HOME=" + taskIOPath,
		"TMPDIR=" + taskIOPath,
		"TEMP=" + taskIOPath,
		"TMP=" + taskIOPath,
	}

	// Set process isolation with compatibility fallback
	if runtime.GOOS != "windows" {
		cmd.SysProcAttr = &syscall.SysProcAttr{
			Setpgid: false, // Start without process group isolation
		}

		// Only try to set Setpgid if we can create process groups
		if pe.canCreateProcessGroup() {
			cmd.SysProcAttr.Setpgid = true
			logging.Info("EC: Using process group isolation")
		} else {
			logging.Info("EC: Running without process group isolation (insufficient permissions)")
		}
	}

	// Execute and capture output
	logging.Info(fmt.Sprintf("EC: Running Python command for task '%s'", req.TaskID))

	// Capture both stdout and stderr separately
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr

	err = cmd.Run()
	if err != nil {
		stderrOutput := stderr.String()

		// Log user output from stderr if available
		if stderrOutput != "" {
			logging.LogPythonOutput("Task '%s' stderr:\n%s", req.TaskID, stderrOutput)
		}

		if exitErr, ok := err.(*exec.ExitError); ok {
			logging.LogError("EC: Python task failed with exit code %d. Stderr: %s",
				exitErr.ExitCode(), stderrOutput)

			// Check for resource limit violations
			if exitErr.ExitCode() == 137 { // SIGKILL, often memory limit
				return nil, fmt.Errorf("python task exceeded memory limit (%dMB)", pe.maxMemoryMB), types.TaskStatusInstanceFailed
			}
			if exitErr.ExitCode() == 152 { // SIGXCPU, CPU time limit exceeded
				return nil, fmt.Errorf("python task exceeded CPU time limit (%ds)", pe.maxCPUSeconds), types.TaskStatusInstanceFailed
			}

			// Try to parse structured error from stderr
			var errorInfo map[string]interface{}
			if jsonErr := json.Unmarshal([]byte(stderrOutput), &errorInfo); jsonErr == nil {
				errorMsg := fmt.Sprintf("python error (%s): %s",
					errorInfo["type"], errorInfo["error"])
				return nil, fmt.Errorf("%s", errorMsg), types.TaskStatusInstanceFailed
			}

			return nil, fmt.Errorf("python execution failed: %s", stderrOutput), types.TaskStatusInstanceFailed
		}

		// Handle timeout
		if cmdCtx.Err() == context.DeadlineExceeded {
			// Kill the process or process group to ensure cleanup
			if cmd.Process != nil {
				if cmd.SysProcAttr != nil && cmd.SysProcAttr.Setpgid {
					// If we created a process group, kill the entire group
					syscall.Kill(-cmd.Process.Pid, syscall.SIGKILL)
				} else {
					// Otherwise, just kill the individual process
					cmd.Process.Kill()
				}
			}
			return nil, fmt.Errorf("python task timed out after %v", timeout), types.TaskStatusInstanceTIMEOUT
		}

		return nil, fmt.Errorf("failed to execute Python task: %w", err), types.TaskStatusInstanceFailed
	}

	// Log user output from stderr even on success
	stderrOutput := stderr.String()
	if stderrOutput != "" {
		logging.LogPythonOutput("Task '%s' completed with output:\n%s", req.TaskID, stderrOutput)
	}

	// Parse output
	output := strings.TrimSpace(stdout.String())
	if output == "" {
		return make(map[string]interface{}), nil, types.TaskStatusInstanceCompleted
	}

	// Extract JSON from last line of output
	lines := strings.Split(output, "\n")
	var jsonLine string
	for i := len(lines) - 1; i >= 0; i-- {
		line := strings.TrimSpace(lines[i])
		if strings.HasPrefix(line, "{") && strings.HasSuffix(line, "}") {
			jsonLine = line
			break
		}
	}

	if jsonLine == "" {
		return nil, fmt.Errorf("no valid JSON output found in stdout"), types.TaskStatusInstanceFailed
	}

	var result map[string]interface{}
	if err := json.Unmarshal([]byte(jsonLine), &result); err != nil {
		return nil, fmt.Errorf("failed to parse JSON output: %w", err), types.TaskStatusInstanceFailed
	}

	// Extract the actual output from the result structure
	if outputData, exists := result["output"]; exists {
		return outputData, nil, types.TaskStatusInstanceCompleted
	}

	return result, nil, types.TaskStatusInstanceCompleted
}

// canCreateProcessGroup tests if we can create a new process group
func (pe *PythonExecutor) canCreateProcessGroup() bool {
	ctx, cancel := context.WithTimeout(context.Background(), 1*time.Second)
	defer cancel()

	// Test with a simple command that should work everywhere
	testCmd := exec.CommandContext(ctx, "echo", "test")
	testCmd.SysProcAttr = &syscall.SysProcAttr{
		Setpgid: true,
	}

	// Redirect output to avoid logging test output
	testCmd.Stdout = nil
	testCmd.Stderr = nil

	err := testCmd.Run()
	return err == nil
}

// SetResourceLimits allows configuring resource limits
func (pe *PythonExecutor) SetResourceLimits(maxMemoryMB, maxCPUSeconds int64) {
	pe.maxMemoryMB = maxMemoryMB
	pe.maxCPUSeconds = maxCPUSeconds
}

// Shutdown gracefully shuts down the executor and worker pool
func (pe *PythonExecutor) Shutdown() error {
	if pe.workerPool != nil {
		logging.Info("EC: Shutting down Python worker pool")
		return pe.workerPool.Stop()
	}
	return nil
}

// GetWorkerPoolStats returns statistics about the worker pool (if enabled)
func (pe *PythonExecutor) GetWorkerPoolStats() *PoolStats {
	if pe.workerPool != nil {
		return pe.workerPool.GetStats()
	}
	return nil
}

// IsWorkerPoolEnabled returns whether the worker pool is enabled
func (pe *PythonExecutor) IsWorkerPoolEnabled() bool {
	return pe.useWorkerPool && pe.workerPool != nil
}

// GetWorkerPoolConfig returns the current worker pool configuration
func (pe *PythonExecutor) GetWorkerPoolConfig() *WorkerPoolConfig {
	if pe.workerPool != nil {
		return pe.workerPool.config
	}
	return nil
}

// validatePythonInterpreter checks if the Python interpreter is available and executable
func (pe *PythonExecutor) validatePythonInterpreter() error {
	_, err := exec.LookPath(pe.pythonInterpreter)
	if err != nil {
		return fmt.Errorf("python interpreter '%s' not found in PATH: %w", pe.pythonInterpreter, err)
	}
	return nil
}

// TestWorkerPoolConnectivity tests if workers are responsive
func (pe *PythonExecutor) TestWorkerPoolConnectivity() map[string]interface{} {
	if !pe.useWorkerPool || pe.workerPool == nil {
		return map[string]interface{}{
			"status":  "not_available",
			"message": "Worker pool not available",
		}
	}

	TestWorkerPoolConnectivity(pe.workerPool)

	stats := pe.workerPool.GetStats()
	return map[string]interface{}{
		"status":       "completed",
		"message":      "Worker pool connectivity test completed - check logs for details",
		"worker_stats": stats,
	}
}
