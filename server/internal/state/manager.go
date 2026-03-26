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

	// Phase 1.8: simple channel-based event streaming
	eventChans   map[string][]chan WorkflowEvent
	eventChansMu sync.RWMutex
}

// NewManager creates a new State Manager.
func NewManager(wm *workflow.Manager, ec *executor.Manager) *Manager {
	sm := &Manager{
		instances:       make(map[string]*models.WorkflowInstance),
		workflowMgr:     wm,
		execCoordinator: ec,
		eventChans:      make(map[string][]chan WorkflowEvent),
	}

	// Start event listener loop
	if ec != nil {
		go sm.consumeExecutorEvents()
	}

	return sm
}

// SubscribeEvents returns a buffered channel that receives events for the given instance.
func (sm *Manager) SubscribeEvents(instanceID string) chan WorkflowEvent {
	ch := make(chan WorkflowEvent, 64)
	sm.eventChansMu.Lock()
	sm.eventChans[instanceID] = append(sm.eventChans[instanceID], ch)
	sm.eventChansMu.Unlock()
	return ch
}

// UnsubscribeEvents removes and closes the given channel.
func (sm *Manager) UnsubscribeEvents(instanceID string, ch chan WorkflowEvent) {
	sm.eventChansMu.Lock()
	defer sm.eventChansMu.Unlock()
	chans := sm.eventChans[instanceID]
	for i, c := range chans {
		if c == ch {
			sm.eventChans[instanceID] = append(chans[:i], chans[i+1:]...)
			close(c)
			return
		}
	}
}

// publishEvent sends an event to all subscribers for the given instance (non-blocking).
func (sm *Manager) publishEvent(instanceID string, event WorkflowEvent) {
	sm.eventChansMu.RLock()
	chans := sm.eventChans[instanceID]
	sm.eventChansMu.RUnlock()
	for _, ch := range chans {
		select {
		case ch <- event:
		default: // drop if channel is full
		}
	}
}

// consumeExecutorEvents listens to events from the executor and updates state.
func (sm *Manager) consumeExecutorEvents() {
	events := sm.execCoordinator.Events()
	ctx := context.Background() // Long-lived context for background updates

	for event := range events {
		// Log receipt (optional, verbose)
		logging.Info(fmt.Sprintf("Received event for node '%s': %s", event.NodeID, event.Status))

		if err := sm.UpdateNodeStatus(ctx, event.InstanceID, event.NodeID, event.Status, event.Message, event.Output); err != nil {
			logging.LogError(fmt.Sprintf("Failed to process event for node '%s': %v", event.NodeID, err))
		}
	}
}

// CreateAndStartWorkflowInstance initializes a new workflow instance and triggers execution.
func (sm *Manager) CreateAndStartWorkflowInstance(ctx context.Context, workflowID, userID string, initialContext map[string]interface{}, opts ...TriggerOption) (*models.WorkflowInstance, error) {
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

	// Apply trigger options (invocation mode, caller context)
	for _, opt := range opts {
		opt(instance)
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

// TriggerOption is a functional option for CreateAndStartWorkflowInstance.
type TriggerOption func(instance *models.WorkflowInstance)

// WithInvocationMode sets the invocation mode on the workflow instance.
func WithInvocationMode(mode string) TriggerOption {
	return func(instance *models.WorkflowInstance) {
		instance.InvocationMode = mode
	}
}

// WithCallerContext sets the caller context on the workflow instance.
func WithCallerContext(caller models.CallerContext) TriggerOption {
	return func(instance *models.WorkflowInstance) {
		instance.Caller = caller
	}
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

				// Persist execution to database
				sm.persistExecution(ctx, instance, startTime, nodeOutputs, nodeStatuses)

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

// persistExecution saves the workflow run result to the database.
func (sm *Manager) persistExecution(ctx context.Context, instance *models.WorkflowInstance, startTime time.Time, nodeOutputs map[string]interface{}, nodeStatuses map[string]models.NodeStatus) {
	// Convert nodeOutputs to models.JSON
	nodeOutputsJSON := models.JSON{}
	for k, v := range nodeOutputs {
		nodeOutputsJSON[k] = v
	}

	// Convert nodeStatuses to models.JSON
	nodeStatusesJSON := models.JSON{}
	for k, v := range nodeStatuses {
		nodeStatusesJSON[k] = v
	}

	now := time.Now()
	execution := &models.Execution{
		InstanceID:   instance.InstanceID,
		WorkflowID:   instance.WorkflowID,
		WorkflowName: instance.Definition.Name,
		UserID:       instance.UserID,
		Status:       string(instance.Status),
		NodeOutputs:  nodeOutputsJSON,
		NodeStatuses: nodeStatusesJSON,
		ErrorMessage: instance.ErrorMessage,
		DurationMs:   time.Since(startTime).Milliseconds(),
		StartedAt:    startTime,
		CompletedAt:  now,
	}

	if err := sm.workflowMgr.SaveExecution(ctx, execution); err != nil {
		logging.LogError("Failed to persist execution for instance '%s': %v", instance.InstanceID, err)
	} else {
		logging.Info(fmt.Sprintf("Execution for instance '%s' persisted to DB.", instance.InstanceID))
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
	outputMap := normalizeWorkflowEventOutput(output)
	switch newStatus {
	case models.NodeStatusRunning:
		nodeInstance.StartedAt = &now
	case models.NodeStatusCompleted:
		nodeInstance.CompletedAt = &now
		nodeInstance.Output = output
		instance.DataStore[nodeID] = output
		// Try to convert output to map for event
		if m, ok := output.(map[string]interface{}); ok {
			outputMap = m
		}
	case models.NodeStatusFailed:
		nodeInstance.CompletedAt = &now
		nodeInstance.Output = output
		instance.Status = models.InstanceStatusFailed
		instance.ErrorMessage = fmt.Sprintf("Node '%s' failed: %s", nodeID, message)
		instance.CompletedAt = &now
		instance.Mu.Unlock()

		// Publish node failure event
		sm.publishEvent(instanceID, WorkflowEvent{
			Type:       EventNodeStatusChanged,
			InstanceID: instanceID,
			WorkflowID: instance.WorkflowID,
			NodeID:     nodeID,
			Status:     string(newStatus),
			Output:     outputMap,
			Error:      message,
			Timestamp:  now,
		})

		// Publish workflow failed event
		sm.publishEvent(instanceID, WorkflowEvent{
			Type:       EventWorkflowFailed,
			InstanceID: instanceID,
			WorkflowID: instance.WorkflowID,
			Status:     string(models.InstanceStatusFailed),
			Output:     outputMap,
			Error:      fmt.Sprintf("Node '%s' failed: %s", nodeID, message),
			Timestamp:  now,
		})

		// For async workflows, persist execution on failure
		if instance.InvocationMode == "async" {
			go sm.persistAsyncExecution(ctx, instance)
		}

		return nil
	}

	// Publish node status changed event
	sm.publishEvent(instanceID, WorkflowEvent{
		Type:       EventNodeStatusChanged,
		InstanceID: instanceID,
		WorkflowID: instance.WorkflowID,
		NodeID:     nodeID,
		Status:     string(newStatus),
		Output:     outputMap,
		Timestamp:  now,
	})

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

func normalizeWorkflowEventOutput(output interface{}) map[string]interface{} {
	if output == nil {
		return nil
	}
	if m, ok := output.(map[string]interface{}); ok {
		return m
	}
	return map[string]interface{}{
		"result": output,
	}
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

		// Publish workflow completed event
		sm.publishEvent(instance.InstanceID, WorkflowEvent{
			Type:       EventWorkflowCompleted,
			InstanceID: instance.InstanceID,
			WorkflowID: instance.WorkflowID,
			Status:     string(models.InstanceStatusCompleted),
			DurationMs: now.Sub(instance.CreatedAt).Milliseconds(),
			Timestamp:  now,
		})

		// For async workflows, persist execution
		if instance.InvocationMode == "async" {
			go sm.persistAsyncExecution(context.Background(), instance)
		}
	}
}

// persistAsyncExecution persists the execution results for async workflows.
// This is called in a goroutine after workflow completion/failure.
func (sm *Manager) persistAsyncExecution(ctx context.Context, instance *models.WorkflowInstance) {
	instance.Mu.RLock()
	defer instance.Mu.RUnlock()

	nodeOutputs := make(map[string]interface{})
	nodeStatuses := make(map[string]models.NodeStatus)
	for nodeID, nodeInstance := range instance.Nodes {
		nodeStatuses[nodeID] = nodeInstance.ToAPINodeStatus()
		if nodeInstance.Output != nil {
			nodeOutputs[nodeID] = nodeInstance.Output
		}
	}

	sm.persistExecution(ctx, instance, instance.CreatedAt, nodeOutputs, nodeStatuses)
}

// scheduleAndDispatchNodes finds nodes ready to execute and dispatches them
func (sm *Manager) scheduleAndDispatchNodes(ctx context.Context, instanceID string) {
	// Loop to propagate skips immediately
	for {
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

		// Find ready nodes and nodes that should be skipped
		readyNodes := []string{}
		nodesToSkip := []string{}

		for nodeID, nodeInstance := range instance.Nodes {
			if nodeInstance.Status == models.NodeStatusPending {
				ready, shouldSkip, skipReason := sm.checkNodeReadiness(instance, nodeID)

				if shouldSkip {
					nodesToSkip = append(nodesToSkip, nodeID)
					event := fmt.Sprintf("%s: Node '%s' skipped: %s", time.Now().Format(time.RFC3339), nodeID, skipReason)
					instance.EventLog = append(instance.EventLog, event)
				} else if ready {
					nodeInstance.Status = models.NodeStatusReady
					readyNodes = append(readyNodes, nodeID)
				}
			}
		}

		// Apply skips immediately
		for _, nodeID := range nodesToSkip {
			now := time.Now()
			node := instance.Nodes[nodeID]
			node.Status = models.NodeStatusSkipped
			node.CompletedAt = &now
		}

		// Check workflow completion if we skipped nodes
		if len(nodesToSkip) > 0 {
			sm.checkWorkflowCompletionLocked(instance)
		}

		instance.Mu.Unlock()

		// Dispatch ready nodes
		for _, nodeID := range readyNodes {
			sm.dispatchNode(ctx, instance, nodeID)
		}

		// If we skipped nodes, loop again to propogate skips to their children
		if len(nodesToSkip) == 0 {
			break
		}
	}
}

// checkNodeReadiness determines if a node is ready to run, should be skipped, or is still waiting.
func (sm *Manager) checkNodeReadiness(instance *models.WorkflowInstance, nodeID string) (ready bool, skip bool, reason string) {
	nodeDef := instance.Definition.Nodes[nodeID]

	for _, prevNodeID := range nodeDef.PrevNodes {
		prevNode, ok := instance.Nodes[prevNodeID]
		if !ok {
			continue
		}

		// 1. Check if predecessor is done
		if prevNode.Status != models.NodeStatusCompleted && prevNode.Status != models.NodeStatusSkipped {
			return false, false, "" // Still waiting
		}

		// 2. Check for Skip Propagation
		if prevNode.Status == models.NodeStatusSkipped {
			return false, true, "upstream node skipped"
		}

		// 3. Check Conditional Branching (n8n style)
		if prevNode.Status == models.NodeStatusCompleted && prevNode.Output != nil {
			allowed, branchReason := sm.checkBranchCondition(nodeDef, prevNodeID, prevNode.Output)
			if !allowed {
				return false, true, branchReason
			}
		}
	}

	// All predecessors done and satisfied
	return true, false, ""
}

// checkBranchCondition checks if a specific connection from a completed predecessor allows execution.
func (sm *Manager) checkBranchCondition(nodeDef *models.NodeRuntime, prevNodeID string, prevOutput interface{}) (allowed bool, reason string) {
	outputMap, ok := prevOutput.(map[string]interface{})
	if !ok {
		return true, ""
	}

	branch, hasBranch := outputMap["_branch"]
	if !hasBranch {
		return true, ""
	}

	// Find connections from the prevNode
	for _, sourceStr := range nodeDef.Connections {
		parts := strings.Split(sourceStr, ":")
		sourceNodeID := parts[0]

		if sourceNodeID == prevNodeID && len(parts) > 1 {
			handleID := parts[len(parts)-1]
			branchName := fmt.Sprintf("%v", branch)

			// If handle (e.g. "true") does not match branch taken, disallow
			if (handleID == "true" || handleID == "false") && handleID != branchName {
				return false, fmt.Sprintf("condition branch '%s' not taken (was '%s')", handleID, branchName)
			}
		}
	}

	return true, ""
}

// dispatchNode sends a node to the executor
func (sm *Manager) dispatchNode(_ context.Context, instance *models.WorkflowInstance, nodeID string) {
	instance.Mu.Lock()
	nodeInstance := instance.Nodes[nodeID]
	nodeDef := instance.Definition.Nodes[nodeID]

	// Resolve inputs from connections
	resolvedInputs := make(map[string]interface{})

	// Copy static inputs
	for k, v := range nodeDef.Inputs {
		resolvedInputs[k] = v
	}

	// Resolve connections from upstream nodes (n8n style - pass entire output)
	for param, source := range nodeDef.Connections {
		// Detect control flow connections (true/false branches mapped to keys of the same name)
		// We skip mapping these to data inputs to avoid polluting the input object,
		// as they are primarily for establishing the dependency/condition.
		if idx := strings.LastIndex(source, ":"); idx != -1 {
			handle := source[idx+1:]
			if (handle == "true" || handle == "false") && param == handle {
				continue
			}
		}

		// Remove handle suffix if present (e.g. "NodeID:Handle" -> "NodeID")
		// We expect :Handle to be at the end.
		sourceStr := source
		if idx := strings.LastIndex(source, ":"); idx != -1 {
			sourceStr = source[:idx]
		}

		// No dot notation support - pass entire output (n8n style)
		if output, ok := instance.DataStore[sourceStr]; ok {
			resolvedInputs[param] = output
		}
	}

	// Inject InitialContext for entry nodes (no upstream predecessors).
	// Makes context available as inputs["key"] directly.
	if len(nodeDef.PrevNodes) == 0 && len(instance.InitialContext) > 0 {
		for k, v := range instance.InitialContext {
			resolvedInputs[k] = v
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

	// Execute asynchronously — use context.Background() so the execution
	// is not tied to the HTTP request lifetime (critical for async triggers).
	go func() {
		if sm.execCoordinator != nil {
			if err := sm.execCoordinator.ExecuteNode(context.Background(), request); err != nil {
				logging.LogError(fmt.Sprintf("Failed to enqueue node '%s' for instance '%s': %v", nodeID, instance.InstanceID, err))
			}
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
