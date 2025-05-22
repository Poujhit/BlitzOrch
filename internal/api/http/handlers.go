package http

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"time"

	"BlitzOrch/internal/logging"
	"BlitzOrch/internal/types"

	"github.com/go-chi/chi/v5" // Updated import for chi
)

// APIHandler holds the dependencies for API methods
type APIHandler struct {
	// Add dependencies here as core services are built, e.g.:
	// WorkflowManager *workflow_manager.Manager
	// StateManager    *state_manager.Manager
}

// NewAPIHandler creates a new APIHandler instance
func NewAPIHandler() *APIHandler {
	return &APIHandler{}
}

// CreateWorkflow handles the POST /workflows endpoint
func (h *APIHandler) CreateWorkflow(w http.ResponseWriter, r *http.Request) {
	logging.Info("Received CreateWorkflow request")

	var req types.CreateWorkflowRequest
	body, err := io.ReadAll(r.Body)
	if err != nil {
		http.Error(w, "Failed to read request body", http.StatusBadRequest)
		return
	}
	if err := json.Unmarshal(body, &req); err != nil {
		http.Error(w, "Invalid request payload", http.StatusBadRequest)
		return
	}

	// --- Placeholder logic for the API layer ---
	if req.Definition.WorkflowID == "" {
		http.Error(w, "Workflow ID cannot be empty", http.StatusBadRequest)
		return
	}

	resp := types.CreateWorkflowResponse{
		WorkflowID: req.Definition.WorkflowID,
		Success:    true,
		Message:    "Workflow definition received (placeholder success)",
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(resp)
	logging.Info(fmt.Sprintf("CreateWorkflow for %s completed", req.Definition.WorkflowID))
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
