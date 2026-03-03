package api

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"

	"blitzorch/internal/logging"
	"blitzorch/internal/models"
	"blitzorch/internal/state"

	"github.com/go-chi/chi/v5"
)

// CreateWorkflow handles the POST /workflows endpoint
func (h *APIHandler) CreateWorkflow(w http.ResponseWriter, r *http.Request) {
	logging.LogInfo("Received CreateWorkflow request")

	var req models.CreateWorkflowRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondError(w, http.StatusBadRequest, "Invalid request payload: %v", err)
		return
	}
	defer r.Body.Close()

	// Validate basic presence of workflow ID
	if req.Definition.WorkflowID == "" {
		respondError(w, http.StatusBadRequest, "CreateWorkflow failed: Workflow ID cannot be empty")
		return
	}

	// Get user from JWT token
	claims, ok := GetUserFromContext(r.Context())
	if !ok {
		respondError(w, http.StatusUnauthorized, "CreateWorkflow failed: Unable to get user from context")
		return
	}

	// Set UserID from JWT token (override any value in request)
	req.Definition.UserID = fmt.Sprintf("%d", claims.UserID)

	// Call the WorkflowManager to create and save the definition
	_, err := h.WorkflowManager.CreateWorkflow(r.Context(), &req.Definition)
	if err != nil {
		if err.Error() == fmt.Sprintf("workflow with ID '%s' already exists", req.Definition.WorkflowID) {
			respondError(w, http.StatusConflict, "Workflow with ID '%s' already exists", req.Definition.WorkflowID)
			return
		}
		respondError(w, http.StatusInternalServerError, "Failed to create workflow %s: %v", req.Definition.WorkflowID, err)
		return
	}

	resp := models.CreateWorkflowResponse{
		WorkflowID: req.Definition.WorkflowID,
		Success:    true,
		Message:    "Workflow definition successfully created.",
	}

	respondJSON(w, http.StatusCreated, resp)
	logging.LogInfo("CreateWorkflow for %s completed successfully by user %s.", req.Definition.WorkflowID, claims.Username)
}

// GetWorkflowByID handles the GET /workflows/{workflow_id} endpoint
func (h *APIHandler) GetWorkflowByID(w http.ResponseWriter, r *http.Request) {
	workflowID := chi.URLParam(r, "workflow_id")
	logging.LogInfo("Received GetWorkflowByID request for workflow: %s", workflowID)

	if workflowID == "" {
		respondError(w, http.StatusBadRequest, "GetWorkflowByID failed: Workflow ID cannot be empty in path")
		return
	}

	// WorkflowManager.GetWorkflow now returns *models.WorkflowDefinition directly
	apiDefinition, err := h.WorkflowManager.GetWorkflow(r.Context(), workflowID)
	if err != nil {
		if err.Error() == fmt.Sprintf("workflow with ID '%s' not found in database", workflowID) {
			respondError(w, http.StatusNotFound, "Workflow with ID '%s' not found", workflowID)
		} else {
			respondError(w, http.StatusInternalServerError, "Failed to get workflow '%s': %v", workflowID, err)
		}
		return
	}

	respondJSON(w, http.StatusOK, apiDefinition)
	logging.LogInfo("GetWorkflowByID for '%s' completed successfully.", workflowID)
}

// ListWorkflows handles the GET /workflows endpoint
func (h *APIHandler) ListWorkflows(w http.ResponseWriter, r *http.Request) {
	logging.LogInfo("Received ListWorkflows request")

	// Get user from JWT token
	claims, ok := GetUserFromContext(r.Context())
	if !ok {
		respondError(w, http.StatusUnauthorized, "ListWorkflows failed: Unable to get user from context")
		return
	}

	// Set UserID from JWT token
	userID := fmt.Sprintf("%d", claims.UserID)

	// Get workflows for the user
	workflows, err := h.WorkflowManager.ListWorkflows(r.Context(), userID)
	if err != nil {
		respondError(w, http.StatusInternalServerError, "Failed to list workflows for user '%s': %v", userID, err)
		return
	}

	respondJSON(w, http.StatusOK, workflows)
	logging.LogInfo("ListWorkflows for user '%s' completed successfully. Found %d workflows.", claims.Username, len(workflows))
}

// UpdateWorkflow handles the PUT /workflows/{workflow_id} endpoint
func (h *APIHandler) UpdateWorkflow(w http.ResponseWriter, r *http.Request) {
	workflowID := chi.URLParam(r, "workflow_id")
	logging.LogInfo("Received UpdateWorkflow request for workflow: %s", workflowID)

	if workflowID == "" {
		respondError(w, http.StatusBadRequest, "UpdateWorkflow failed: Workflow ID cannot be empty in path")
		return
	}

	var req models.CreateWorkflowRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondError(w, http.StatusBadRequest, "Failed to decode UpdateWorkflow request body for %s: %v", workflowID, err)
		return
	}
	defer r.Body.Close()

	// Validate basic presence of workflow ID
	if req.Definition.WorkflowID == "" {
		req.Definition.WorkflowID = workflowID // Use the workflow ID from URL if not provided in body
	} else if req.Definition.WorkflowID != workflowID {
		respondError(w, http.StatusBadRequest, "UpdateWorkflow failed: Workflow ID in body (%s) does not match URL (%s)", req.Definition.WorkflowID, workflowID)
		return
	}

	// Get user from JWT token
	claims, ok := GetUserFromContext(r.Context())
	if !ok {
		respondError(w, http.StatusUnauthorized, "UpdateWorkflow failed for %s: Unable to get user from context", workflowID)
		return
	}

	// Set UserID from JWT token (override any value in request)
	req.Definition.UserID = fmt.Sprintf("%d", claims.UserID)

	// Call the WorkflowManager to update the workflow
	_, err := h.WorkflowManager.UpdateWorkflow(r.Context(), &req.Definition)
	if err != nil {
		if err.Error() == fmt.Sprintf("workflow with ID '%s' not found", workflowID) {
			respondError(w, http.StatusNotFound, "Workflow with ID '%s' not found", workflowID)
			return
		}
		if strings.Contains(err.Error(), "validation failed") ||
			strings.Contains(err.Error(), "missing") ||
			strings.Contains(err.Error(), "cannot be empty") {
			respondError(w, http.StatusBadRequest, "Failed to update workflow %s: %v", workflowID, err)
			return
		}
		respondError(w, http.StatusInternalServerError, "Failed to update workflow %s: %v", workflowID, err)
		return
	}

	// Get the updated workflow to return in response
	updatedWorkflow, err := h.WorkflowManager.GetWorkflow(r.Context(), workflowID)
	if err != nil {
		respondError(w, http.StatusInternalServerError, "Workflow updated but failed to retrieve updated definition for %s: %v", workflowID, err)
		return
	}

	respondJSON(w, http.StatusOK, updatedWorkflow)
	logging.LogInfo("UpdateWorkflow for %s completed successfully by user %s.", workflowID, claims.Username)
}

// DeleteWorkflow handles the DELETE /workflows/{workflow_id} endpoint
func (h *APIHandler) DeleteWorkflow(w http.ResponseWriter, r *http.Request) {
	workflowID := chi.URLParam(r, "workflow_id")
	logging.LogInfo("Received DeleteWorkflow request for workflow: %s", workflowID)

	if workflowID == "" {
		respondError(w, http.StatusBadRequest, "DeleteWorkflow failed: Workflow ID cannot be empty in path")
		return
	}

	// Get user from JWT token
	claims, ok := GetUserFromContext(r.Context())
	if !ok {
		respondError(w, http.StatusUnauthorized, "DeleteWorkflow failed for %s: Unable to get user from context", workflowID)
		return
	}

	// Call the WorkflowManager to delete the workflow
	err := h.WorkflowManager.DeleteWorkflow(r.Context(), workflowID)
	if err != nil {
		if err.Error() == fmt.Sprintf("workflow with ID '%s' not found", workflowID) {
			respondError(w, http.StatusNotFound, "Workflow with ID '%s' not found", workflowID)
			return
		}
		respondError(w, http.StatusInternalServerError, "Failed to delete workflow %s: %v", workflowID, err)
		return
	}

	resp := map[string]interface{}{
		"success": true,
		"message": fmt.Sprintf("Workflow '%s' deleted successfully", workflowID),
	}

	respondJSON(w, http.StatusOK, resp)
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
			respondError(w, http.StatusBadRequest, "Failed to decode TriggerWorkflow request body for %s: %v", workflowID, err)
			return
		}
		// If body is empty (EOF), req will be zero-valued. InitialContext will be nil.
	}
	defer r.Body.Close()

	// Get user from JWT token
	claims, ok := GetUserFromContext(r.Context())
	if !ok {
		respondError(w, http.StatusUnauthorized, "TriggerWorkflow failed for %s: Unable to get user from context", workflowID)
		return
	}

	// Set UserID from JWT token (override any value in request)
	userID := fmt.Sprintf("%d", claims.UserID)

	// Determine invocation mode (default: sync for backward compatibility)
	invocationMode := "sync"
	if req.InvocationMode == "async" {
		invocationMode = "async"
	}

	// Build trigger options
	callerCtx := models.CallerContext{
		Type:        models.CallerUser,
		UserID:      userID,
		CallbackURL: req.CallbackURL,
	}

	// Create and start the workflow instance
	instance, err := h.StateManager.CreateAndStartWorkflowInstance(
		r.Context(), workflowID, userID, req.InitialContext,
		state.WithInvocationMode(invocationMode),
		state.WithCallerContext(callerCtx),
	)
	if err != nil {
		if err.Error() == fmt.Sprintf("failed to get internal workflow definition '%s': workflow with ID '%s' not found in database", workflowID, workflowID) ||
			err.Error() == fmt.Sprintf("workflow with ID '%s' not found in database", workflowID) {
			respondError(w, http.StatusNotFound, "Workflow definition '%s' not found", workflowID)
		} else {
			respondError(w, http.StatusInternalServerError, "Failed to trigger workflow '%s': %v", workflowID, err)
		}
		return
	}

	// Async mode: return immediately with 202 Accepted
	if invocationMode == "async" {
		// Subscribe callback dispatcher if a callback URL is provided
		if req.CallbackURL != "" && h.CallbackDispatcher != nil {
			go h.CallbackDispatcher.WatchInstance(instance.InstanceID)
		}

		resp := models.AsyncTriggerResponse{
			InstanceID: instance.InstanceID,
			WorkflowID: workflowID,
			Status:     "RUNNING",
			Message:    "Workflow triggered asynchronously. Use GET /instances/{instance_id}/status to poll, or GET /instances/{instance_id}/stream for live updates.",
		}
		respondJSON(w, http.StatusAccepted, resp)
		logging.LogInfo("TriggerWorkflow (async) for %s, instance %s by user %s.", workflowID, instance.InstanceID, claims.Username)
		return
	}

	// Sync mode: wait for completion (existing behavior)
	logging.LogInfo("Workflow instance '%s' created for %s, waiting for completion...", instance.InstanceID, workflowID)

	// Wait for the workflow to complete (with a 10 minute timeout)
	result, err := h.StateManager.WaitForWorkflowCompletion(r.Context(), instance.InstanceID, 600)
	if err != nil {
		respondError(w, http.StatusInternalServerError, "Workflow execution failed or timed out for instance %s: %v", instance.InstanceID, err)
		return
	}

	// Return the complete workflow results
	if result.Success {
		respondJSON(w, http.StatusOK, result) // 200 OK for successful completion
	} else {
		respondJSON(w, http.StatusUnprocessableEntity, result) // 422 for workflow that ran but failed
	}
	logging.LogInfo("TriggerWorkflow for %s (instance %s) completed with status %s by user %s.", workflowID, instance.InstanceID, result.Status, claims.Username)
}

// GetWorkflowStatus handles the GET /instances/{instance_id}/status endpoint
func (h *APIHandler) GetWorkflowStatus(w http.ResponseWriter, r *http.Request) {
	instanceID := chi.URLParam(r, "instance_id") // Use chi.URLParam
	logging.Info(fmt.Sprintf("Received GetWorkflowStatus request for instance: %s", instanceID))

	if instanceID == "" {
		respondError(w, http.StatusBadRequest, "GetWorkflowStatus failed: Instance ID cannot be empty")
		return
	}

	// Use the real StateManager implementation
	resp, err := h.StateManager.GetWorkflowInstanceStatus(r.Context(), instanceID)
	if err != nil {
		if err.Error() == fmt.Sprintf("workflow instance '%s' not found", instanceID) {
			respondError(w, http.StatusNotFound, "Workflow instance '%s' not found", instanceID)
		} else {
			respondError(w, http.StatusInternalServerError, "Failed to get workflow status for instance %s: %v", instanceID, err)
		}
		return
	}

	respondJSON(w, http.StatusOK, resp)
	logging.Info(fmt.Sprintf("GetWorkflowStatus for %s completed", instanceID))
}

// ListWorkflowRuns handles the GET /workflows/{workflow_id}/runs endpoint
func (h *APIHandler) ListWorkflowRuns(w http.ResponseWriter, r *http.Request) {
	workflowID := chi.URLParam(r, "workflow_id")
	logging.LogInfo("Received ListWorkflowRuns request for workflow: %s", workflowID)

	if workflowID == "" {
		respondError(w, http.StatusBadRequest, "ListWorkflowRuns failed: Workflow ID cannot be empty")
		return
	}

	// Get user from JWT token
	claims, ok := GetUserFromContext(r.Context())
	if !ok {
		respondError(w, http.StatusUnauthorized, "ListWorkflowRuns failed: Unable to get user from context")
		return
	}
	userID := fmt.Sprintf("%d", claims.UserID)

	executions, err := h.WorkflowManager.ListExecutionsByWorkflow(r.Context(), workflowID, userID)
	if err != nil {
		respondError(w, http.StatusInternalServerError, "Failed to list runs for workflow '%s': %v", workflowID, err)
		return
	}

	respondJSON(w, http.StatusOK, executions)
	logging.LogInfo("ListWorkflowRuns for '%s' returned %d runs.", workflowID, len(executions))
}

// GetRun handles the GET /runs/{instance_id} endpoint
func (h *APIHandler) GetRun(w http.ResponseWriter, r *http.Request) {
	instanceID := chi.URLParam(r, "instance_id")
	logging.LogInfo("Received GetRun request for instance: %s", instanceID)

	if instanceID == "" {
		respondError(w, http.StatusBadRequest, "GetRun failed: Instance ID cannot be empty")
		return
	}

	execution, err := h.WorkflowManager.GetExecution(r.Context(), instanceID)
	if err != nil {
		if strings.Contains(err.Error(), "not found") {
			respondError(w, http.StatusNotFound, "Run '%s' not found", instanceID)
		} else {
			respondError(w, http.StatusInternalServerError, "Failed to get run '%s': %v", instanceID, err)
		}
		return
	}

	respondJSON(w, http.StatusOK, execution)
	logging.LogInfo("GetRun for '%s' completed.", instanceID)
}
