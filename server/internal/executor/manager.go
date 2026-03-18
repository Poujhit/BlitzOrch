package executor

import (
	"context"
	"fmt"
	"regexp"
	"sync"
	"time"

	"blitzorch/internal/logging"
	"blitzorch/internal/models"
)

// Manager orchestrates node execution with internal Go worker goroutines.
// Python tasks are dispatched to external workers via NATS.
// Go-native handlers (HTTP, Transform, Delay) execute in-process.
type Manager struct {
	nodeQueue      chan *models.NodeExecutionRequest
	workerPoolSize int
	agentHook      AgentActuator
	natsClient     *NATSClient

	events chan ExecutionEvent // Channel for publishing execution events

	wg   sync.WaitGroup
	quit chan struct{}

	handlers map[string]NodeHandler
}

// SpeedrunResult represents the output of a Speedrun execution.
type SpeedrunResult struct {
	Success         bool                   `json:"success"`
	Output          interface{}            `json:"output"`
	ExecutionTimeMs int64                  `json:"execution_time_ms"`
	ErrorMessage    string                 `json:"error_message,omitempty"`
	InferredSchema  map[string]interface{} `json:"inferred_schema,omitempty"`
}

// Speedrun executes a node logic in isolation for testing/schema discovery purposes.
// For Python nodes, this goes through NATS to a worker.
func (ec *Manager) Speedrun(ctx context.Context, req models.SpeedrunRequest, userID string) (*SpeedrunResult, error) {
	// Determine function name
	funcName := "main"
	if req.FunctionName != "" {
		funcName = req.FunctionName
	} else {
		// Heuristic: Auto-detect function name
		re := regexp.MustCompile(`def\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(`)
		matches := re.FindStringSubmatch(req.PythonCode)
		if len(matches) > 1 {
			funcName = matches[1]
		}
	}

	start := time.Now()

	if req.NodeType == "python" || req.PythonCode != "" {
		// Execute via NATS
		if ec.natsClient == nil || !ec.natsClient.IsConnected() {
			return nil, fmt.Errorf("NATS client not available for speedrun")
		}

		natsReq := &NATSTaskRequest{
			TaskID:         fmt.Sprintf("speedrun-%d", time.Now().UnixNano()),
			InstanceID:     fmt.Sprintf("speedrun-%d", time.Now().UnixNano()),
			UserCode:       req.PythonCode,
			FunctionName:   funcName,
			Inputs:         req.TestInputs,
			TimeoutSeconds: 60, // 1 minute for speedrun
			Type:           "python",
			ResourceTier:   "default",
			Dependencies:   req.Dependencies,
		}

		result, err := ec.natsClient.ExecuteTask(ctx, natsReq)
		duration := time.Since(start)

		sr := &SpeedrunResult{
			ExecutionTimeMs: duration.Milliseconds(),
		}

		if err != nil {
			sr.ErrorMessage = err.Error()
			return sr, nil
		}

		if result.Status == "SUCCESS" {
			sr.Success = true
			sr.Output = result.Output
			if result.Output != nil {
				sr.InferredSchema = inferSchema(result.Output)
			}
		} else {
			errMsg := "execution failed"
			if e, ok := result.Error.(string); ok {
				errMsg = e
			}
			sr.ErrorMessage = errMsg
		}

		return sr, nil
	}

	// For non-Python node types, execute using handler directly
	execReq := &models.NodeExecutionRequest{
		InstanceID:     fmt.Sprintf("speedrun-%d", time.Now().UnixNano()),
		WorkflowID:     "speedrun",
		NodeID:         "speedrun-node",
		NodeType:       req.NodeType,
		FunctionName:   funcName,
		PythonCode:     req.PythonCode,
		Config:         req.Config,
		ResolvedInputs: req.TestInputs,
		UserID:         userID,
	}

	handler, exists := ec.handlers[req.NodeType]
	if !exists {
		return nil, fmt.Errorf("unsupported node type for speedrun: %s", req.NodeType)
	}

	output, execErr, status := handler.Execute(ctx, execReq)
	duration := time.Since(start)

	sr := &SpeedrunResult{
		Success:         status == models.NodeStatusCompleted,
		Output:          output,
		ExecutionTimeMs: duration.Milliseconds(),
	}

	if execErr != nil {
		sr.ErrorMessage = execErr.Error()
	}

	if output != nil {
		sr.InferredSchema = inferSchema(output)
	}

	return sr, nil
}

// inferSchema infers a JSON schema from a value.
func inferSchema(value interface{}) map[string]interface{} {
	if value == nil {
		return map[string]interface{}{"type": "null"}
	}

	switch v := value.(type) {
	case map[string]interface{}:
		properties := make(map[string]interface{})
		for key, val := range v {
			properties[key] = inferSchema(val)
		}
		return map[string]interface{}{
			"type":       "object",
			"properties": properties,
		}
	case []interface{}:
		if len(v) > 0 {
			return map[string]interface{}{
				"type":  "array",
				"items": inferSchema(v[0]),
			}
		}
		return map[string]interface{}{"type": "array", "items": map[string]interface{}{}}
	case string:
		return map[string]interface{}{"type": "string"}
	case float64:
		return map[string]interface{}{"type": "number"}
	case bool:
		return map[string]interface{}{"type": "boolean"}
	default:
		return map[string]interface{}{"type": "unknown"}
	}
}

// NewManager creates a new Executor Manager.
// Python execution is dispatched to external workers via NATS.
// Go-native handlers (HTTP, Transform, Delay) run in-process.
func NewManager(
	poolSize int,
	ah AgentActuator,
	natsClient *NATSClient,
) (*Manager, error) {
	if poolSize <= 0 {
		poolSize = 4
	}
	if ah == nil {
		return nil, fmt.Errorf("agentHook cannot be nil")
	}

	ec := &Manager{
		nodeQueue:      make(chan *models.NodeExecutionRequest, poolSize*2),
		workerPoolSize: poolSize,
		events:         make(chan ExecutionEvent, poolSize*10), // Buffer events
		agentHook:      ah,
		natsClient:     natsClient,
		quit:           make(chan struct{}),
		handlers:       make(map[string]NodeHandler),
	}

	logging.Info(fmt.Sprintf("Executor initialized with %d internal workers, NATS connected: %v",
		poolSize, natsClient != nil && natsClient.IsConnected()))

	// Register default handlers
	ec.RegisterHandler("http", NewHTTPNodeHandler())
	ec.RegisterHandler("transform", &TransformNodeHandler{})
	ec.RegisterHandler("delay", &DelayNodeHandler{})
	ec.RegisterHandler("python", &PythonNodeHandler{NATSClient: ec.natsClient})
	ec.RegisterHandler("conditional", &ConditionalNodeHandler{NATSClient: ec.natsClient})

	// Start internal worker goroutine pool (these dispatch to handlers)
	ec.wg.Add(poolSize)
	for i := range poolSize {
		go ec.worker(i + 1)
	}

	return ec, nil
}

// Events returns the read-only channel for execution events.
func (ec *Manager) Events() <-chan ExecutionEvent {
	return ec.events
}

// ExecuteNode is called by the StateManager to execute a node.
func (ec *Manager) ExecuteNode(ctx context.Context, request *models.NodeExecutionRequest) error {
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

// ExecuteInProcess runs a node immediately using the registered handler.
// This is used for synthetic one-off executions such as LLM step tools.
func (ec *Manager) ExecuteInProcess(ctx context.Context, request *models.NodeExecutionRequest) (interface{}, error, models.NodeInstanceStatus) {
	handler, exists := ec.handlers[request.NodeType]
	if !exists {
		return nil, fmt.Errorf("unsupported node type: %s", request.NodeType), models.NodeStatusFailed
	}

	return handler.Execute(ctx, request)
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

			// Emit RUNNING event
			ec.events <- ExecutionEvent{
				InstanceID: req.InstanceID,
				NodeID:     req.NodeID,
				Status:     models.NodeStatusRunning,
				Timestamp:  time.Now(),
				Message:    "Execution started",
			}

			var output interface{}
			var execErr error
			var finalStatus models.NodeInstanceStatus

			handler, exists := ec.handlers[req.NodeType]
			if !exists {
				execErr = fmt.Errorf("unsupported node type: %s", req.NodeType)
				finalStatus = models.NodeStatusFailed
			} else {
				output, execErr, finalStatus = handler.Execute(ctx, req)
			}

			errMsg := ""
			if execErr != nil {
				errMsg = execErr.Error()
				logging.LogError(fmt.Sprintf("Node '%s' failed: %s", req.NodeID, errMsg))
				if finalStatus != models.NodeStatusFailed && finalStatus != models.NodeStatusTimeout {
					finalStatus = models.NodeStatusFailed
				}
			}

			// Emit COMPLETED/FAILED event
			ec.events <- ExecutionEvent{
				InstanceID:   req.InstanceID,
				NodeID:       req.NodeID,
				Status:       finalStatus,
				Timestamp:    time.Now(),
				Message:      errMsg,
				ErrorMessage: errMsg,
				Output:       output,
			}

		case <-ec.quit:
			logging.Info(fmt.Sprintf("Worker %d exiting", id))
			return
		}
	}
}

// RegisterHandler registers a new node handler.
func (ec *Manager) RegisterHandler(nodeType string, handler NodeHandler) {
	ec.handlers[nodeType] = handler
}

// Shutdown gracefully shuts down the executor.
func (ec *Manager) Shutdown() {
	logging.Info("Executor shutting down...")
	close(ec.quit)
	close(ec.nodeQueue)
	ec.wg.Wait()
	close(ec.events)

	if ec.natsClient != nil {
		ec.natsClient.Close()
	}
	logging.Info("Executor shutdown complete")
}

// GetNATSClient returns the NATS client for diagnostics.
func (ec *Manager) GetNATSClient() *NATSClient {
	return ec.natsClient
}

// IsHealthy checks if the executor is operational.
func (ec *Manager) IsHealthy() bool {
	return ec.natsClient != nil && ec.natsClient.IsConnected()
}
