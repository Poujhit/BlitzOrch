package http

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"time"

	"BlitzOrch/internal/core/types"
	"BlitzOrch/internal/core/workflow_manager"
	"BlitzOrch/internal/logging"

	"github.com/go-chi/chi/v5"
)

// APIHandler holds the dependencies for API methods
type APIHandler struct {
	// Add dependencies here as core services are built, e.g.:
	WorkflowManager *workflow_manager.Manager
	// StateManager    *state_manager.Manager
}

// NewAPIHandler creates a new APIHandler instance
func NewAPIHandler(wm *workflow_manager.Manager) *APIHandler {
	return &APIHandler{
		WorkflowManager: wm,
	}
}

// CreateWorkflow handles the POST /workflows endpoint
func (h *APIHandler) CreateWorkflow(w http.ResponseWriter, r *http.Request) {
	logging.LogInfo("Received CreateWorkflow request")

	var req types.CreateWorkflowRequest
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
	if req.Definition.UserID == "" {
		logging.LogError("CreateWorkflow failed: User ID cannot be empty")
		http.Error(w, "User ID cannot be empty", http.StatusBadRequest)
		return
	}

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

	resp := types.CreateWorkflowResponse{
		WorkflowID: req.Definition.WorkflowID,
		Success:    true,
		Message:    "Workflow definition successfully created.",
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated) // 201 Created
	if err := json.NewEncoder(w).Encode(resp); err != nil {
		logging.LogError("Failed to encode CreateWorkflow response for ID %s: %v", req.Definition.WorkflowID, err)
	}
	logging.LogInfo("CreateWorkflow for %s completed successfully.", req.Definition.WorkflowID)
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

	// WorkflowManager.GetWorkflow now returns *types.WorkflowDefinition directly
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

	// No longer need a separate conversion step here as GetWorkflow returns the API definition

	// Create a response structure if needed, or directly send apiDefinition
	// Assuming we send the apiDefinition directly as per CreateWorkflow input structure.
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	if err := json.NewEncoder(w).Encode(apiDefinition); err != nil {
		logging.LogError("Failed to encode GetWorkflowByID response for ID %s: %v", workflowID, err)
	}
	logging.LogInfo("GetWorkflowByID for '%s' completed successfully.", workflowID)
}

// TriggerWorkflow handles the POST /workflows/{workflow_id}/trigger endpoint
func (h *APIHandler) TriggerWorkflow(w http.ResponseWriter, r *http.Request) {
	workflowID := chi.URLParam(r, "workflow_id") // Use chi.URLParam
	logging.Info(fmt.Sprintf("Received TriggerWorkflow request for workflow: %s", workflowID))

	var req types.TriggerWorkflowRequest
	body, err := io.ReadAll(r.Body)
	if err != nil {
		http.Error(w, "Failed to read request body", http.StatusBadRequest)
		return
	}
	if err := json.Unmarshal(body, &req); err != nil {
		if err.Error() != "EOF" {
			http.Error(w, "Invalid request payload", http.StatusBadRequest)
			return
		}
	}
	req.WorkflowID = workflowID // Ensure workflow_id from path is used

	// --- Placeholder logic for the API layer ---
	instanceID := fmt.Sprintf("%s-%d", workflowID, time.Now().UnixNano())

	resp := types.TriggerWorkflowResponse{
		InstanceID: instanceID,
		Success:    true,
		Message:    "Workflow trigger received (placeholder success)",
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(resp)
	logging.Info(fmt.Sprintf("TriggerWorkflow for %s (instance %s) completed", workflowID, instanceID))
}

// GetWorkflowStatus handles the GET /instances/{instance_id}/status endpoint
func (h *APIHandler) GetWorkflowStatus(w http.ResponseWriter, r *http.Request) {
	instanceID := chi.URLParam(r, "instance_id") // Use chi.URLParam
	logging.Info(fmt.Sprintf("Received GetWorkflowStatus request for instance: %s", instanceID))

	// --- Placeholder logic for the API layer ---
	if instanceID == "" {
		http.Error(w, "Instance ID cannot be empty", http.StatusBadRequest)
		return
	}

	// Mock data for demonstration
	mockTaskStatuses := map[string]types.TaskStatus{
		"fetch_data": {
			Status:        "COMPLETED",
			Message:       "Data fetched successfully",
			Outputs:       map[string]string{"raw_data_file": "/tmp/raw.csv"},
			StartTimeUnix: time.Now().Add(-5 * time.Minute).Unix(),
			EndTimeUnix:   time.Now().Add(-4 * time.Minute).Unix(),
		},
		"clean_data": {
			Status:        "RUNNING",
			Message:       "Cleaning in progress",
			Outputs:       map[string]string{},
			StartTimeUnix: time.Now().Add(-3 * time.Minute).Unix(),
			EndTimeUnix:   0, // Still running
		},
		"analyze_data_placeholder": { // Mock agentic task
			Status:        "PENDING",
			Message:       "Waiting for cleaning to complete",
			Outputs:       map[string]string{},
			StartTimeUnix: 0,
			EndTimeUnix:   0,
		},
	}

	resp := types.GetWorkflowStatusResponse{
		InstanceID:    instanceID,
		WorkflowID:    "mock-workflow-id-123", // Dummy workflow ID
		CurrentStatus: "RUNNING",              // Dummy status
		TaskStatuses:  mockTaskStatuses,
		HistoricalLog: "Workflow instance started.\nTask 'fetch_data' completed.\nTask 'clean_data' started.",
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(resp)
	logging.Info(fmt.Sprintf("GetWorkflowStatus for %s completed", instanceID))
}
