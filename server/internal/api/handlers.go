package api

import (
	"encoding/json"
	"fmt"
	"net/http"

	"blitzorch/internal/callback"
	"blitzorch/internal/config"
	"blitzorch/internal/executor"
	"blitzorch/internal/llm"
	"blitzorch/internal/logging"
	"blitzorch/internal/state"
	"blitzorch/internal/workflow"
)

// APIHandler holds the dependencies for API methods
type APIHandler struct {
	WorkflowManager      *workflow.Manager
	StateManager         *state.Manager
	ExecutionCoordinator *executor.Manager
	CallbackDispatcher   *callback.Dispatcher
	Config               *config.Config
	LLMPausedSessions    *llm.PausedSessionStore
}

// NewAPIHandler creates a new APIHandler instance
func NewAPIHandler(wm *workflow.Manager, sm *state.Manager, ec *executor.Manager, cfg *config.Config) *APIHandler {
	return &APIHandler{
		WorkflowManager:      wm,
		StateManager:         sm,
		ExecutionCoordinator: ec,
		Config:               cfg,
		LLMPausedSessions:    llm.NewPausedSessionStore(llm.DefaultPausedSessionTTL),
	}
}

// --- Response Helpers (reduce code repetition) ---

// respondJSON sends a JSON response with the given status code
func respondJSON(w http.ResponseWriter, status int, data interface{}) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if data != nil {
		if err := json.NewEncoder(w).Encode(data); err != nil {
			logging.LogError("Failed to encode JSON response: %v", err)
		}
	}
}

// respondError sends an error response with logging
func respondError(w http.ResponseWriter, status int, message string, args ...interface{}) {
	msg := fmt.Sprintf(message, args...)
	logging.LogError(msg)
	http.Error(w, msg, status)
}
