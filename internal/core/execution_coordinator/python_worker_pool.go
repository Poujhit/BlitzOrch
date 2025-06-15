package execution_coordinator

import (
	"context"
	"fmt"
	"sync"
	"sync/atomic"

	"BlitzOrch/internal/logging"
)

// WorkerPoolConfig contains configuration for the worker pool
type WorkerPoolConfig struct {
	WorkerCount       int    // Number of workers in the pool
	PythonInterpreter string // Python interpreter path
	AllowedBaseIOPath string // Base I/O path for sandboxing
}

// DefaultWorkerPoolConfig returns a sensible default configuration
func DefaultWorkerPoolConfig() *WorkerPoolConfig {
	return &WorkerPoolConfig{
		WorkerCount:       3,
		PythonInterpreter: "python3",
		AllowedBaseIOPath: "./pep_io_tasks",
	}
}

// PoolStats contains basic statistics about the worker pool
type PoolStats struct {
	TotalWorkers   int   `json:"total_workers"`
	IdleWorkers    int   `json:"idle_workers"`
	BusyWorkers    int   `json:"busy_workers"`
	TasksExecuted  int64 `json:"tasks_executed"`
	TasksSucceeded int64 `json:"tasks_succeeded"`
	TasksFailed    int64 `json:"tasks_failed"`
}

// PythonWorkerPool manages a pool of Python workers
type PythonWorkerPool struct {
	config  *WorkerPoolConfig
	workers []*PythonWorker
	mu      sync.RWMutex
	running bool

	// Simple statistics
	tasksExecuted  int64
	tasksSucceeded int64
	tasksFailed    int64
}

// NewPythonWorkerPool creates a new worker pool
func NewPythonWorkerPool(config *WorkerPoolConfig) *PythonWorkerPool {
	if config == nil {
		config = DefaultWorkerPoolConfig()
	}

	return &PythonWorkerPool{
		config:  config,
		workers: make([]*PythonWorker, 0, config.WorkerCount),
	}
}

// Start initializes and starts the worker pool
func (p *PythonWorkerPool) Start() error {
	p.mu.Lock()
	defer p.mu.Unlock()

	if p.running {
		return fmt.Errorf("worker pool is already running")
	}

	logging.LogWorkerStatus("Starting Python worker pool with %d workers", p.config.WorkerCount)

	// Start workers
	for i := 0; i < p.config.WorkerCount; i++ {
		workerID := fmt.Sprintf("worker-%d", i+1)
		worker := NewPythonWorker(
			workerID,
			p.config.PythonInterpreter,
			p.config.AllowedBaseIOPath,
			3, // max restart attempts
		)

		if err := worker.Start(); err != nil {
			// Clean up any started workers
			for _, w := range p.workers {
				w.Stop()
			}
			return fmt.Errorf("failed to start worker %s: %w", workerID, err)
		}

		p.workers = append(p.workers, worker)
	}

	p.running = true
	logging.LogWorkerStatus("Worker pool started with %d workers", len(p.workers))
	return nil
}

// Stop shuts down the worker pool
func (p *PythonWorkerPool) Stop() error {
	p.mu.Lock()
	defer p.mu.Unlock()

	if !p.running {
		return nil
	}

	logging.LogWorkerStatus("Shutting down Python worker pool")

	// Stop all workers
	for _, worker := range p.workers {
		if err := worker.Stop(); err != nil {
			logging.LogError("Error stopping worker %s: %v", worker.GetID(), err)
		}
	}

	p.running = false
	logging.LogWorkerStatus("Worker pool shut down complete")
	return nil
}

// ExecuteTask executes a task on an available worker
func (p *PythonWorkerPool) ExecuteTask(ctx context.Context, request *TaskRequest) (*TaskResult, error) {
	p.mu.RLock()
	if !p.running {
		p.mu.RUnlock()
		return nil, fmt.Errorf("worker pool is not running")
	}
	p.mu.RUnlock()

	atomic.AddInt64(&p.tasksExecuted, 1)

	// Find an available worker
	worker := p.findAvailableWorker()
	if worker == nil {
		atomic.AddInt64(&p.tasksFailed, 1)
		return nil, fmt.Errorf("no workers available")
	}

	// Execute task
	result, err := worker.ExecuteTask(ctx, request)
	if err != nil {
		atomic.AddInt64(&p.tasksFailed, 1)
		return nil, err
	}

	atomic.AddInt64(&p.tasksSucceeded, 1)
	return result, nil
}

// findAvailableWorker finds the first available worker
func (p *PythonWorkerPool) findAvailableWorker() *PythonWorker {
	p.mu.RLock()
	defer p.mu.RUnlock()

	for _, worker := range p.workers {
		if worker.GetStatus() == WorkerStatusIdle {
			return worker
		}
	}

	// No idle workers, try to restart any failed ones
	for i, worker := range p.workers {
		status := worker.GetStatus()
		if status == WorkerStatusFailed || status == WorkerStatusDead {
			if p.restartWorker(i) {
				return p.workers[i]
			}
		}
	}

	return nil
}

// restartWorker restarts a failed worker
func (p *PythonWorkerPool) restartWorker(index int) bool {
	oldWorker := p.workers[index]
	workerID := fmt.Sprintf("worker-%d-restart", index+1)

	logging.LogWorkerStatus("Restarting failed worker %s as %s", oldWorker.GetID(), workerID)

	// Stop old worker
	oldWorker.Stop()

	// Create new worker
	newWorker := NewPythonWorker(
		workerID,
		p.config.PythonInterpreter,
		p.config.AllowedBaseIOPath,
		3,
	)

	if err := newWorker.Start(); err != nil {
		logging.LogError("Failed to restart worker: %v", err)
		return false
	}

	p.workers[index] = newWorker
	logging.LogWorkerStatus("Successfully restarted worker as %s", workerID)
	return true
}

// GetStats returns current pool statistics
func (p *PythonWorkerPool) GetStats() *PoolStats {
	p.mu.RLock()
	defer p.mu.RUnlock()

	stats := &PoolStats{
		TotalWorkers:   len(p.workers),
		TasksExecuted:  atomic.LoadInt64(&p.tasksExecuted),
		TasksSucceeded: atomic.LoadInt64(&p.tasksSucceeded),
		TasksFailed:    atomic.LoadInt64(&p.tasksFailed),
	}

	// Count workers by status
	for _, worker := range p.workers {
		switch worker.GetStatus() {
		case WorkerStatusIdle:
			stats.IdleWorkers++
		case WorkerStatusBusy:
			stats.BusyWorkers++
		}
	}

	return stats
}

// IsRunning returns whether the pool is running
func (p *PythonWorkerPool) IsRunning() bool {
	p.mu.RLock()
	defer p.mu.RUnlock()
	return p.running
}

// GetWorkerCount returns the number of workers
func (p *PythonWorkerPool) GetWorkerCount() int {
	p.mu.RLock()
	defer p.mu.RUnlock()
	return len(p.workers)
}
