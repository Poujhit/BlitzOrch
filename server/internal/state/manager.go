package state

import (
	"context"
	"fmt"
	"strings"
	"sync"
	"time"

	"blitzorch/internal/executor"
	"blitzorch/internal/logging"
	"blitzorch/internal/models"
	"blitzorch/internal/workflow"
)

// Manager maintains the in-memory state of all active workflow instances
// and coordinates with the executor to dispatch nodes.
type Manager struct {
	instances       map[string]*models.WorkflowInstance // InstanceID -> WorkflowInstance
	instancesMu     sync.RWMutex                        // Mutex for the instances map
	workflowMgr     *workflow.Manager                   // To fetch definitions
	execCoordinator *executor.Manager                   // To dispatch nodes for execution
}

// NewManager creates a new State Manager.
func NewManager(wm *workflow.Manager, ec *executor.Manager) *Manager {
	return &Manager{
		instances:       make(map[string]*models.WorkflowInstance),
		workflowMgr:     wm,
		execCoordinator: ec,
	}
}

// SetExecutionCoordinator sets the executor after initialization (to break circular deps).
func (sm *Manager) SetExecutionCoordinator(ec *executor.Manager) {
	sm.execCoordinator = ec
	logging.LogInfo("StateManager: Executor has been set.")
}

// CreateWorkflowInstance initializes a new workflow instance and triggers execution.
func (sm *Manager) CreateWorkflowInstance(ctx context.Context, workflowID, userID string, initialContext map[string]interface{}) (*models.WorkflowInstance, error) {
	// Get the workflow runtime definition
	runtime, err := sm.workflowMgr.GetWorkflowRuntime(ctx, workflowID)
	if err != nil {
		return nil, fmt.Errorf("failed to get workflow '%s': %w", workflowID, err)
	}

	// Generate a unique instance ID
	instanceID := fmt.Sprintf("%s-%d", workflowID, time.Now().UnixNano())

	// Create the WorkflowInstance
	instance, err := models.NewWorkflowInstance(runtime, instanceID, userID, initialContext)
	if err != nil {
		return nil, fmt.Errorf("failed to create workflow instance: %w", err)
	}

	// Store the instance
	sm.instancesMu.Lock()
	sm.instances[instanceID] = instance
	sm.instancesMu.Unlock()

	instance.Mu.Lock()
	instance.Status = models.InstanceStatusQueued
	instance.EventLog = append(instance.EventLog, fmt.Sprintf("%s: Instance queued.", time.Now().Format(time.RFC3339)))
	instance.Mu.Unlock()

	logging.Info(fmt.Sprintf("Workflow instance '%s' created and queued.", instanceID))

	// Trigger initial node dispatching
	sm.scheduleAndDispatchNodes(ctx, instanceID)

	return instance, nil
}

// GetWorkflowInstanceStatus retrieves the current status of a workflow instance.
func (sm *Manager) GetWorkflowInstanceStatus(ctx context.Context, instanceID string) (*models.GetWorkflowStatusResponse, error) {
	sm.instancesMu.RLock()
	instance, exists := sm.instances[instanceID]
	sm.instancesMu.RUnlock()

	if !exists {
		return nil, fmt.Errorf("workflow instance '%s' not found", instanceID)
	}

	instance.Mu.RLock()
	defer instance.Mu.RUnlock()

	nodeStatuses := make(map[string]models.NodeStatus)
	for nodeID, nodeInstance := range instance.Nodes {
		nodeStatuses[nodeID] = nodeInstance.ToAPINodeStatus()
	}

	return &models.GetWorkflowStatusResponse{
		InstanceID:    instance.InstanceID,
		WorkflowID:    instance.WorkflowID,
		CurrentStatus: string(instance.Status),
		NodeStatuses:  nodeStatuses,
	}, nil
}

// WaitForWorkflowCompletion waits for a workflow instance to complete.
func (sm *Manager) WaitForWorkflowCompletion(ctx context.Context, instanceID string, timeoutSeconds int) (*models.ExecuteWorkflowResponse, error) {
	sm.instancesMu.RLock()
	instance, exists := sm.instances[instanceID]
	sm.instancesMu.RUnlock()

	if !exists {
		return nil, fmt.Errorf("workflow instance '%s' not found", instanceID)
	}

	startTime := time.Now()
	timeout := time.Duration(timeoutSeconds) * time.Second
	ticker := time.NewTicker(10 * time.Millisecond)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			return nil, fmt.Errorf("context cancelled")
		case <-time.After(timeout):
			return nil, fmt.Errorf("timeout after %d seconds", timeoutSeconds)
		case <-ticker.C:
			instance.Mu.RLock()
			status := instance.Status
			instance.Mu.RUnlock()

			if status == models.InstanceStatusCompleted || status == models.InstanceStatusFailed {
				instance.Mu.RLock()
				defer instance.Mu.RUnlock()

				nodeStatuses := make(map[string]models.NodeStatus)
				nodeOutputs := make(map[string]interface{})

				for nodeID, nodeInstance := range instance.Nodes {
					nodeStatuses[nodeID] = nodeInstance.ToAPINodeStatus()
					if nodeInstance.Output != nil {
						nodeOutputs[nodeID] = nodeInstance.Output
					}
				}

				return &models.ExecuteWorkflowResponse{
					InstanceID:    instance.InstanceID,
					WorkflowID:    instance.WorkflowID,
					Success:       status == models.InstanceStatusCompleted,
					Status:        string(status),
					NodeOutputs:   nodeOutputs,
					NodeStatuses:  nodeStatuses,
					ErrorMessage:  instance.ErrorMessage,
					ExecutionTime: time.Since(startTime).Milliseconds(),
				}, nil
			}
		}
	}
}

// UpdateNodeStatus is called by the executor when a node's status changes.
func (sm *Manager) UpdateNodeStatus(ctx context.Context, instanceID, nodeID string, newStatus models.NodeInstanceStatus, message string, output interface{}) error {
	sm.instancesMu.RLock()
	instance, exists := sm.instances[instanceID]
	sm.instancesMu.RUnlock()

	if !exists {
		return fmt.Errorf("instance '%s' not found", instanceID)
	}

	instance.Mu.Lock()

	nodeInstance, nodeExists := instance.Nodes[nodeID]
	if !nodeExists {
		instance.Mu.Unlock()
		return fmt.Errorf("node '%s' not found in instance '%s'", nodeID, instanceID)
	}

	oldStatus := nodeInstance.Status
	nodeInstance.Status = newStatus
	nodeInstance.ErrorMessage = ""

	event := fmt.Sprintf("%s: Node '%s' status: %s -> %s", time.Now().Format(time.RFC3339), nodeID, oldStatus, newStatus)
	if message != "" {
		event += ". " + message
		if newStatus == models.NodeStatusFailed {
			nodeInstance.ErrorMessage = message
		}
	}
	instance.EventLog = append(instance.EventLog, event)

	now := time.Now()
	switch newStatus {
	case models.NodeStatusRunning:
		nodeInstance.StartedAt = &now
	case models.NodeStatusCompleted:
		nodeInstance.CompletedAt = &now
		nodeInstance.Output = output
		instance.DataStore[nodeID] = output
	case models.NodeStatusFailed:
		nodeInstance.CompletedAt = &now
		instance.Status = models.InstanceStatusFailed
		instance.ErrorMessage = fmt.Sprintf("Node '%s' failed: %s", nodeID, message)
		instance.CompletedAt = &now
		instance.Mu.Unlock()
		return nil
	}

	// Check workflow completion
	sm.checkWorkflowCompletionLocked(instance)

	shouldSchedule := newStatus == models.NodeStatusCompleted
	instance.Mu.Unlock()

	if shouldSchedule && instance.Status != models.InstanceStatusCompleted && instance.Status != models.InstanceStatusFailed {
		if sm.execCoordinator == nil {
			logging.LogError(fmt.Sprintf("Node '%s' completed, but executor is not set.", nodeID))
		} else {
			sm.scheduleAndDispatchNodes(ctx, instanceID)
		}
	}
	return nil
}

// checkWorkflowCompletionLocked checks if all nodes are complete (must hold instance lock)
func (sm *Manager) checkWorkflowCompletionLocked(instance *models.WorkflowInstance) {
	if instance.Status == models.InstanceStatusFailed || instance.Status == models.InstanceStatusCompleted {
		return
	}

	allCompleted := true
	for _, node := range instance.Nodes {
		if node.Status != models.NodeStatusCompleted && node.Status != models.NodeStatusSkipped {
			allCompleted = false
			break
		}
	}

	if allCompleted {
		now := time.Now()
		instance.Status = models.InstanceStatusCompleted
		instance.CompletedAt = &now
		instance.EventLog = append(instance.EventLog, fmt.Sprintf("%s: Workflow completed.", time.Now().Format(time.RFC3339)))
		logging.Info(fmt.Sprintf("Workflow instance '%s' completed.", instance.InstanceID))
	}
}

// scheduleAndDispatchNodes finds nodes ready to execute and dispatches them
func (sm *Manager) scheduleAndDispatchNodes(ctx context.Context, instanceID string) {
	sm.instancesMu.RLock()
	instance, exists := sm.instances[instanceID]
	sm.instancesMu.RUnlock()

	if !exists {
		logging.LogError(fmt.Sprintf("Instance '%s' not found for scheduling.", instanceID))
		return
	}

	instance.Mu.Lock()

	// First execution - mark as running
	if instance.Status == models.InstanceStatusQueued {
		instance.Status = models.InstanceStatusRunning
		instance.EventLog = append(instance.EventLog, fmt.Sprintf("%s: Workflow running.", time.Now().Format(time.RFC3339)))
	}

	// Find ready nodes
	readyNodes := []string{}
	for nodeID, nodeInstance := range instance.Nodes {
		if nodeInstance.Status == models.NodeStatusPending {
			// Check if all predecessors are completed
			nodeDef := instance.Definition.Nodes[nodeID]
			allPrevCompleted := true
			for _, prevNodeID := range nodeDef.PrevNodes {
				if prevNode, ok := instance.Nodes[prevNodeID]; ok {
					if prevNode.Status != models.NodeStatusCompleted {
						allPrevCompleted = false
						break
					}
				}
			}
			if allPrevCompleted {
				nodeInstance.Status = models.NodeStatusReady
				readyNodes = append(readyNodes, nodeID)
			}
		}
	}

	instance.Mu.Unlock()

	// Dispatch ready nodes
	for _, nodeID := range readyNodes {
		sm.dispatchNode(ctx, instance, nodeID)
	}
}

// dispatchNode sends a node to the executor
func (sm *Manager) dispatchNode(ctx context.Context, instance *models.WorkflowInstance, nodeID string) {
	instance.Mu.Lock()
	nodeInstance := instance.Nodes[nodeID]
	nodeDef := instance.Definition.Nodes[nodeID]

	// Resolve inputs from connections
	resolvedInputs := make(map[string]interface{})

	// Copy static inputs
	for k, v := range nodeDef.Inputs {
		resolvedInputs[k] = v
	}

	// Resolve connections from upstream nodes
	for param, source := range nodeDef.Connections {
		parts := strings.SplitN(source, ".", 2)
		if len(parts) == 2 {
			sourceNodeID := parts[0]
			outputKey := parts[1]
			if output, ok := instance.DataStore[sourceNodeID]; ok {
				if outputMap, ok := output.(map[string]interface{}); ok {
					resolvedInputs[param] = outputMap[outputKey]
				}
			}
		}
	}

	nodeInstance.ResolvedInputs = resolvedInputs
	nodeInstance.Status = models.NodeStatusDispatched

	event := fmt.Sprintf("%s: Node '%s' dispatched.", time.Now().Format(time.RFC3339), nodeID)
	instance.EventLog = append(instance.EventLog, event)
	instance.Mu.Unlock()

	logging.Info(fmt.Sprintf("Dispatching node '%s' for instance '%s'", nodeID, instance.InstanceID))

	// Create execution request
	request := &models.NodeExecutionRequest{
		InstanceID:     instance.InstanceID,
		WorkflowID:     instance.WorkflowID,
		NodeID:         nodeID,
		NodeType:       nodeDef.NodeType,
		FunctionName:   nodeDef.FunctionName,
		PythonCode:     nodeDef.PythonCode,
		Config:         nodeDef.Config,
		ResolvedInputs: resolvedInputs,
		UserID:         instance.UserID,
	}

	// Execute asynchronously
	go func() {
		if sm.execCoordinator != nil {
			sm.execCoordinator.ExecuteNode(ctx, request, sm)
		}
	}()
}

// GetInstance retrieves an instance by ID.
func (sm *Manager) GetInstance(instanceID string) (*models.WorkflowInstance, bool) {
	sm.instancesMu.RLock()
	defer sm.instancesMu.RUnlock()
	instance, exists := sm.instances[instanceID]
	return instance, exists
}
