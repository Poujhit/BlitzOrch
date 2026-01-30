package api

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"blitzorch/internal/executor"
	"blitzorch/internal/logging"
	"blitzorch/internal/models"
	"blitzorch/internal/state"
	"blitzorch/internal/workflow"

	"github.com/go-chi/chi/v5"
)

// APIHandler holds the dependencies for API methods
type APIHandler struct {
	WorkflowManager      *workflow.Manager
	StateManager         *state.Manager
	ExecutionCoordinator *executor.Manager
}

// NewAPIHandler creates a new APIHandler instance
func NewAPIHandler(wm *workflow.Manager, sm *state.Manager, ec *executor.Manager) *APIHandler {
	return &APIHandler{
		WorkflowManager:      wm,
		StateManager:         sm,
		ExecutionCoordinator: ec,
	}
}

// CreateWorkflow handles the POST /workflows endpoint
func (h *APIHandler) CreateWorkflow(w http.ResponseWriter, r *http.Request) {
	logging.LogInfo("Received CreateWorkflow request")

	var req models.CreateWorkflowRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		logging.LogError("Failed to decode request body: %v", err)
		http.Error(w, "Invalid request payload: "+err.Error(), http.StatusBadRequest)
		return
	}
	defer r.Body.Close()

	// Validate basic presence of workflow ID
	if req.Definition.WorkflowID == "" {
		logging.LogError("CreateWorkflow failed: Workflow ID cannot be empty")
		http.Error(w, "Workflow ID cannot be empty", http.StatusBadRequest)
		return
	}

	// Get user from JWT token
	claims, ok := GetUserFromContext(r.Context())
	if !ok {
		logging.LogError("CreateWorkflow failed: Unable to get user from context")
		http.Error(w, "Authentication error", http.StatusUnauthorized)
		return
	}

	// Set UserID from JWT token (override any value in request)
	req.Definition.UserID = fmt.Sprintf("%d", claims.UserID)

	// Call the WorkflowManager to create and save the definition
	_, err := h.WorkflowManager.CreateWorkflow(r.Context(), &req.Definition)
	if err != nil {
		logging.LogError("Failed to create workflow definition for ID %s: %v", req.Definition.WorkflowID, err)

		if err.Error() == fmt.Sprintf("workflow with ID '%s' already exists", req.Definition.WorkflowID) {
			http.Error(w, err.Error(), http.StatusConflict)
			return
		}

		// For other errors from CreateWorkflow (validation, internal conversion, db issues)
		// It might be beneficial for CreateWorkflow to return more structured errors
		// to differentiate between client-side validation issues (400) and server-side issues (500).
		// For now, defaulting to 500 for unhandled cases, but a 400 might be more appropriate for some validation errors.
		http.Error(w, fmt.Sprintf("Failed to create workflow: %v", err), http.StatusInternalServerError)
		return
	}

	resp := models.CreateWorkflowResponse{
		WorkflowID: req.Definition.WorkflowID,
		Success:    true,
		Message:    "Workflow definition successfully created.",
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated) // 201 Created
	if err := json.NewEncoder(w).Encode(resp); err != nil {
		logging.LogError("Failed to encode CreateWorkflow response for ID %s: %v", req.Definition.WorkflowID, err)
	}
	logging.LogInfo("CreateWorkflow for %s completed successfully by user %s.", req.Definition.WorkflowID, claims.Username)
}

// GetWorkflowByID handles the GET /workflows/{workflow_id} endpoint
func (h *APIHandler) GetWorkflowByID(w http.ResponseWriter, r *http.Request) {
	workflowID := chi.URLParam(r, "workflow_id")
	logging.LogInfo("Received GetWorkflowByID request for workflow: %s", workflowID)

	if workflowID == "" {
		logging.LogError("GetWorkflowByID failed: Workflow ID cannot be empty in path")
		http.Error(w, "Workflow ID cannot be empty in path", http.StatusBadRequest)
		return
	}

	// WorkflowManager.GetWorkflow now returns *models.WorkflowDefinition directly
	apiDefinition, err := h.WorkflowManager.GetWorkflow(r.Context(), workflowID)
	if err != nil {
		if err.Error() == fmt.Sprintf("workflow with ID '%s' not found in database", workflowID) { // Check specific error from manager
			logging.LogInfo("Workflow with ID '%s' not found for GetWorkflowByID", workflowID)
			http.Error(w, err.Error(), http.StatusNotFound)
		} else {
			logging.LogError("Failed to get workflow '%s': %v", workflowID, err)
			http.Error(w, fmt.Sprintf("Failed to retrieve workflow: %v", err), http.StatusInternalServerError)
		}
		return
	}

	// Create a response structure if needed, or directly send apiDefinition
	// Assuming we send the apiDefinition directly as per CreateWorkflow input structure.
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	if err := json.NewEncoder(w).Encode(apiDefinition); err != nil {
		logging.LogError("Failed to encode GetWorkflowByID response for ID %s: %v", workflowID, err)
	}
	logging.LogInfo("GetWorkflowByID for '%s' completed successfully.", workflowID)
}

// ListWorkflows handles the GET /workflows endpoint
func (h *APIHandler) ListWorkflows(w http.ResponseWriter, r *http.Request) {
	logging.LogInfo("Received ListWorkflows request")

	// Get user from JWT token
	claims, ok := GetUserFromContext(r.Context())
	if !ok {
		logging.LogError("ListWorkflows failed: Unable to get user from context")
		http.Error(w, "Authentication error", http.StatusUnauthorized)
		return
	}

	// Set UserID from JWT token
	userID := fmt.Sprintf("%d", claims.UserID)

	// Get workflows for the user
	workflows, err := h.WorkflowManager.ListWorkflows(r.Context(), userID)
	if err != nil {
		logging.LogError("Failed to list workflows for user '%s': %v", userID, err)
		http.Error(w, fmt.Sprintf("Failed to retrieve workflows: %v", err), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	if err := json.NewEncoder(w).Encode(workflows); err != nil {
		logging.LogError("Failed to encode ListWorkflows response for user %s: %v", userID, err)
	}
	logging.LogInfo("ListWorkflows for user '%s' completed successfully. Found %d workflows.", claims.Username, len(workflows))
}

// UpdateWorkflow handles the PUT /workflows/{workflow_id} endpoint
func (h *APIHandler) UpdateWorkflow(w http.ResponseWriter, r *http.Request) {
	workflowID := chi.URLParam(r, "workflow_id")
	logging.LogInfo("Received UpdateWorkflow request for workflow: %s", workflowID)

	if workflowID == "" {
		logging.LogError("UpdateWorkflow failed: Workflow ID cannot be empty in path")
		http.Error(w, "Workflow ID cannot be empty in path", http.StatusBadRequest)
		return
	}

	var req models.CreateWorkflowRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		logging.LogError("Failed to decode UpdateWorkflow request body for %s: %v", workflowID, err)
		http.Error(w, "Invalid request payload: "+err.Error(), http.StatusBadRequest)
		return
	}
	defer r.Body.Close()

	// Validate basic presence of workflow ID
	if req.Definition.WorkflowID == "" {
		req.Definition.WorkflowID = workflowID // Use the workflow ID from URL if not provided in body
	} else if req.Definition.WorkflowID != workflowID {
		logging.LogError("UpdateWorkflow failed: Workflow ID in body (%s) does not match URL (%s)", req.Definition.WorkflowID, workflowID)
		http.Error(w, "Workflow ID in request body must match URL parameter", http.StatusBadRequest)
		return
	}

	// Get user from JWT token
	claims, ok := GetUserFromContext(r.Context())
	if !ok {
		logging.LogError("UpdateWorkflow failed for %s: Unable to get user from context", workflowID)
		http.Error(w, "Authentication error", http.StatusUnauthorized)
		return
	}

	// Set UserID from JWT token (override any value in request)
	req.Definition.UserID = fmt.Sprintf("%d", claims.UserID)

	// Call the WorkflowManager to update the workflow
	_, err := h.WorkflowManager.UpdateWorkflow(r.Context(), &req.Definition)
	if err != nil {
		logging.LogError("Failed to update workflow %s: %v", workflowID, err)

		if err.Error() == fmt.Sprintf("workflow with ID '%s' not found", workflowID) {
			http.Error(w, err.Error(), http.StatusNotFound)
			return
		}

		// For validation errors and other client-side issues
		if strings.Contains(err.Error(), "validation failed") ||
			strings.Contains(err.Error(), "missing") ||
			strings.Contains(err.Error(), "cannot be empty") {
			http.Error(w, fmt.Sprintf("Failed to update workflow: %v", err), http.StatusBadRequest)
			return
		}

		// For other errors (internal server issues)
		http.Error(w, fmt.Sprintf("Failed to update workflow: %v", err), http.StatusInternalServerError)
		return
	}

	// Get the updated workflow to return in response
	updatedWorkflow, err := h.WorkflowManager.GetWorkflow(r.Context(), workflowID)
	if err != nil {
		logging.LogError("Failed to get updated workflow %s for response: %v", workflowID, err)
		http.Error(w, "Workflow updated but failed to retrieve updated definition", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	if err := json.NewEncoder(w).Encode(updatedWorkflow); err != nil {
		logging.LogError("Failed to encode UpdateWorkflow response for ID %s: %v", workflowID, err)
	}
	logging.LogInfo("UpdateWorkflow for %s completed successfully by user %s.", workflowID, claims.Username)
}

// DeleteWorkflow handles the DELETE /workflows/{workflow_id} endpoint
func (h *APIHandler) DeleteWorkflow(w http.ResponseWriter, r *http.Request) {
	workflowID := chi.URLParam(r, "workflow_id")
	logging.LogInfo("Received DeleteWorkflow request for workflow: %s", workflowID)

	if workflowID == "" {
		logging.LogError("DeleteWorkflow failed: Workflow ID cannot be empty in path")
		http.Error(w, "Workflow ID cannot be empty in path", http.StatusBadRequest)
		return
	}

	// Get user from JWT token
	claims, ok := GetUserFromContext(r.Context())
	if !ok {
		logging.LogError("DeleteWorkflow failed for %s: Unable to get user from context", workflowID)
		http.Error(w, "Authentication error", http.StatusUnauthorized)
		return
	}

	// Call the WorkflowManager to delete the workflow
	err := h.WorkflowManager.DeleteWorkflow(r.Context(), workflowID)
	if err != nil {
		logging.LogError("Failed to delete workflow %s: %v", workflowID, err)

		if err.Error() == fmt.Sprintf("workflow with ID '%s' not found", workflowID) {
			http.Error(w, err.Error(), http.StatusNotFound)
			return
		}

		// For other errors (internal server issues)
		http.Error(w, fmt.Sprintf("Failed to delete workflow: %v", err), http.StatusInternalServerError)
		return
	}

	resp := map[string]interface{}{
		"success": true,
		"message": fmt.Sprintf("Workflow '%s' deleted successfully", workflowID),
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	if err := json.NewEncoder(w).Encode(resp); err != nil {
		logging.LogError("Failed to encode DeleteWorkflow response for ID %s: %v", workflowID, err)
	}
	logging.LogInfo("DeleteWorkflow for %s completed successfully by user %s.", workflowID, claims.Username)
}

// TriggerWorkflow handles the POST /workflows/{workflow_id}/trigger endpoint
func (h *APIHandler) TriggerWorkflow(w http.ResponseWriter, r *http.Request) {
	workflowID := chi.URLParam(r, "workflow_id")
	logging.LogInfo("Received TriggerWorkflow request for workflow: %s", workflowID)

	var req models.TriggerWorkflowRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		// Allow empty body for trigger if InitialContext is optional and UserID is provided, or if no body is expected.
		// EOF means empty body, which could be valid if all info is in path or defaults are used.
		if err != io.EOF {
			logging.LogError("Failed to decode TriggerWorkflow request body for %s: %v", workflowID, err)
			http.Error(w, "Invalid request payload: "+err.Error(), http.StatusBadRequest)
			return
		}
		// If body is empty (EOF), req will be zero-valued. InitialContext will be nil.
	}
	defer r.Body.Close()

	// Get user from JWT token
	claims, ok := GetUserFromContext(r.Context())
	if !ok {
		logging.LogError("TriggerWorkflow failed for %s: Unable to get user from context", workflowID)
		http.Error(w, "Authentication error", http.StatusUnauthorized)
		return
	}

	// Set UserID from JWT token (override any value in request)
	userID := fmt.Sprintf("%d", claims.UserID)

	// Create and start the workflow instance
	instance, err := h.StateManager.CreateWorkflowInstance(r.Context(), workflowID, userID, req.InitialContext)
	if err != nil {
		// Determine appropriate error code based on err from StateManager
		// e.g., if workflow definition not found by StateManager (which calls WorkflowManager)
		logging.LogError("Failed to create workflow instance for workflow '%s': %v", workflowID, err)
		// Check if the error indicates the workflow definition was not found.
		// This requires StateManager or WorkflowManager to return distinguishable errors.
		if err.Error() == fmt.Sprintf("failed to get internal workflow definition '%s': workflow with ID '%s' not found in database", workflowID, workflowID) ||
			err.Error() == fmt.Sprintf("workflow with ID '%s' not found in database", workflowID) { // Simpler check if GetWorkflow returns this directly
			http.Error(w, fmt.Sprintf("Workflow definition '%s' not found", workflowID), http.StatusNotFound)
		} else {
			http.Error(w, fmt.Sprintf("Failed to trigger workflow: %v", err), http.StatusInternalServerError)
		}
		return
	}

	logging.LogInfo("Workflow instance '%s' created for %s, waiting for completion...", instance.InstanceID, workflowID)

	// Wait for the workflow to complete (with a 10 minute timeout)
	result, err := h.StateManager.WaitForWorkflowCompletion(r.Context(), instance.InstanceID, 600)
	if err != nil {
		logging.LogError("Workflow execution failed or timed out for instance %s: %v", instance.InstanceID, err)
		http.Error(w, fmt.Sprintf("Workflow execution failed: %v", err), http.StatusInternalServerError)
		return
	}

	// Return the complete workflow results
	w.Header().Set("Content-Type", "application/json")
	if result.Success {
		w.WriteHeader(http.StatusOK) // 200 OK for successful completion
	} else {
		w.WriteHeader(http.StatusUnprocessableEntity) // 422 for workflow that ran but failed
	}

	if err := json.NewEncoder(w).Encode(result); err != nil {
		logging.LogError("Failed to encode TriggerWorkflow response for instance %s: %v", instance.InstanceID, err)
	}

	logging.LogInfo("TriggerWorkflow for %s (instance %s) completed with status %s by user %s.", workflowID, instance.InstanceID, result.Status, claims.Username)
}

// GetWorkflowStatus handles the GET /instances/{instance_id}/status endpoint
func (h *APIHandler) GetWorkflowStatus(w http.ResponseWriter, r *http.Request) {
	instanceID := chi.URLParam(r, "instance_id") // Use chi.URLParam
	logging.Info(fmt.Sprintf("Received GetWorkflowStatus request for instance: %s", instanceID))

	if instanceID == "" {
		http.Error(w, "Instance ID cannot be empty", http.StatusBadRequest)
		return
	}

	// Use the real StateManager implementation
	resp, err := h.StateManager.GetWorkflowInstanceStatus(r.Context(), instanceID)
	if err != nil {
		logging.LogError("Failed to get workflow status for instance %s: %v", instanceID, err)
		if err.Error() == fmt.Sprintf("workflow instance '%s' not found", instanceID) {
			http.Error(w, err.Error(), http.StatusNotFound)
		} else {
			http.Error(w, fmt.Sprintf("Failed to get workflow status: %v", err), http.StatusInternalServerError)
		}
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	if err := json.NewEncoder(w).Encode(resp); err != nil {
		logging.LogError("Failed to encode GetWorkflowStatus response for instance %s: %v", instanceID, err)
	}
	logging.Info(fmt.Sprintf("GetWorkflowStatus for %s completed", instanceID))
}

// Register handles the POST /auth/register endpoint
func (h *APIHandler) Register(w http.ResponseWriter, r *http.Request) {
	logging.LogInfo("Received Register request")

	var req models.RegisterRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		logging.LogError("Failed to decode register request body: %v", err)
		http.Error(w, "Invalid request payload: "+err.Error(), http.StatusBadRequest)
		return
	}
	defer r.Body.Close()

	// Register user via WorkflowManager
	user, err := h.WorkflowManager.RegisterUser(r.Context(), &req)
	if err != nil {
		logging.LogError("Failed to register user: %v", err)

		// Check for specific error types
		if err.Error() == "user with this username or email already exists" {
			http.Error(w, err.Error(), http.StatusConflict)
			return
		}

		http.Error(w, fmt.Sprintf("Failed to register user: %v", err), http.StatusInternalServerError)
		return
	}

	resp := models.AuthResponse{
		Success: true,
		Message: "User registered successfully",
		User:    user,
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	if err := json.NewEncoder(w).Encode(resp); err != nil {
		logging.LogError("Failed to encode Register response: %v", err)
	}
	logging.LogInfo("User '%s' registered successfully", user.Username)
}

// Login handles the POST /auth/login endpoint
func (h *APIHandler) Login(w http.ResponseWriter, r *http.Request) {
	logging.LogInfo("Received Login request")

	var req models.LoginRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		logging.LogError("Failed to decode login request body: %v", err)
		http.Error(w, "Invalid request payload: "+err.Error(), http.StatusBadRequest)
		return
	}
	defer r.Body.Close()

	// Login user via WorkflowManager
	user, token, err := h.WorkflowManager.LoginUser(r.Context(), &req)
	if err != nil {
		logging.LogError("Failed to login user: %v", err)

		// Check for specific error types
		if err.Error() == "invalid username or password" {
			http.Error(w, err.Error(), http.StatusUnauthorized)
			return
		}

		http.Error(w, fmt.Sprintf("Failed to login: %v", err), http.StatusInternalServerError)
		return
	}

	resp := models.AuthResponse{
		Success: true,
		Message: "Login successful",
		Token:   token,
		User:    user,
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	if err := json.NewEncoder(w).Encode(resp); err != nil {
		logging.LogError("Failed to encode Login response: %v", err)
	}
	logging.LogInfo("User '%s' logged in successfully", user.Username)
}

// UpsertDependencies handles the POST /api/dependencies endpoint
func (h *APIHandler) UpsertDependencies(w http.ResponseWriter, r *http.Request) {
	logging.LogInfo("Received UpsertDependencies request")

	// DependencyManager is not implemented - return not implemented
	http.Error(w, "Dependency management not implemented", http.StatusNotImplemented)
}

// GetDependencies handles the GET /api/dependencies endpoint
func (h *APIHandler) GetDependencies(w http.ResponseWriter, r *http.Request) {
	logging.LogInfo("Received GetDependencies request")

	// DependencyManager is not implemented - return empty list
	resp := models.GetDependenciesResponse{
		Dependencies: []models.PipPackage{},
		Count:        0,
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	if err := json.NewEncoder(w).Encode(resp); err != nil {
		logging.LogError("Failed to encode GetDependencies response: %v", err)
	}
	logging.LogInfo("GetDependencies completed - returned empty (not implemented).")
}

// GetExecutorStatus handles the GET /executor/status endpoint
func (h *APIHandler) GetExecutorStatus(w http.ResponseWriter, r *http.Request) {
	logging.LogInfo("Received GetExecutorStatus request")

	if h.ExecutionCoordinator == nil {
		http.Error(w, "Executor not available", http.StatusInternalServerError)
		return
	}

	isHealthy := h.ExecutionCoordinator.IsHealthy()
	status := "online"
	if !isHealthy {
		status = "offline"
	}

	// Get worker pool info if available
	var workerPoolInfo map[string]interface{}
	if executor := h.ExecutionCoordinator.GetDirectExecutor(); executor != nil {
		if executor.IsWorkerPoolEnabled() {
			stats := executor.GetWorkerPoolStats()
			workerPoolInfo = map[string]interface{}{
				"enabled": true,
				"stats":   stats,
			}
		} else {
			workerPoolInfo = map[string]interface{}{
				"enabled": false,
			}
		}
	}

	resp := map[string]interface{}{
		"status":      status,
		"healthy":     isHealthy,
		"message":     "Direct Python execution mode",
		"worker_pool": workerPoolInfo,
		"timestamp":   time.Now().UTC().Format(time.RFC3339),
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	json.NewEncoder(w).Encode(resp)
}

// GetWorkerPoolDebug handles the GET /debug/workers endpoint
func (h *APIHandler) GetWorkerPoolDebug(w http.ResponseWriter, r *http.Request) {
	logging.LogInfo("Received GetWorkerPoolDebug request")

	if h.ExecutionCoordinator == nil {
		logging.LogError("GetWorkerPoolDebug failed: ExecutionCoordinator not available")
		http.Error(w, "ExecutionCoordinator not available", http.StatusInternalServerError)
		return
	}

	// Check if direct executor is available
	directExecutor := h.ExecutionCoordinator.GetDirectExecutor()
	if directExecutor == nil {
		resp := map[string]interface{}{
			"status":    "not_available",
			"message":   "Direct executor not initialized",
			"timestamp": time.Now().UTC().Format(time.RFC3339),
		}

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		json.NewEncoder(w).Encode(resp)
		return
	}

	// Get worker pool stats
	var workerPoolInfo map[string]interface{}

	if !directExecutor.IsWorkerPoolEnabled() {
		workerPoolInfo = map[string]interface{}{
			"enabled": false,
			"message": "Worker pool is disabled",
		}
	} else {
		stats := directExecutor.GetWorkerPoolStats()
		config := directExecutor.GetWorkerPoolConfig()

		workerPoolInfo = map[string]interface{}{
			"enabled": true,
			"stats":   stats,
			"config":  config,
		}
	}

	resp := map[string]interface{}{
		"status":      "available",
		"worker_pool": workerPoolInfo,
		"timestamp":   time.Now().UTC().Format(time.RFC3339),
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	if err := json.NewEncoder(w).Encode(resp); err != nil {
		logging.LogError("Failed to encode GetWorkerPoolDebug response: %v", err)
	}
	logging.LogInfo("GetWorkerPoolDebug completed. Pool enabled: %v",
		directExecutor.IsWorkerPoolEnabled())
}

// TestWorkerPoolConnectivity handles POST /debug/workers/test endpoint
func (h *APIHandler) TestWorkerPoolConnectivity(w http.ResponseWriter, r *http.Request) {
	logging.LogInfo("Received TestWorkerPoolConnectivity request")

	if h.ExecutionCoordinator == nil {
		logging.LogError("TestWorkerPoolConnectivity failed: ExecutionCoordinator not available")
		http.Error(w, "ExecutionCoordinator not available", http.StatusInternalServerError)
		return
	}

	// Check if direct executor is available
	directExecutor := h.ExecutionCoordinator.GetDirectExecutor()
	if directExecutor == nil || !directExecutor.IsWorkerPoolEnabled() {
		resp := map[string]interface{}{
			"status":    "not_available",
			"message":   "Worker pool not available for testing",
			"timestamp": time.Now().UTC().Format(time.RFC3339),
		}

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		json.NewEncoder(w).Encode(resp)
		return
	}

	// Run connectivity test
	start := time.Now()
	testResult := directExecutor.TestWorkerPoolConnectivity()
	duration := time.Since(start)

	resp := map[string]interface{}{
		"status":      "completed",
		"test_result": testResult,
		"duration_ms": duration.Milliseconds(),
		"message":     "Worker pool connectivity test completed",
		"timestamp":   time.Now().UTC().Format(time.RFC3339),
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	if err := json.NewEncoder(w).Encode(resp); err != nil {
		logging.LogError("Failed to encode TestWorkerPoolConnectivity response: %v", err)
	}
	logging.LogInfo("TestWorkerPoolConnectivity completed in %v", duration)
}

// GetNodeTypes handles GET /nodes/types - returns all available node types
func (h *APIHandler) GetNodeTypes(w http.ResponseWriter, r *http.Request) {
	nodeTypes := models.ListNodeTypes()

	resp := map[string]interface{}{
		"node_types": nodeTypes,
		"count":      len(nodeTypes),
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	json.NewEncoder(w).Encode(resp)
}

// SpeedrunNode handles POST /nodes/speedrun - execute node once to discover output schema
func (h *APIHandler) SpeedrunNode(w http.ResponseWriter, r *http.Request) {
	logging.LogInfo("Received SpeedrunNode request")

	var req models.SpeedrunRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid request payload: "+err.Error(), http.StatusBadRequest)
		return
	}
	defer r.Body.Close()

	// Validate request
	if req.NodeType == "" {
		http.Error(w, "node_type is required", http.StatusBadRequest)
		return
	}

	// Get user from context
	claims, ok := GetUserFromContext(r.Context())
	if !ok {
		http.Error(w, "Authentication error", http.StatusUnauthorized)
		return
	}

	// Build execution request
	execReq := &models.NodeExecutionRequest{
		InstanceID:     fmt.Sprintf("speedrun-%d", time.Now().UnixNano()),
		WorkflowID:     "speedrun",
		NodeID:         "speedrun-node",
		NodeType:       req.NodeType,
		FunctionName:   "main", // Default function name for speedrun
		PythonCode:     req.PythonCode,
		Config:         req.Config,
		ResolvedInputs: req.TestInputs,
		UserID:         fmt.Sprintf("%d", claims.UserID),
	}

	// Execute directly using the Python executor
	executor := h.ExecutionCoordinator.GetDirectExecutor()
	if executor == nil {
		http.Error(w, "Executor not available", http.StatusInternalServerError)
		return
	}

	start := time.Now()
	output, execErr, status := executor.ExecutePythonNode(r.Context(), execReq)
	duration := time.Since(start)

	// Build response
	resp := models.SpeedrunResponse{
		Success:         status == models.NodeStatusCompleted,
		Output:          output,
		ExecutionTimeMs: duration.Milliseconds(),
	}

	if execErr != nil {
		resp.ErrorMessage = execErr.Error()
	}

	// Infer schema from output
	if output != nil {
		resp.InferredSchema = inferSchema(output)
	}

	w.Header().Set("Content-Type", "application/json")
	if resp.Success {
		w.WriteHeader(http.StatusOK)
	} else {
		w.WriteHeader(http.StatusUnprocessableEntity)
	}
	json.NewEncoder(w).Encode(resp)

	logging.LogInfo("SpeedrunNode completed in %dms, success=%v", duration.Milliseconds(), resp.Success)
}

// inferSchema infers a JSON schema from a value (for speedrun output)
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
