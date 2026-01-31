package api

import (
	"encoding/json"
	"fmt"
	"net/http"
	"regexp"
	"time"

	"blitzorch/internal/logging"
	"blitzorch/internal/models"
)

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

	respondJSON(w, http.StatusOK, resp)
	logging.LogInfo("GetDependencies completed - returned empty (not implemented).")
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

	respondJSON(w, http.StatusOK, resp)
}

// GetWorkerPoolDebug handles the GET /debug/workers endpoint
func (h *APIHandler) GetWorkerPoolDebug(w http.ResponseWriter, r *http.Request) {
	logging.LogInfo("Received GetWorkerPoolDebug request")

	if h.ExecutionCoordinator == nil {
		respondError(w, http.StatusInternalServerError, "GetWorkerPoolDebug failed: ExecutionCoordinator not available")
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

		respondJSON(w, http.StatusOK, resp)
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

	respondJSON(w, http.StatusOK, resp)
	logging.LogInfo("GetWorkerPoolDebug completed. Pool enabled: %v",
		directExecutor.IsWorkerPoolEnabled())
}

// TestWorkerPoolConnectivity handles POST /debug/workers/test endpoint
func (h *APIHandler) TestWorkerPoolConnectivity(w http.ResponseWriter, r *http.Request) {
	logging.LogInfo("Received TestWorkerPoolConnectivity request")

	if h.ExecutionCoordinator == nil {
		respondError(w, http.StatusInternalServerError, "TestWorkerPoolConnectivity failed: ExecutionCoordinator not available")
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

		respondJSON(w, http.StatusOK, resp)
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

	respondJSON(w, http.StatusOK, resp)
	logging.LogInfo("TestWorkerPoolConnectivity completed in %v", duration)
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

	// Determine function name
	funcName := "main"
	if req.FunctionName != "" {
		funcName = req.FunctionName
	} else {
		// Heuristic: Auto-detect function name if only one function is defined or try to find a function definition
		re := regexp.MustCompile(`def\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(`)
		matches := re.FindStringSubmatch(req.PythonCode)
		if len(matches) > 1 {
			funcName = matches[1]
		}
	}

	// Build execution request
	execReq := &models.NodeExecutionRequest{
		InstanceID:     fmt.Sprintf("speedrun-%d", time.Now().UnixNano()),
		WorkflowID:     "speedrun",
		NodeID:         "speedrun-node",
		NodeType:       req.NodeType,
		FunctionName:   funcName,
		PythonCode:     req.PythonCode,
		Config:         req.Config,
		ResolvedInputs: req.TestInputs,
		UserID:         fmt.Sprintf("%d", claims.UserID),
	}

	// Execute directly using the Python executor
	executor := h.ExecutionCoordinator.GetDirectExecutor()
	if executor == nil {
		respondError(w, http.StatusInternalServerError, "SpeedrunNode: Executor not available")
		return
	}

	start := time.Now()
	output, execErr, status := executor.ExecuteDirectly(r.Context(), execReq)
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

	if resp.Success {
		respondJSON(w, http.StatusOK, resp)
	} else {
		respondJSON(w, http.StatusUnprocessableEntity, resp)
	}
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
