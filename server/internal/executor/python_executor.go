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

const (
	defaultMaxMemoryMB   = 512
	defaultMaxCPUSeconds = 300
	defaultTimeout       = 5 * time.Minute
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
func NewPythonExecutor(pythonInterpreter, allowedBaseIOPath string, timeout time.Duration) *PythonExecutor {
	if pythonInterpreter == "" {
		pythonInterpreter = "python3"
	}

	absBaseIOPath, err := filepath.Abs(allowedBaseIOPath)
	if err != nil {
		logging.LogError(fmt.Sprintf("Failed to get absolute path: %v", err))
		absBaseIOPath = allowedBaseIOPath
	}

	_, currentFile, _, _ := runtime.Caller(0)

	// Check common locations for runner.py
	locations := []string{
		filepath.Join(filepath.Dir(currentFile), "runner.py"),      // Local dev (build time path matches)
		"/app/server/internal/executor/runner.py",                  // Docker default
		"./server/internal/executor/runner.py",                     // Relative from CWD
		filepath.Join(os.Getenv("PYTHON_RUNNER_DIR"), "runner.py"), // Env var override
	}

	var runnerScriptPath string
	for _, loc := range locations {
		if loc == "" {
			continue
		}
		if _, err := os.Stat(loc); err == nil {
			runnerScriptPath = loc
			break
		}
	}

	if runnerScriptPath == "" {
		runnerScriptPath = filepath.Join(filepath.Dir(currentFile), "runner.py")
	}

	executor := &PythonExecutor{
		pythonInterpreter: pythonInterpreter,
		allowedBaseIOPath: absBaseIOPath,
		runnerScriptPath:  runnerScriptPath,
		defaultTimeout:    timeout,
		maxMemoryMB:       defaultMaxMemoryMB,
		maxCPUSeconds:     defaultMaxCPUSeconds,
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

// ExecuteWithWorkerPool executes a Python node using the worker pool
func (pe *PythonExecutor) ExecuteWithWorkerPool(ctx context.Context, req *models.NodeExecutionRequest) (interface{}, error, models.NodeInstanceStatus) {
	// Enforce worker pool usage
	if !pe.useWorkerPool || pe.workerPool == nil || !pe.workerPool.IsRunning() {
		return nil, fmt.Errorf("python execution requires worker pool, but it is not available"), models.NodeStatusFailed
	}

	taskIOPath := filepath.Join(pe.allowedBaseIOPath, req.UserID, req.WorkflowID, req.NodeID)
	// We only create the directory here as the worker might need it,
	// depending on how the worker is implemented.
	// Assuming worker handles file creation if it writes to IOPath.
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

// ExecuteDirectly executes a Python node directly (without worker pool)
func (pe *PythonExecutor) ExecuteDirectly(ctx context.Context, req *models.NodeExecutionRequest) (interface{}, error, models.NodeInstanceStatus) {
	if _, err := exec.LookPath(pe.pythonInterpreter); err != nil {
		return nil, fmt.Errorf("python not found: %w", err), models.NodeStatusFailed
	}
	if _, err := os.Stat(pe.runnerScriptPath); os.IsNotExist(err) {
		return nil, fmt.Errorf("runner.py not found"), models.NodeStatusFailed
	}

	// 1. Prepare Environment
	taskIOPath, userCodeFile, inputsJSON, err := pe.prepareExecutionEnvironment(req)
	if err != nil {
		return nil, err, models.NodeStatusFailed
	}
	defer os.Remove(userCodeFile)

	// 2. Build and Run Command
	stdout, stderr, err := pe.runPythonCommand(ctx, taskIOPath, userCodeFile, inputsJSON, req.FunctionName)
	if err != nil {
		// Checks/Handling for timeouts vs execution failures is done inside runPythonCommand or here
		// but checking context context first is safer.
		if ctx.Err() == context.DeadlineExceeded {
			return nil, fmt.Errorf("timeout after %v", pe.defaultTimeout), models.NodeStatusTimeout
		}
		return nil, fmt.Errorf("execution failed: %s (stderr: %s)", err, stderr), models.NodeStatusFailed
	}

	// 3. Parse Output
	return pe.parseExecutionOutput(stdout)
}

// prepareExecutionEnvironment sets up directories and files needed for execution
func (pe *PythonExecutor) prepareExecutionEnvironment(req *models.NodeExecutionRequest) (string, string, []byte, error) {
	taskIOPath := filepath.Join(pe.allowedBaseIOPath, req.UserID, req.WorkflowID, req.NodeID)
	if err := os.MkdirAll(taskIOPath, 0755); err != nil {
		return "", "", nil, fmt.Errorf("failed to create I/O directory: %w", err)
	}

	userCodeFile := filepath.Join(taskIOPath, "user_code.py")
	if err := os.WriteFile(userCodeFile, []byte(req.PythonCode), 0644); err != nil {
		return "", "", nil, fmt.Errorf("failed to write user code: %w", err)
	}

	inputsJSON, err := json.Marshal(req.ResolvedInputs)
	if err != nil {
		return "", "", nil, fmt.Errorf("failed to marshal inputs: %w", err)
	}

	return taskIOPath, userCodeFile, inputsJSON, nil
}

// runPythonCommand constructs and executes the python command
func (pe *PythonExecutor) runPythonCommand(ctx context.Context, dir, codeFile string, inputs []byte, funcName string) (string, string, error) {
	timeout := pe.defaultTimeout
	if timeout <= 0 {
		timeout = defaultTimeout
	}

	cmdCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	cmd := exec.CommandContext(cmdCtx, pe.pythonInterpreter,
		pe.runnerScriptPath,
		codeFile,
		funcName,
		string(inputs),
		dir,
	)

	cmd.Dir = dir
	cmd.Env = os.Environ()
	cmd.Env = append(cmd.Env,
		"PYTHONPATH="+dir,
		"PYTHONUNBUFFERED=1",
		"HOME="+dir,
		"TMPDIR="+dir,
	)

	if runtime.GOOS != "windows" {
		cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: false}
	}

	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr

	err := cmd.Run()
	return stdout.String(), stderr.String(), err
}

// parseExecutionOutput extracts the last JSON object from stdout
func (pe *PythonExecutor) parseExecutionOutput(stdoutRaw string) (interface{}, error, models.NodeInstanceStatus) {
	output := strings.TrimSpace(stdoutRaw)
	if output == "" {
		return make(map[string]interface{}), nil, models.NodeStatusCompleted
	}

	lines := strings.Split(output, "\n")
	var jsonLine string
	// Look for the last line that looks like a JSON object
	for i := len(lines) - 1; i >= 0; i-- {
		line := strings.TrimSpace(lines[i])
		if strings.HasPrefix(line, "{") && strings.HasSuffix(line, "}") {
			jsonLine = line
			break
		}
	}

	if jsonLine == "" {
		return nil, fmt.Errorf("no JSON output found in stdout"), models.NodeStatusFailed
	}

	var result map[string]interface{}
	if err := json.Unmarshal([]byte(jsonLine), &result); err != nil {
		return nil, fmt.Errorf("failed to parse JSON output: %w", err), models.NodeStatusFailed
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
