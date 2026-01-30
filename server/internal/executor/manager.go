package executor

import (
	"context"
	"fmt"
	"sync"
	"time"

	"blitzorch/internal/logging"
	"blitzorch/internal/models"
)

// Manager orchestrates node execution with a worker pool.
// This is the simplified version - direct execution only (no gRPC PEP).
type Manager struct {
	nodeQueue      chan *models.NodeExecutionRequest
	workerPoolSize int
	stateManager   StateUpdater
	agentHook      AgentActuator
	directExecutor *PythonExecutor

	wg   sync.WaitGroup
	quit chan struct{}
}

// NewManager creates a new Executor Manager with direct Python execution.
func NewManager(
	poolSize int,
	stm StateUpdater,
	ah AgentActuator,
	pythonInterpreter string,
	allowedBaseIOPath string,
) (*Manager, error) {
	if poolSize <= 0 {
		poolSize = 4
	}
	if stm == nil {
		return nil, fmt.Errorf("stateManager cannot be nil")
	}
	if ah == nil {
		return nil, fmt.Errorf("agentHook cannot be nil")
	}
	if allowedBaseIOPath == "" {
		return nil, fmt.Errorf("base I/O path required")
	}

	ec := &Manager{
		nodeQueue:      make(chan *models.NodeExecutionRequest, poolSize*2),
		workerPoolSize: poolSize,
		stateManager:   stm,
		agentHook:      ah,
		quit:           make(chan struct{}),
	}

	// Initialize direct Python executor with worker pool
	ec.directExecutor = NewPythonExecutor(pythonInterpreter, allowedBaseIOPath, 5*time.Minute)
	CheckWorkerRunnerScript()
	logging.Info(fmt.Sprintf("Executor initialized with %d workers (direct mode)", poolSize))

	// Start worker pool
	ec.wg.Add(poolSize)
	for i := range poolSize {
		go ec.worker(i + 1)
	}

	return ec, nil
}

// ExecuteNode is called by the StateManager to execute a node.
func (ec *Manager) ExecuteNode(ctx context.Context, request *models.NodeExecutionRequest, stateUpdater StateUpdater) error {
	select {
	case ec.nodeQueue <- request:
		logging.Info(fmt.Sprintf("Node '%s' enqueued", request.NodeID))
		return nil
	case <-ctx.Done():
		return ctx.Err()
	case <-ec.quit:
		return fmt.Errorf("executor shutting down")
	case <-time.After(5 * time.Second):
		return fmt.Errorf("timeout enqueuing node %s", request.NodeID)
	}
}

func (ec *Manager) worker(id int) {
	defer ec.wg.Done()
	logging.Info(fmt.Sprintf("Worker %d started", id))
	ctx := context.Background()

	for {
		select {
		case req, ok := <-ec.nodeQueue:
			if !ok {
				return
			}
			logging.Info(fmt.Sprintf("Worker %d processing node '%s' (type: %s)", id, req.NodeID, req.NodeType))

			// Mark as running
			if err := ec.stateManager.UpdateNodeStatus(ctx, req.InstanceID, req.NodeID, models.NodeStatusRunning, "Execution started", nil); err != nil {
				logging.LogError(fmt.Sprintf("Failed to mark node '%s' as RUNNING: %v", req.NodeID, err))
			}

			var output interface{}
			var execErr error
			var finalStatus models.NodeInstanceStatus

			switch req.NodeType {
			case "python":
				output, execErr, finalStatus = ec.handlePythonNode(ctx, req)
			case "http":
				output, execErr, finalStatus = ec.handleHTTPNode(ctx, req)
			case "transform":
				output, execErr, finalStatus = ec.handleTransformNode(ctx, req)
			case "conditional":
				output, execErr, finalStatus = ec.handleConditionalNode(ctx, req)
			case "delay":
				output, execErr, finalStatus = ec.handleDelayNode(ctx, req)
			default:
				execErr = fmt.Errorf("unsupported node type: %s", req.NodeType)
				finalStatus = models.NodeStatusFailed
			}

			errMsg := ""
			if execErr != nil {
				errMsg = execErr.Error()
				logging.LogError(fmt.Sprintf("Node '%s' failed: %s", req.NodeID, errMsg))
				if finalStatus != models.NodeStatusFailed && finalStatus != models.NodeStatusTimeout {
					finalStatus = models.NodeStatusFailed
				}
			}

			if err := ec.stateManager.UpdateNodeStatus(ctx, req.InstanceID, req.NodeID, finalStatus, errMsg, output); err != nil {
				logging.LogError(fmt.Sprintf("Failed to update node '%s' status: %v", req.NodeID, err))
			}

		case <-ec.quit:
			logging.Info(fmt.Sprintf("Worker %d exiting", id))
			return
		}
	}
}

func (ec *Manager) handlePythonNode(ctx context.Context, req *models.NodeExecutionRequest) (interface{}, error, models.NodeInstanceStatus) {
	if ec.directExecutor == nil {
		return nil, fmt.Errorf("executor not initialized"), models.NodeStatusFailed
	}
	return ec.directExecutor.ExecutePythonNode(ctx, req)
}

func (ec *Manager) handleHTTPNode(ctx context.Context, req *models.NodeExecutionRequest) (interface{}, error, models.NodeInstanceStatus) {
	// TODO: Implement HTTP node
	logging.Info(fmt.Sprintf("HTTP node '%s' - not yet implemented", req.NodeID))
	return map[string]interface{}{"status": "not_implemented"}, nil, models.NodeStatusCompleted
}

func (ec *Manager) handleTransformNode(ctx context.Context, req *models.NodeExecutionRequest) (interface{}, error, models.NodeInstanceStatus) {
	// TODO: Implement Transform node
	logging.Info(fmt.Sprintf("Transform node '%s' - not yet implemented", req.NodeID))
	return req.ResolvedInputs, nil, models.NodeStatusCompleted
}

func (ec *Manager) handleConditionalNode(ctx context.Context, req *models.NodeExecutionRequest) (interface{}, error, models.NodeInstanceStatus) {
	// TODO: Implement Conditional node
	logging.Info(fmt.Sprintf("Conditional node '%s' - not yet implemented", req.NodeID))
	return map[string]interface{}{"branch": "true"}, nil, models.NodeStatusCompleted
}

func (ec *Manager) handleDelayNode(ctx context.Context, req *models.NodeExecutionRequest) (interface{}, error, models.NodeInstanceStatus) {
	durationMs := 1000 // Default 1 second
	if d, ok := req.Config["duration_ms"]; ok {
		if dv, ok := d.(float64); ok {
			durationMs = int(dv)
		}
	}
	time.Sleep(time.Duration(durationMs) * time.Millisecond)
	return map[string]interface{}{"delayed_ms": durationMs}, nil, models.NodeStatusCompleted
}

// Shutdown gracefully shuts down the executor.
func (ec *Manager) Shutdown() {
	logging.Info("Executor shutting down...")
	close(ec.quit)
	close(ec.nodeQueue)
	ec.wg.Wait()

	if ec.directExecutor != nil {
		ec.directExecutor.Shutdown()
	}
	logging.Info("Executor shutdown complete")
}

// GetDirectExecutor returns the Python executor for diagnostics.
func (ec *Manager) GetDirectExecutor() *PythonExecutor {
	return ec.directExecutor
}

// IsHealthy checks if the executor is operational.
func (ec *Manager) IsHealthy() bool {
	return ec.directExecutor != nil
}
