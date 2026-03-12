package api

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"

	"blitzorch/internal/llm"
	"blitzorch/internal/logging"
)

type LLMRunMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

// LLMRunRequest is the request body for POST /llm/run
type LLMRunRequest struct {
	Query    string                 `json:"query"`
	Context  map[string]interface{} `json:"context,omitempty"`
	Messages []LLMRunMessage        `json:"messages,omitempty"`
}

// RunLLM handles POST /llm/run — SSE streaming endpoint for LLM orchestration.
func (h *APIHandler) RunLLM(w http.ResponseWriter, r *http.Request) {
	// Parse request
	var req LLMRunRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondError(w, http.StatusBadRequest, "Invalid request body: %v", err)
		return
	}

	if req.Query == "" {
		respondError(w, http.StatusBadRequest, "Query is required")
		return
	}

	history := make([]llm.ChatMessage, 0, len(req.Messages))
	for _, msg := range req.Messages {
		role := strings.TrimSpace(msg.Role)
		content := strings.TrimSpace(msg.Content)
		if content == "" {
			continue
		}
		if role != "user" && role != "assistant" {
			continue
		}
		history = append(history, llm.ChatMessage{
			Role:    role,
			Content: content,
		})
	}

	// Get config
	cfg := h.Config
	if cfg == nil {
		respondError(w, http.StatusInternalServerError, "LLM configuration not available")
		return
	}

	if cfg.LLMApiKey == "" {
		respondError(w, http.StatusServiceUnavailable, "LLM API key not configured. Set ORCHESTRATOR_LLM_API_KEY environment variable.")
		return
	}

	// Create provider
	provider, err := llm.NewProvider(cfg)
	if err != nil {
		respondError(w, http.StatusInternalServerError, "Failed to initialize LLM provider: %v", err)
		return
	}

	// Create dispatcher with existing managers
	dispatcher := llm.NewDispatcher(
		h.WorkflowManager,
		h.StateManager,
		h.ExecutionCoordinator,
		nil, // NATS client — will be wired when available
	)

	// Create orchestrator
	orchestrator := llm.NewOrchestrator(cfg, provider, dispatcher)

	// Set up SSE
	flusher, ok := w.(http.Flusher)
	if !ok {
		respondError(w, http.StatusInternalServerError, "Streaming not supported")
		return
	}

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.WriteHeader(http.StatusOK)
	flusher.Flush()

	// Create event channel
	eventCh := make(chan llm.Event, 32)

	// Get user from JWT token
	userID := ""
	if claims, ok := GetUserFromContext(r.Context()); ok {
		userID = fmt.Sprintf("%d", claims.UserID)
	}

	// Run orchestrator in a goroutine
	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()

	go func() {
		defer close(eventCh)
		orchestrator.Run(ctx, req.Query, history, userID, eventCh)
	}()

	// Stream events as SSE
	for event := range eventCh {
		data, err := json.Marshal(event)
		if err != nil {
			logging.LogError("Failed to marshal SSE event: %v", err)
			continue
		}

		_, writeErr := fmt.Fprintf(w, "data: %s\n\n", data)
		if writeErr != nil {
			logging.LogError("SSE write error (client disconnected?): %v", writeErr)
			cancel()
			return
		}
		flusher.Flush()
	}

	// Send done event
	fmt.Fprintf(w, "data: {\"type\": \"done\"}\n\n")
	flusher.Flush()
}
