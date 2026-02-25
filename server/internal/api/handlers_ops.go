package api

import (
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"blitzorch/internal/logging"
	"blitzorch/internal/models"
)

// UpsertDependencies handles the POST /api/dependencies endpoint.
// Saves packages to the DB then publishes them to NATS so workers install immediately.
func (h *APIHandler) UpsertDependencies(w http.ResponseWriter, r *http.Request) {
	logging.LogInfo("Received UpsertDependencies request")

	var req models.UpsertDependenciesRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondError(w, http.StatusBadRequest, "UpsertDependencies: invalid request body: %v", err)
		return
	}
	defer r.Body.Close()

	if len(req.Dependencies) == 0 {
		respondError(w, http.StatusBadRequest, "UpsertDependencies: at least one dependency required")
		return
	}

	// 1. Persist to DB
	if err := h.WorkflowManager.UpsertDependencies(r.Context(), req.Dependencies); err != nil {
		respondError(w, http.StatusInternalServerError, "UpsertDependencies: DB error: %v", err)
		return
	}

	// 2. Publish to NATS so workers install the packages immediately on the shared PVC
	installTriggered := false
	if nc := h.ExecutionCoordinator.GetNATSClient(); nc != nil && nc.IsConnected() {
		packageNames := make([]string, 0, len(req.Dependencies))
		for _, pkg := range req.Dependencies {
			spec := pkg.Name
			if pkg.Version != "" {
				spec += pkg.Version
			}
			packageNames = append(packageNames, spec)
		}
		if err := nc.InstallDependencies(r.Context(), packageNames); err != nil {
			// Log but don't fail the request — packages are saved in DB,
			// workers will pick them up on next pod restart if NATS fails.
			logging.LogError("UpsertDependencies: NATS install failed (packages saved to DB): %v", err)
		} else {
			installTriggered = true
		}
	}

	resp := models.UpsertDependenciesResponse{
		Success:          true,
		Message:          fmt.Sprintf("%d dependency/dependencies saved", len(req.Dependencies)),
		DependencyCount:  len(req.Dependencies),
		RestartTriggered: installTriggered,
	}

	respondJSON(w, http.StatusOK, resp)
	logging.LogInfo("UpsertDependencies: saved %d packages, NATS install triggered: %v",
		len(req.Dependencies), installTriggered)
}

// GetDependencies handles the GET /api/dependencies endpoint
func (h *APIHandler) GetDependencies(w http.ResponseWriter, r *http.Request) {
	logging.LogInfo("Received GetDependencies request")

	packages, err := h.WorkflowManager.GetDependencies(r.Context())
	if err != nil {
		respondError(w, http.StatusInternalServerError, "GetDependencies: %v", err)
		return
	}

	resp := models.GetDependenciesResponse{
		Dependencies: packages,
		Count:        len(packages),
	}

	respondJSON(w, http.StatusOK, resp)
	logging.LogInfo("GetDependencies: returned %d packages", len(packages))
}

// GetExecutorStatus handles the GET /executor/status endpoint
func (h *APIHandler) GetExecutorStatus(w http.ResponseWriter, r *http.Request) {
	logging.LogInfo("Received GetExecutorStatus request")

	if h.ExecutionCoordinator == nil {
		respondError(w, http.StatusInternalServerError, "GetExecutorStatus failed: Executor not available")
		return
	}

	isHealthy := h.ExecutionCoordinator.IsHealthy()
	status := "online"
	if !isHealthy {
		status = "offline"
	}

	// Get NATS connection info
	var natsInfo map[string]interface{}
	if natsClient := h.ExecutionCoordinator.GetNATSClient(); natsClient != nil {
		natsInfo = map[string]interface{}{
			"connected": natsClient.IsConnected(),
		}
	} else {
		natsInfo = map[string]interface{}{
			"connected": false,
			"message":   "NATS client not initialized",
		}
	}

	resp := map[string]interface{}{
		"status":    status,
		"healthy":   isHealthy,
		"message":   "NATS-based Python execution mode",
		"nats":      natsInfo,
		"timestamp": time.Now().UTC().Format(time.RFC3339),
	}

	respondJSON(w, http.StatusOK, resp)
}

// GetWorkerPoolDebug handles the GET /debug/workers endpoint
func (h *APIHandler) GetWorkerPoolDebug(w http.ResponseWriter, r *http.Request) {
	logging.LogInfo("Received GetWorkerPoolDebug request")

	if h.ExecutionCoordinator == nil {
		respondError(w, http.StatusInternalServerError, "GetWorkerPoolDebug failed: ExecutionCoordinator not available")
		return
	}

	natsClient := h.ExecutionCoordinator.GetNATSClient()
	if natsClient == nil {
		resp := map[string]interface{}{
			"status":    "not_available",
			"message":   "NATS client not initialized — Python workers unavailable",
			"timestamp": time.Now().UTC().Format(time.RFC3339),
		}
		respondJSON(w, http.StatusOK, resp)
		return
	}

	resp := map[string]interface{}{
		"status":         "available",
		"nats_connected": natsClient.IsConnected(),
		"message":        "Python workers connected via NATS. Workers are external K8s pods.",
		"timestamp":      time.Now().UTC().Format(time.RFC3339),
	}

	respondJSON(w, http.StatusOK, resp)
	logging.LogInfo("GetWorkerPoolDebug completed. NATS connected: %v", natsClient.IsConnected())
}

// TestWorkerPoolConnectivity handles POST /debug/workers/test endpoint
func (h *APIHandler) TestWorkerPoolConnectivity(w http.ResponseWriter, r *http.Request) {
	logging.LogInfo("Received TestWorkerPoolConnectivity request")

	if h.ExecutionCoordinator == nil {
		respondError(w, http.StatusInternalServerError, "TestWorkerPoolConnectivity failed: ExecutionCoordinator not available")
		return
	}

	natsClient := h.ExecutionCoordinator.GetNATSClient()
	if natsClient == nil || !natsClient.IsConnected() {
		resp := map[string]interface{}{
			"status":    "not_available",
			"message":   "NATS not connected — cannot test worker connectivity",
			"timestamp": time.Now().UTC().Format(time.RFC3339),
		}
		respondJSON(w, http.StatusOK, resp)
		return
	}

	resp := map[string]interface{}{
		"status":         "connected",
		"nats_connected": true,
		"message":        "NATS connection is active. Worker connectivity depends on external worker pods.",
		"timestamp":      time.Now().UTC().Format(time.RFC3339),
	}

	respondJSON(w, http.StatusOK, resp)
	logging.LogInfo("TestWorkerPoolConnectivity completed")
}

// GetNodeTypes handles GET /nodes/types - returns all available node types
func (h *APIHandler) GetNodeTypes(w http.ResponseWriter, r *http.Request) {
	nodeTypes := models.ListNodeTypes()

	resp := map[string]interface{}{
		"node_types": nodeTypes,
		"count":      len(nodeTypes),
	}

	respondJSON(w, http.StatusOK, resp)
}

// SpeedrunNode handles POST /nodes/speedrun - execute node once to discover output schema
func (h *APIHandler) SpeedrunNode(w http.ResponseWriter, r *http.Request) {
	logging.LogInfo("Received SpeedrunNode request")

	var req models.SpeedrunRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondError(w, http.StatusBadRequest, "SpeedrunNode: Invalid request payload: %v", err)
		return
	}
	defer r.Body.Close()

	// Validate request
	if req.NodeType == "" {
		respondError(w, http.StatusBadRequest, "SpeedrunNode: node_type is required")
		return
	}

	// Get user from context
	claims, ok := GetUserFromContext(r.Context())
	if !ok {
		respondError(w, http.StatusUnauthorized, "SpeedrunNode: Unable to get user from context")
		return
	}
	userID := fmt.Sprintf("%d", claims.UserID)

	if h.ExecutionCoordinator == nil {
		respondError(w, http.StatusInternalServerError, "SpeedrunNode: Executor not available")
		return
	}

	result, err := h.ExecutionCoordinator.Speedrun(r.Context(), req, userID)
	if err != nil {
		respondError(w, http.StatusInternalServerError, "Speedrun execution failed: %v", err)
		return
	}

	if result.Success {
		respondJSON(w, http.StatusOK, result)
	} else {
		respondJSON(w, http.StatusUnprocessableEntity, result)
	}

	logging.LogInfo("SpeedrunNode completed in %dms, success=%v", result.ExecutionTimeMs, result.Success)
}
