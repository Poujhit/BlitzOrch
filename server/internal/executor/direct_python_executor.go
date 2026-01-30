package executor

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

	"blitzorch/internal/logging"
	"blitzorch/internal/models"
)

// PythonExecutor handles Python execution via worker pool or direct subprocess
type PythonExecutor struct {
	workerPool        *PythonWorkerPool
	allowedBaseIOPath string
	runnerScriptPath  string
	defaultTimeout    time.Duration
	pythonInterpreter string
	maxMemoryMB       int64
	maxCPUSeconds     int64
	useWorkerPool     bool
}

// NewPythonExecutor creates a new Python executor with worker pool support
func NewPythonExecutor(pythonInterpreter, allowedBaseIOPath string, defaultTimeout time.Duration) *PythonExecutor {
	if pythonInterpreter == "" {
		pythonInterpreter = "python3"
	}

	absBaseIOPath, err := filepath.Abs(allowedBaseIOPath)
	if err != nil {
		logging.LogError(fmt.Sprintf("Failed to get absolute path: %v", err))
		absBaseIOPath = allowedBaseIOPath
	}

	_, currentFile, _, _ := runtime.Caller(0)
	runnerScriptPath := filepath.Join(filepath.Dir(currentFile), "runner.py")

	executor := &PythonExecutor{
		pythonInterpreter: pythonInterpreter,
		allowedBaseIOPath: absBaseIOPath,
		runnerScriptPath:  runnerScriptPath,
		defaultTimeout:    defaultTimeout,
		maxMemoryMB:       512,
		maxCPUSeconds:     300,
		useWorkerPool:     true,
	}

	// Initialize worker pool
	config := DefaultWorkerPoolConfig()
	config.PythonInterpreter = pythonInterpreter
	config.AllowedBaseIOPath = absBaseIOPath

	executor.workerPool = NewPythonWorkerPool(config)
	if err := executor.workerPool.Start(); err != nil {
		logging.LogError(fmt.Sprintf("Worker pool start failed, using direct execution: %v", err))
		executor.useWorkerPool = false
		executor.workerPool = nil
	} else {
		logging.Info(fmt.Sprintf("Started worker pool with %d workers", config.WorkerCount))
	}

	return executor
}

// ExecutePythonNode executes a Python node
func (pe *PythonExecutor) ExecutePythonNode(ctx context.Context, req *models.NodeExecutionRequest) (interface{}, error, models.NodeInstanceStatus) {
	logging.Info(fmt.Sprintf("Executing Python node '%s' (pool: %t)", req.NodeID, pe.useWorkerPool))

	// Try worker pool first
	if pe.useWorkerPool && pe.workerPool != nil && pe.workerPool.IsRunning() {
		result, err, status := pe.executeWithWorkerPool(ctx, req)
		if err == nil {
			return result, nil, status
		}
		logging.LogError(fmt.Sprintf("Worker pool failed for '%s': %v, using direct", req.NodeID, err))
	}

	return pe.executeDirectly(ctx, req)
}

func (pe *PythonExecutor) executeWithWorkerPool(ctx context.Context, req *models.NodeExecutionRequest) (interface{}, error, models.NodeInstanceStatus) {
	taskIOPath := filepath.Join(pe.allowedBaseIOPath, req.UserID, req.WorkflowID, req.NodeID)
	if err := os.MkdirAll(taskIOPath, 0755); err != nil {
		return nil, fmt.Errorf("failed to create I/O directory: %w", err), models.NodeStatusFailed
	}

	workerTask := &TaskRequest{
		TaskID:         req.NodeID,
		InstanceID:     req.InstanceID,
		UserCode:       req.PythonCode,
		FunctionName:   req.FunctionName,
		Inputs:         req.ResolvedInputs,
		IOPath:         taskIOPath,
		TimeoutSeconds: int(pe.defaultTimeout.Seconds()),
		Type:           "python",
	}

	result, err := pe.workerPool.ExecuteTask(ctx, workerTask)
	if err != nil {
		if ctx.Err() == context.DeadlineExceeded {
			return nil, err, models.NodeStatusTimeout
		}
		return nil, err, models.NodeStatusFailed
	}

	if result.Status == "SUCCESS" {
		return result.Output, nil, models.NodeStatusCompleted
	}
	errMsg := "execution failed"
	if e, ok := result.Error.(string); ok {
		errMsg = e
	}
	return nil, fmt.Errorf(errMsg), models.NodeStatusFailed
}

func (pe *PythonExecutor) executeDirectly(ctx context.Context, req *models.NodeExecutionRequest) (interface{}, error, models.NodeInstanceStatus) {
	// Validate interpreter
	if _, err := exec.LookPath(pe.pythonInterpreter); err != nil {
		return nil, fmt.Errorf("python not found: %w", err), models.NodeStatusFailed
	}

	// Verify runner exists
	if _, err := os.Stat(pe.runnerScriptPath); os.IsNotExist(err) {
		return nil, fmt.Errorf("runner.py not found"), models.NodeStatusFailed
	}

	// Create I/O directory
	taskIOPath := filepath.Join(pe.allowedBaseIOPath, req.UserID, req.WorkflowID, req.NodeID)
	if err := os.MkdirAll(taskIOPath, 0755); err != nil {
		return nil, fmt.Errorf("failed to create I/O directory: %w", err), models.NodeStatusFailed
	}

	// Write user code
	userCodeFile := filepath.Join(taskIOPath, "user_code.py")
	if err := os.WriteFile(userCodeFile, []byte(req.PythonCode), 0644); err != nil {
		return nil, fmt.Errorf("failed to write user code: %w", err), models.NodeStatusFailed
	}
	defer os.Remove(userCodeFile)

	// Marshal inputs
	inputsJSON, err := json.Marshal(req.ResolvedInputs)
	if err != nil {
		return nil, fmt.Errorf("failed to marshal inputs: %w", err), models.NodeStatusFailed
	}

	// Set timeout
	timeout := pe.defaultTimeout
	if timeout <= 0 {
		timeout = 5 * time.Minute
	}

	cmdCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	cmd := exec.CommandContext(cmdCtx, pe.pythonInterpreter,
		pe.runnerScriptPath,
		userCodeFile,
		req.FunctionName,
		string(inputsJSON),
		taskIOPath,
	)

	cmd.Dir = taskIOPath
	cmd.Env = []string{
		"PATH=/usr/bin:/bin:/usr/local/bin",
		"PYTHONPATH=" + taskIOPath,
		"PYTHONUNBUFFERED=1",
		"HOME=" + taskIOPath,
		"TMPDIR=" + taskIOPath,
	}

	if runtime.GOOS != "windows" {
		cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: false}
	}

	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr

	if err := cmd.Run(); err != nil {
		stderrOutput := stderr.String()
		if cmdCtx.Err() == context.DeadlineExceeded {
			return nil, fmt.Errorf("timeout after %v", timeout), models.NodeStatusTimeout
		}
		return nil, fmt.Errorf("execution failed: %s", stderrOutput), models.NodeStatusFailed
	}

	// Parse output
	output := strings.TrimSpace(stdout.String())
	if output == "" {
		return make(map[string]interface{}), nil, models.NodeStatusCompleted
	}

	// Find JSON in output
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
		return nil, fmt.Errorf("no JSON output found"), models.NodeStatusFailed
	}

	var result map[string]interface{}
	if err := json.Unmarshal([]byte(jsonLine), &result); err != nil {
		return nil, fmt.Errorf("failed to parse JSON: %w", err), models.NodeStatusFailed
	}

	if outputData, exists := result["output"]; exists {
		return outputData, nil, models.NodeStatusCompleted
	}
	return result, nil, models.NodeStatusCompleted
}

// Shutdown stops the executor
func (pe *PythonExecutor) Shutdown() error {
	if pe.workerPool != nil {
		return pe.workerPool.Stop()
	}
	return nil
}

// GetWorkerPoolStats returns pool stats
func (pe *PythonExecutor) GetWorkerPoolStats() *PoolStats {
	if pe.workerPool != nil {
		return pe.workerPool.GetStats()
	}
	return nil
}

// IsWorkerPoolEnabled returns if pool is enabled
func (pe *PythonExecutor) IsWorkerPoolEnabled() bool {
	return pe.useWorkerPool && pe.workerPool != nil
}

// GetWorkerPoolConfig returns the current pool config
func (pe *PythonExecutor) GetWorkerPoolConfig() *WorkerPoolConfig {
	if pe.workerPool != nil {
		return pe.workerPool.config
	}
	return nil
}

// TestWorkerPoolConnectivity tests worker pool
func (pe *PythonExecutor) TestWorkerPoolConnectivity() map[string]interface{} {
	if !pe.useWorkerPool || pe.workerPool == nil {
		return map[string]interface{}{"status": "not_available"}
	}
	TestWorkerPoolConnectivity(pe.workerPool)
	return map[string]interface{}{"status": "completed", "stats": pe.workerPool.GetStats()}
}
