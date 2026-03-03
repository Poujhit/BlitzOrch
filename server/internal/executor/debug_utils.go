package executor

// import (
// 	"fmt"
// 	"os"
// 	"os/exec"
// 	"path/filepath"
// 	"runtime"
// 	"strings"
// 	"time"

// 	"blitzorch/internal/logging"
// )

// // DebugWorkerProcesses helps debug worker processes and their status
// func DebugWorkerProcesses() {
// 	logging.LogInfo("=== WORKER PROCESS DEBUG INFO ===")

// 	// Show current processes related to python
// 	if runtime.GOOS != "windows" {
// 		cmd := exec.Command("ps", "aux")
// 		output, err := cmd.Output()
// 		if err != nil {
// 			logging.LogError("Failed to run ps command: %v", err)
// 		} else {
// 			lines := strings.Split(string(output), "\n")
// 			logging.LogInfo("Python processes:")
// 			for _, line := range lines {
// 				if strings.Contains(line, "python") || strings.Contains(line, "worker_runner.py") {
// 					logging.LogInfo("  %s", line)
// 				}
// 			}
// 		}
// 	}

// 	logging.LogInfo("=== END WORKER PROCESS DEBUG ===")
// }

// // LogWorkerPoolStatus logs detailed status of a worker pool
// func LogWorkerPoolStatus(pool *PythonWorkerPool) {
// 	if pool == nil {
// 		logging.LogError("Worker pool is nil")
// 		return
// 	}

// 	stats := pool.GetStats()
// 	logging.LogInfo("=== WORKER POOL STATUS ===")
// 	logging.LogInfo("Total Workers: %d", stats.TotalWorkers)
// 	logging.LogInfo("Idle Workers: %d", stats.IdleWorkers)
// 	logging.LogInfo("Busy Workers: %d", stats.BusyWorkers)
// 	logging.LogInfo("Tasks Executed: %d", stats.TasksExecuted)
// 	logging.LogInfo("Tasks Succeeded: %d", stats.TasksSucceeded)
// 	logging.LogInfo("Tasks Failed: %d", stats.TasksFailed)
// 	logging.LogInfo("Pool Running: %t", pool.IsRunning())

// 	// Log individual worker status
// 	pool.mu.RLock()
// 	for i, worker := range pool.workers {
// 		status := worker.GetStatus()
// 		logging.LogInfo("Worker[%d] %s: %s", i, worker.GetID(), status)
// 	}
// 	pool.mu.RUnlock()

// 	logging.LogInfo("=== END WORKER POOL STATUS ===")
// }

// // TestWorkerPoolConnectivity tests if workers are responsive
// func TestWorkerPoolConnectivity(pool *PythonWorkerPool) {
// 	if pool == nil {
// 		logging.LogError("Worker pool is nil")
// 		return
// 	}

// 	logging.LogInfo("=== TESTING WORKER CONNECTIVITY ===")

// 	pool.mu.RLock()
// 	workers := make([]*PythonWorker, len(pool.workers))
// 	copy(workers, pool.workers)
// 	pool.mu.RUnlock()

// 	for i, worker := range workers {
// 		logging.LogInfo("Testing worker[%d] %s...", i, worker.GetID())
// 		start := time.Now()
// 		healthy := worker.IsHealthy()
// 		duration := time.Since(start)

// 		if healthy {
// 			logging.LogInfo("Worker[%d] %s: HEALTHY (responded in %v)", i, worker.GetID(), duration)
// 		} else {
// 			logging.LogError("Worker[%d] %s: UNHEALTHY (took %v)", i, worker.GetID(), duration)
// 		}
// 	}

// 	logging.LogInfo("=== END WORKER CONNECTIVITY TEST ===")
// }

// // LogTaskExecution provides detailed logging for task execution
// func LogTaskExecution(taskID, functionName string, inputs interface{}) {
// 	logging.LogInfo("=== TASK EXECUTION START ===")
// 	logging.LogInfo("Task ID: %s", taskID)
// 	logging.LogInfo("Function: %s", functionName)
// 	logging.LogInfo("Inputs: %+v", inputs)
// 	logging.LogInfo("Timestamp: %s", time.Now().Format(time.RFC3339))
// 	logging.LogInfo("=== TASK EXECUTION LOGGED ===")
// }

// // CheckWorkerRunnerScript verifies the worker runner script exists and is readable
// func CheckWorkerRunnerScript() error {
// 	_, currentFile, _, _ := runtime.Caller(0)
// 	// Check common locations
// 	locations := []string{
// 		fmt.Sprintf("%s/worker_runner.py", filepath.Dir(currentFile)),     // Local dev (build time path matches)
// 		"/app/server/internal/executor/worker_runner.py",                  // Docker default
// 		"./server/internal/executor/worker_runner.py",                     // Relative from CWD
// 		filepath.Join(os.Getenv("PYTHON_RUNNER_DIR"), "worker_runner.py"), // Env var override
// 	}

// 	var scriptPath string
// 	for _, loc := range locations {
// 		if loc == "" {
// 			continue
// 		}
// 		if _, err := os.Stat(loc); err == nil {
// 			scriptPath = loc
// 			break
// 		}
// 	}

// 	if scriptPath == "" {
// 		// Default to the runtime caller dir if nothing found, to show the error there
// 		scriptPath = fmt.Sprintf("%s/worker_runner.py", filepath.Dir(currentFile))
// 	}

// 	logging.LogInfo("Checking worker runner script at: %s", scriptPath)

// 	if _, err := os.Stat(scriptPath); os.IsNotExist(err) {
// 		logging.LogError("Worker runner script not found at: %s", scriptPath)
// 		return fmt.Errorf("worker runner script not found at %s", scriptPath)
// 	}

// 	// Check if file is readable
// 	file, err := os.Open(scriptPath)
// 	if err != nil {
// 		logging.LogError("Cannot read worker runner script: %v", err)
// 		return fmt.Errorf("cannot read worker runner script: %w", err)
// 	}
// 	file.Close()

// 	logging.LogInfo("Worker runner script found and readable")
// 	return nil
// }
