package executor

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"syscall"
	"time"

	"blitzorch/internal/logging"
)

// WorkerStatus represents the current status of a worker
type WorkerStatus int

const (
	WorkerStatusIdle WorkerStatus = iota
	WorkerStatusBusy
	WorkerStatusFailed
	WorkerStatusDead
	WorkerStatusStarting
)

func (s WorkerStatus) String() string {
	switch s {
	case WorkerStatusIdle:
		return "IDLE"
	case WorkerStatusBusy:
		return "BUSY"
	case WorkerStatusFailed:
		return "FAILED"
	case WorkerStatusDead:
		return "DEAD"
	case WorkerStatusStarting:
		return "STARTING"
	default:
		return "UNKNOWN"
	}
}

// TaskRequest represents a task to be executed by a worker
type TaskRequest struct {
	TaskID         string                 `json:"task_id"`
	InstanceID     string                 `json:"instance_id"`
	UserCode       string                 `json:"user_code"`
	FunctionName   string                 `json:"function_name"`
	Inputs         map[string]interface{} `json:"inputs"`
	IOPath         string                 `json:"io_path"`
	TimeoutSeconds int                    `json:"timeout_seconds"`
	Type           string                 `json:"type"`
}

// TaskResult represents the result of a task execution
type TaskResult struct {
	TaskID          string      `json:"task_id"`
	InstanceID      string      `json:"instance_id"`
	Status          string      `json:"status"`
	Output          interface{} `json:"output,omitempty"`
	Error           interface{} `json:"error,omitempty"`
	Stdout          string      `json:"stdout,omitempty"`
	Stderr          string      `json:"stderr,omitempty"`
	ExecutionTimeMS int         `json:"execution_time_ms"`
	Type            string      `json:"type,omitempty"`
}

// WorkerMessage represents a message from the worker
type WorkerMessage struct {
	Type      string      `json:"type"`
	WorkerID  string      `json:"worker_id,omitempty"`
	Status    string      `json:"status,omitempty"`
	Timestamp float64     `json:"timestamp,omitempty"`
	TaskID    string      `json:"task_id,omitempty"`
	Output    interface{} `json:"output,omitempty"`
	Error     interface{} `json:"error,omitempty"`
}

// PythonWorker represents a single Python worker process
type PythonWorker struct {
	id                string
	pythonInterpreter string
	runnerScriptPath  string

	// Process management
	process *exec.Cmd
	stdin   io.WriteCloser
	stdout  *bufio.Scanner
	stderr  *bufio.Scanner

	// State management
	status      WorkerStatus
	currentTask *TaskRequest

	// Synchronization
	mu            sync.RWMutex
	resultChan    chan *TaskResult
	healthChan    chan bool
	processExited chan struct{}

	// Configuration
	healthTimeout time.Duration
}

// NewPythonWorker creates a new Python worker
func NewPythonWorker(id, pythonInterpreter, allowedBaseIOPath string, maxRestarts int) *PythonWorker {
	// Find the worker runner script
	_, currentFile, _, _ := runtime.Caller(0)

	// Check common locations for worker_runner.py
	locations := []string{
		filepath.Join(filepath.Dir(currentFile), "worker_runner.py"),      // Local dev (build time path matches)
		"/app/server/internal/executor/worker_runner.py",                  // Docker default
		"./server/internal/executor/worker_runner.py",                     // Relative from CWD
		filepath.Join(os.Getenv("PYTHON_RUNNER_DIR"), "worker_runner.py"), // Env var override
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
		runnerScriptPath = filepath.Join(filepath.Dir(currentFile), "worker_runner.py")
	}

	return &PythonWorker{
		id:                id,
		pythonInterpreter: pythonInterpreter,
		runnerScriptPath:  runnerScriptPath,
		status:            WorkerStatusStarting,
		healthTimeout:     10 * time.Second,
		resultChan:        make(chan *TaskResult, 1),
		healthChan:        make(chan bool, 1),
	}
}

// Start initializes and starts the worker process
func (w *PythonWorker) Start() error {
	w.mu.Lock()
	defer w.mu.Unlock()

	w.processExited = make(chan struct{})

	if w.status != WorkerStatusStarting && w.status != WorkerStatusDead && w.status != WorkerStatusFailed {
		return fmt.Errorf("worker %s is not in a startable state: %s", w.id, w.status)
	}

	// logging.LogWorkerStatus("Starting Python worker %s", w.id)

	// Verify runner script exists
	if _, err := os.Stat(w.runnerScriptPath); os.IsNotExist(err) {
		return fmt.Errorf("worker runner script not found at %s", w.runnerScriptPath)
	}

	// Create command
	w.process = exec.Command(w.pythonInterpreter, w.runnerScriptPath)

	// Set environment with Docker-aware PYTHONPATH
	env := append(os.Environ(),
		fmt.Sprintf("WORKER_ID=%s", w.id),
		"PYTHONUNBUFFERED=1",
	)

	// Add Docker-specific PYTHONPATH if running in Docker
	if pythonPath := w.getDockerAwarePythonPath(); pythonPath != "" {
		env = append(env, fmt.Sprintf("PYTHONPATH=%s", pythonPath))
		logging.Info(fmt.Sprintf("Worker %s detected Docker environment, setting PYTHONPATH=%s", w.id, pythonPath))
	} else {
		logging.Info(fmt.Sprintf("Worker %s running in non-Docker environment, using default PYTHONPATH", w.id))
	}

	w.process.Env = env

	// Set up stdin/stdout/stderr pipes
	stdin, err := w.process.StdinPipe()
	if err != nil {
		return fmt.Errorf("failed to create stdin pipe: %w", err)
	}
	w.stdin = stdin

	stdout, err := w.process.StdoutPipe()
	if err != nil {
		return fmt.Errorf("failed to create stdout pipe: %w", err)
	}
	w.stdout = bufio.NewScanner(stdout)
	// Use a custom split function that can handle arbitrarily large lines
	w.stdout.Split(w.scanLargeLines)
	// Set a reasonable initial buffer size (1MB) and max size (100MB)
	// The scanner will grow dynamically as needed
	const initialBufSize = 1024 * 1024   // 1MB
	const maxBufSize = 100 * 1024 * 1024 // 100MB
	buf := make([]byte, initialBufSize)
	w.stdout.Buffer(buf, maxBufSize)

	stderr, err := w.process.StderrPipe()
	if err != nil {
		return fmt.Errorf("failed to create stderr pipe: %w", err)
	}
	w.stderr = bufio.NewScanner(stderr)
	// Also use custom split function for stderr
	w.stderr.Split(w.scanLargeLines)
	// Set same buffer configuration for stderr
	stderrBuf := make([]byte, initialBufSize)
	w.stderr.Buffer(stderrBuf, maxBufSize)

	// Process isolation (similar to original executor)
	if runtime.GOOS != "windows" && runtime.GOOS != "darwin" {
		w.process.SysProcAttr = &syscall.SysProcAttr{
			Setpgid: true,
		}
	}

	// Start process
	if err := w.process.Start(); err != nil {
		return fmt.Errorf("failed to start worker process: %w", err)
	}

	w.status = WorkerStatusIdle

	// Start goroutines for handling communication
	go w.handleStdout()
	go w.handleStderr()
	go w.monitorProcess()

	// logging.LogWorkerStatus("Python worker %s started successfully (PID: %d)", w.id, w.process.Process.Pid)

	// Log Python environment information for debugging
	logging.Info(fmt.Sprintf("Worker %s started successfully (PID: %d)", w.id, w.process.Process.Pid))

	return nil
}

// Stop gracefully stops the worker
func (w *PythonWorker) Stop() error {
	w.mu.Lock()
	defer w.mu.Unlock()

	if w.status == WorkerStatusDead {
		return nil
	}

	// logging.LogWorkerStatus("Stopping Python worker %s", w.id)

	// Send shutdown signal to worker
	shutdownMsg := TaskRequest{
		Type: "SHUTDOWN",
	}

	if err := w.sendMessage(shutdownMsg); err != nil {
		logging.LogError("Failed to send shutdown message to worker %s: %v", w.id, err)
	}

	// Give worker time to gracefully shutdown
	select {
	case <-w.processExited:
		// logging.LogWorkerStatus("Worker %s shut down gracefully", w.id)
	case <-time.After(5 * time.Second):
		logging.LogError("Worker %s did not shut down gracefully, killing process", w.id)
		if w.process != nil && w.process.Process != nil {
			if runtime.GOOS != "windows" && w.process.SysProcAttr != nil && w.process.SysProcAttr.Setpgid {
				// Kill process group
				syscall.Kill(-w.process.Process.Pid, syscall.SIGKILL)
			} else {
				w.process.Process.Kill()
			}
		}
	}

	w.status = WorkerStatusDead
	return nil
}

// ExecuteTask sends a task to the worker and waits for the result
func (w *PythonWorker) ExecuteTask(ctx context.Context, task *TaskRequest) (*TaskResult, error) {
	w.mu.Lock()
	if w.status != WorkerStatusIdle {
		w.mu.Unlock()
		logging.LogError("Worker %s is not available for task %s (status: %s)", w.id, task.TaskID, w.status)
		return nil, fmt.Errorf("worker %s is not available (status: %s)", w.id, w.status)
	}
	w.status = WorkerStatusBusy
	w.currentTask = task
	w.mu.Unlock()

	defer func() {
		w.mu.Lock()
		w.status = WorkerStatusIdle
		w.currentTask = nil
		w.mu.Unlock()
	}()

	logging.Info(fmt.Sprintf("Worker %s executing task %s (function: %s)", w.id, task.TaskID, task.FunctionName))

	// Send task to worker
	task.Type = "TASK"
	if err := w.sendMessage(*task); err != nil {
		logging.LogError("Worker %s failed to send task %s to Python process: %v", w.id, task.TaskID, err)
		return nil, fmt.Errorf("failed to send task to worker: %w", err)
	}

	logging.Info(fmt.Sprintf("Worker %s sent task %s to Python process, waiting for result...", w.id, task.TaskID))

	// Wait for result (no artificial timeout - only wait for actual result or context cancellation)
	select {
	case result := <-w.resultChan:
		if result.TaskID == task.TaskID {
			logging.Info(fmt.Sprintf("Worker %s completed task %s in %dms (status: %s)", w.id, task.TaskID, result.ExecutionTimeMS, result.Status))
			return result, nil
		}
		logging.LogError("Worker %s received result for wrong task (expected %s, got %s)", w.id, task.TaskID, result.TaskID)
		return nil, fmt.Errorf("received result for wrong task (expected %s, got %s)", task.TaskID, result.TaskID)
	case <-ctx.Done():
		logging.LogError("Worker %s task %s cancelled or timed out: %v", w.id, task.TaskID, ctx.Err())
		return nil, ctx.Err()
	}
}

// IsHealthy checks if the worker is healthy by sending a ping
func (w *PythonWorker) IsHealthy() bool {
	w.mu.RLock()
	if w.status == WorkerStatusDead || w.status == WorkerStatusFailed {
		w.mu.RUnlock()
		return false
	}
	w.mu.RUnlock()

	// Send ping
	pingMsg := TaskRequest{
		Type: "PING",
	}

	if err := w.sendMessage(pingMsg); err != nil {
		logging.LogError(fmt.Sprintf("Failed to send ping to worker %s: %v", w.id, err))
		return false
	}

	// Wait for pong with timeout
	select {
	case healthy := <-w.healthChan:
		return healthy
	case <-time.After(w.healthTimeout):
		logging.LogError(fmt.Sprintf("Worker %s health check timed out", w.id))
		return false
	}
}

// GetStatus returns the current status of the worker
func (w *PythonWorker) GetStatus() WorkerStatus {
	w.mu.RLock()
	defer w.mu.RUnlock()
	return w.status
}

// GetID returns the worker ID
func (w *PythonWorker) GetID() string {
	return w.id
}

// getDockerAwarePythonPath detects if running in Docker and returns appropriate PYTHONPATH
func (w *PythonWorker) getDockerAwarePythonPath() string {
	// Check if we're running in Docker mode
	if w.isRunningInDocker() {
		// Ask Python directly where its packages are
		pythonPaths := w.getPythonSitePaths()

		// Add existing PYTHONPATH if set
		if existingPythonPath := os.Getenv("PYTHONPATH"); existingPythonPath != "" {
			pythonPaths = append([]string{existingPythonPath}, pythonPaths...)
		}

		// Add our app directory if it exists
		if _, err := os.Stat("/app/python_execution_plane"); err == nil {
			pythonPaths = append(pythonPaths, "/app/python_execution_plane")
		}

		finalPath := strings.Join(pythonPaths, ":")
		logging.Info(fmt.Sprintf("Worker %s Docker mode PYTHONPATH: %s", w.id, finalPath))
		return finalPath
	}

	// Not in Docker mode, use default PYTHONPATH
	return ""
}

// isRunningInDocker detects if the process is running inside a Docker container
func (w *PythonWorker) isRunningInDocker() bool {
	// Check for DOCKER_MODE environment variable
	dockerMode := strings.ToLower(os.Getenv("DOCKER_MODE"))
	return dockerMode == "true" || dockerMode == "1"
}

// getPythonSitePaths asks Python where its packages are installed
func (w *PythonWorker) getPythonSitePaths() []string {
	// Ask Python for all its search paths including user site-packages
	cmd := exec.Command(w.pythonInterpreter, "-c",
		"import sys; import site; print('\\n'.join(sys.path + site.getsitepackages() + [site.getusersitepackages()]))")

	output, err := cmd.Output()
	if err != nil {
		logging.LogError("Worker %s failed to get Python paths: %v", w.id, err)
		return []string{} // Return empty slice, not nil
	}

	lines := strings.Split(strings.TrimSpace(string(output)), "\n")
	var validPaths []string

	for _, line := range lines {
		line = strings.TrimSpace(line)
		if line != "" && line != "." {
			// Verify the path exists and is a directory
			if stat, err := os.Stat(line); err == nil && stat.IsDir() {
				validPaths = append(validPaths, line)
			}
		}
	}

	logging.Info(fmt.Sprintf("Worker %s found %d valid Python paths", w.id, len(validPaths)))
	return validPaths
}

// sendMessage sends a JSON message to the worker's stdin
func (w *PythonWorker) sendMessage(msg interface{}) error {
	if w.stdin == nil {
		return fmt.Errorf("worker stdin not available")
	}

	jsonData, err := json.Marshal(msg)
	if err != nil {
		return fmt.Errorf("failed to marshal message: %w", err)
	}

	_, err = w.stdin.Write(append(jsonData, '\n'))
	if err != nil {
		return fmt.Errorf("failed to write to stdin: %w", err)
	}

	return nil
}

// handleStdout processes messages from the worker's stdout
func (w *PythonWorker) handleStdout() {
	defer func() {
		if r := recover(); r != nil {
			logging.LogError(fmt.Sprintf("Worker %s stdout handler panicked: %v", w.id, r))
		}
	}()

	for w.stdout.Scan() {
		line := strings.TrimSpace(w.stdout.Text())
		if line == "" {
			continue
		}

		// Log line length for debugging large outputs
		if len(line) > 1024*1024 { // Log if line is larger than 1MB
			logging.Info(fmt.Sprintf("Worker %s received large output line: %d bytes", w.id, len(line)))
		}

		var msg WorkerMessage
		if err := json.Unmarshal([]byte(line), &msg); err != nil {
			// This is likely user code output (e.g., print statements), not a worker message
			// Truncate very long user output for logging to avoid log spam
			logLine := line
			if len(logLine) > 1000 {
				logLine = logLine[:1000] + "... [truncated]"
			}
			logging.LogPythonOutput("Worker %s user output: %s", w.id, logLine)
			continue
		}

		w.handleWorkerMessage(&msg)
	}

	if err := w.stdout.Err(); err != nil {
		// Suppress "file already closed" errors that happen during shutdown
		if strings.Contains(err.Error(), "file already closed") || strings.Contains(err.Error(), "bad file descriptor") {
			return
		}

		// Provide more context about the error
		if strings.Contains(err.Error(), "token too long") {
			logging.LogError("Worker %s stdout scanner error: %v (Note: This usually indicates output exceeding buffer size. Buffer has been increased to 10MB)", w.id, err)
		} else {
			logging.LogError("Worker %s stdout scanner error: %v", w.id, err)
		}
	}
}

// handleStderr processes error output from the worker
func (w *PythonWorker) handleStderr() {
	defer func() {
		if r := recover(); r != nil {
			logging.LogError("Worker %s stderr handler panicked: %v", w.id, r)
		}
	}()

	for w.stderr.Scan() {
		line := w.stderr.Text()
		logging.LogPythonOutput("Worker %s: %s", w.id, line)
	}
}

// handleWorkerMessage processes different types of messages from the worker
func (w *PythonWorker) handleWorkerMessage(msg *WorkerMessage) {
	logging.Info(fmt.Sprintf("Worker %s received message type: %s for task: %s", w.id, msg.Type, msg.TaskID))

	switch msg.Type {
	case "STARTUP":
		// logging.LogWorkerStatus("Worker %s started and ready", w.id)

	case "PONG":
		// Health check response
		// logging.LogWorkerStatus("Worker %s health check passed", w.id)
		select {
		case w.healthChan <- true:
		default:
			// Channel full, ignore
		}

	case "SUCCESS", "ERROR":
		// Task result
		result := &TaskResult{
			TaskID:          msg.TaskID,
			Status:          strings.ToUpper(msg.Type),
			Output:          msg.Output,
			Error:           msg.Error,
			ExecutionTimeMS: 0, // Will be filled from the actual message
		}

		// Parse full result from the message
		if fullResult, ok := msg.Output.(*TaskResult); ok {
			result = fullResult
		} else {
			// Convert message to result format
			msgBytes, _ := json.Marshal(msg)
			json.Unmarshal(msgBytes, result)
		}

		// logging.LogWorkerStatus("Worker %s received %s result for task %s", w.id, strings.ToUpper(msg.Type), result.TaskID)

		select {
		case w.resultChan <- result:
		default:
			logging.LogError("Worker %s result channel full, dropping result for task %s", w.id, result.TaskID)
		}

	case "SHUTDOWN_ACK":
		// logging.LogWorkerStatus("Worker %s acknowledged shutdown", w.id)

	case "WORKER_EXIT":
		// logging.LogWorkerStatus("Worker %s exited", w.id)
		w.mu.Lock()
		w.status = WorkerStatusDead
		w.mu.Unlock()

	default:
		// Try to parse as task result
		var result TaskResult
		msgBytes, _ := json.Marshal(msg)
		if err := json.Unmarshal(msgBytes, &result); err == nil && result.TaskID != "" {
			logging.LogWorkerStatus("Worker %s parsed unknown message as task result for task %s", w.id, result.TaskID)
			select {
			case w.resultChan <- &result:
			default:
				logging.LogError("Worker %s result channel full, dropping result for task %s", w.id, result.TaskID)
			}
		} else {
			logging.LogError("Worker %s sent unknown message type: %s (raw: %+v)", w.id, msg.Type, msg)
		}
	}
}

// scanLargeLines is a custom split function for bufio.Scanner that can handle arbitrarily large lines
// It dynamically grows the buffer as needed to accommodate large outputs
func (w *PythonWorker) scanLargeLines(data []byte, atEOF bool) (advance int, token []byte, err error) {
	if atEOF && len(data) == 0 {
		return 0, nil, nil
	}

	// Look for newline
	if i := bytes.IndexByte(data, '\n'); i >= 0 {
		// We have a full newline-terminated line
		return i + 1, data[0:i], nil
	}

	// If we're at EOF, return what we have
	if atEOF {
		return len(data), data, nil
	}

	// Request more data - this will cause the scanner to grow its buffer
	return 0, nil, nil
}

// monitorProcess monitors the worker process and updates status
func (w *PythonWorker) monitorProcess() {
	defer func() {
		if r := recover(); r != nil {
			logging.LogError(fmt.Sprintf("Worker %s process monitor panicked: %v", w.id, r))
		}
	}()

	if w.process == nil {
		return
	}

	// Wait for process to finish
	err := w.process.Wait()

	// Signal that the process has exited (unblocks Stop())
	if w.processExited != nil {
		close(w.processExited)
	}

	w.mu.Lock()
	defer w.mu.Unlock()

	// If properly shut down by Stop(), status might already be dead, or we shouldn't overwrite if we don't care.
	// But usually we want to know if it failed.
	if w.status == WorkerStatusDead {
		return
	}

	if err != nil {
		logging.LogError(fmt.Sprintf("Worker %s process exited with error: %v", w.id, err))
		w.status = WorkerStatusFailed
	} else {
		logging.Info(fmt.Sprintf("Worker %s process exited normally", w.id))
		w.status = WorkerStatusDead
	}
}
