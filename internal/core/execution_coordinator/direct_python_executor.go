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

// PythonExecutor handles direct Python subprocess execution
type PythonExecutor struct {
	allowedBaseIOPath string
	runnerScriptPath  string // Path to the static runner.py file
	defaultTimeout    time.Duration
	pythonInterpreter string
	maxMemoryMB       int64 // Memory limit in MB
	maxCPUSeconds     int64 // CPU time limit in seconds
}

// NewPythonExecutor creates a new direct Python executor
func NewPythonExecutor(pythonInterpreter, allowedBaseIOPath string, defaultTimeout time.Duration) *PythonExecutor {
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

	return &PythonExecutor{
		pythonInterpreter: pythonInterpreter,
		allowedBaseIOPath: absBaseIOPath,
		runnerScriptPath:  runnerScriptPath,
		defaultTimeout:    defaultTimeout,
		maxMemoryMB:       512, // Default 512MB memory limit
		maxCPUSeconds:     300, // Default 5 minutes CPU time
	}
}

// ExecutePythonTask executes a Python task directly without gRPC
func (pe *PythonExecutor) ExecutePythonTask(ctx context.Context, req *types.TaskExecutionRequest) (interface{}, error, types.TaskInstanceStatus) {
	logging.Info(fmt.Sprintf("EC: Executing Python task '%s' directly for instance '%s'", req.TaskID, req.InstanceID))

	// 0. Validate Python interpreter exists and is executable
	if err := pe.validatePythonInterpreter(); err != nil {
		return nil, fmt.Errorf("python interpreter validation failed: %w", err), types.TaskStatusInstanceFailed
	}

	// 1. Verify runner script exists
	if _, err := os.Stat(pe.runnerScriptPath); os.IsNotExist(err) {
		return nil, fmt.Errorf("runner script not found at %s", pe.runnerScriptPath), types.TaskStatusInstanceFailed
	}

	// 2. Create task I/O directory (user sandbox)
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

	// 3. Write user code to sandbox directory
	userCodeFile := filepath.Join(taskIOPath, "user_code.py")
	if err := os.WriteFile(userCodeFile, []byte(req.PythonCode), 0644); err != nil {
		return nil, fmt.Errorf("failed to write user code: %w", err), types.TaskStatusInstanceFailed
	}
	defer os.Remove(userCodeFile) // Clean up after execution

	// 4. Prepare inputs as JSON
	resolvedInputsJSON, err := json.Marshal(req.ResolvedInputs)
	if err != nil {
		return nil, fmt.Errorf("failed to marshal resolved inputs: %w", err), types.TaskStatusInstanceFailed
	}

	// 5. Set timeout
	timeout := pe.defaultTimeout
	if timeout <= 0 {
		timeout = 5 * time.Minute // Default 5 minutes
	}

	cmdCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	// 6. Prepare command using static runner script
	cmd := exec.CommandContext(cmdCtx, pe.pythonInterpreter,
		pe.runnerScriptPath,
		userCodeFile,
		req.FunctionName,
		string(resolvedInputsJSON),
		taskIOPath,
	)

	// 7. Set working directory to user sandbox
	cmd.Dir = taskIOPath

	// 8. Restricted environment (remove potentially dangerous env vars)
	// Get the default Python path to preserve access to installed packages
	defaultPythonPath := "/usr/local/lib/python3.10/dist-packages:/usr/lib/python3/dist-packages:/app/.local/lib/python3.10/site-packages"

	cmd.Env = []string{
		"PATH=/usr/bin:/bin:/usr/local/bin",                  // Include /usr/local/bin for Python installations
		"PYTHONPATH=" + taskIOPath + ":" + defaultPythonPath, // Include sandbox + system paths
		"PYTHONUNBUFFERED=1",
		"HOME=" + taskIOPath,   // Restrict home directory to sandbox
		"TMPDIR=" + taskIOPath, // Restrict temp directory to sandbox
		"TEMP=" + taskIOPath,
		"TMP=" + taskIOPath,
	}

	// 9. Try direct execution first, fall back to shell wrapper only if available
	// Try direct Python execution without shell wrapper first
	logging.Info("EC: Attempting direct Python execution without shell wrapper")

	// Reset cmd to direct execution (it was set earlier with basic args)
	cmd = exec.CommandContext(cmdCtx, pe.pythonInterpreter,
		pe.runnerScriptPath,
		userCodeFile,
		req.FunctionName,
		string(resolvedInputsJSON),
		taskIOPath,
	)

	// Apply settings to the direct command
	cmd.Dir = taskIOPath
	cmd.Env = []string{
		"PATH=/usr/bin:/bin:/usr/local/bin",                  // Include /usr/local/bin for Python installations
		"PYTHONPATH=" + taskIOPath + ":" + defaultPythonPath, // Include sandbox + system paths
		"PYTHONUNBUFFERED=1",
		"HOME=" + taskIOPath,   // Restrict home directory to sandbox
		"TMPDIR=" + taskIOPath, // Restrict temp directory to sandbox
		"TEMP=" + taskIOPath,
		"TMP=" + taskIOPath,
	}

	// 10. Set process isolation with compatibility fallback
	if runtime.GOOS != "windows" {
		// Try more permissive process attributes for better compatibility
		cmd.SysProcAttr = &syscall.SysProcAttr{
			Setpgid: false, // Don't force new process group - can cause permission issues
			// Noctty:  true,  // Remove this - can cause ioctl errors in containerized environments
		}

		// Only try to set Setpgid if we're running as a privileged process
		// This avoids the "operation not supported by device" error
		if os.Getuid() == 0 || pe.canCreateProcessGroup() {
			cmd.SysProcAttr.Setpgid = true
			logging.LogInfo("EC: Using process group isolation")
		} else {
			logging.LogInfo("EC: Running without process group isolation (insufficient permissions)")
		}
	}

	// 11. Execute and capture output
	logging.Info(fmt.Sprintf("EC: Running direct Python command (no shell wrapper) for task '%s'", req.TaskID))

	// Debug: Log the exact command being executed
	logging.Info(fmt.Sprintf("EC: Command: %s", pe.pythonInterpreter))
	logging.Info(fmt.Sprintf("EC: Arguments: %v", cmd.Args))
	logging.Info(fmt.Sprintf("EC: Working directory: %s", cmd.Dir))
	logging.Info(fmt.Sprintf("EC: Environment variables: %v", cmd.Env))

	// Capture both stdout and stderr separately
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr

	err = cmd.Run()
	if err != nil {
		stderrOutput := stderr.String()

		// Log user output from stderr if available (this contains user print statements)
		if stderrOutput != "" {
			logging.LogInfo(fmt.Sprintf("EC: Python task '%s' stderr output:\n%s", req.TaskID, stderrOutput))
		}

		if exitErr, ok := err.(*exec.ExitError); ok {
			logging.LogError(fmt.Sprintf("EC: Python task failed with exit code %d. Stderr: %s",
				exitErr.ExitCode(), stderrOutput))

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

	// Log user output from stderr even on success (this contains user print statements)
	stderrOutput := stderr.String()
	if stderrOutput != "" {
		logging.LogInfo(fmt.Sprintf("EC: Python task '%s' completed with user output:\n%s", req.TaskID, stderrOutput))
	}

	// 11. Parse output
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
	// Try a quick test to see if we can create a process group
	// This is a lightweight check that doesn't actually fork
	ctx, cancel := context.WithTimeout(context.Background(), 1*time.Second)
	defer cancel()

	// Test with a simple command that should work everywhere
	testCmd := exec.CommandContext(ctx, "echo", "test")
	testCmd.SysProcAttr = &syscall.SysProcAttr{
		Setpgid: true,
		// Noctty:  true,  // Remove this to avoid ioctl errors in containerized environments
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

// validatePythonInterpreter checks if the Python interpreter exists and is executable
func (pe *PythonExecutor) validatePythonInterpreter() error {
	_, err := exec.LookPath(pe.pythonInterpreter)
	if err != nil {
		return fmt.Errorf("python interpreter '%s' not found or not executable: %w", pe.pythonInterpreter, err)
	}
	return nil
}
