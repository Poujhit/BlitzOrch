package api

import (
	"context"
	"encoding/json"
	"errors"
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

type LLMRespondRequest struct {
	SessionID string `json:"session_id"`
	Answer    string `json:"answer"`
}

// RunLLM handles POST /llm/run — SSE streaming endpoint for LLM orchestration.
func (h *APIHandler) RunLLM(w http.ResponseWriter, r *http.Request) {
	var req LLMRunRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondError(w, http.StatusBadRequest, "Invalid request body: %v", err)
		return
	}

	query := strings.TrimSpace(req.Query)
	if query == "" {
		respondError(w, http.StatusBadRequest, "Query is required")
		return
	}

	cfg := h.Config
	if cfg == nil {
		respondError(w, http.StatusInternalServerError, "LLM configuration not available")
		return
	}
	if cfg.LLMApiKey == "" {
		respondError(w, http.StatusServiceUnavailable, "LLM API key not configured. Set ORCHESTRATOR_LLM_API_KEY environment variable.")
		return
	}

	provider, err := llm.NewProvider(cfg)
	if err != nil {
		respondError(w, http.StatusInternalServerError, "Failed to initialize LLM provider: %v", err)
		return
	}

	dispatcher := llm.NewDispatcher(
		h.WorkflowManager,
		h.StateManager,
		h.ExecutionCoordinator,
		h.ExecutionCoordinator.GetNATSClient(),
	)
	orchestrator := llm.NewOrchestrator(cfg, provider, dispatcher, h.LLMPausedSessions)

	userID := llmUserIDFromContext(r.Context())
	h.streamLLMEvents(w, r, func(ctx context.Context, eventCh chan<- llm.Event) {
		orchestrator.Run(ctx, query, buildLLMHistory(req.Messages), userID, eventCh)
	})
}

// RespondLLM handles POST /llm/respond — SSE streaming endpoint to resume a paused LLM orchestration session.
func (h *APIHandler) RespondLLM(w http.ResponseWriter, r *http.Request) {
	var req LLMRespondRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondError(w, http.StatusBadRequest, "Invalid request body: %v", err)
		return
	}

	sessionID := strings.TrimSpace(req.SessionID)
	if sessionID == "" {
		respondError(w, http.StatusBadRequest, "session_id is required")
		return
	}

	cfg := h.Config
	if cfg == nil {
		respondError(w, http.StatusInternalServerError, "LLM configuration not available")
		return
	}
	if cfg.LLMApiKey == "" {
		respondError(w, http.StatusServiceUnavailable, "LLM API key not configured. Set ORCHESTRATOR_LLM_API_KEY environment variable.")
		return
	}

	provider, err := llm.NewProvider(cfg)
	if err != nil {
		respondError(w, http.StatusInternalServerError, "Failed to initialize LLM provider: %v", err)
		return
	}

	dispatcher := llm.NewDispatcher(
		h.WorkflowManager,
		h.StateManager,
		h.ExecutionCoordinator,
		h.ExecutionCoordinator.GetNATSClient(),
	)
	orchestrator := llm.NewOrchestrator(cfg, provider, dispatcher, h.LLMPausedSessions)

	userID := llmUserIDFromContext(r.Context())
	session, err := h.LLMPausedSessions.ClaimResume(sessionID, userID, req.Answer)
	if err != nil {
		respondPausedSessionError(w, err)
		return
	}

	h.streamLLMEvents(w, r, func(ctx context.Context, eventCh chan<- llm.Event) {
		orchestrator.Resume(ctx, session, req.Answer, userID, eventCh)
	})
}

func (h *APIHandler) streamLLMEvents(w http.ResponseWriter, r *http.Request, runner func(ctx context.Context, eventCh chan<- llm.Event)) {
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

	eventCh := make(chan llm.Event, 32)
	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()

	go func() {
		defer close(eventCh)
		runner(ctx, eventCh)
	}()

	for event := range eventCh {
		data, err := json.Marshal(event)
		if err != nil {
			logging.LogError("Failed to marshal SSE event: %v", err)
			continue
		}

		if _, writeErr := fmt.Fprintf(w, "data: %s\n\n", data); writeErr != nil {
			logging.LogError("SSE write error (client disconnected?): %v", writeErr)
			cancel()
			return
		}
		flusher.Flush()
	}

	fmt.Fprintf(w, "data: {\"type\": \"done\"}\n\n")
	flusher.Flush()
}

func buildLLMHistory(messages []LLMRunMessage) []llm.ChatMessage {
	history := make([]llm.ChatMessage, 0, len(messages))
	for _, msg := range messages {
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

	return history
}

func llmUserIDFromContext(ctx context.Context) string {
	if claims, ok := GetUserFromContext(ctx); ok {
		return fmt.Sprintf("%d", claims.UserID)
	}

	return ""
}

func respondPausedSessionError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, llm.ErrPausedSessionBlankAnswer):
		respondError(w, http.StatusBadRequest, "Answer is required")
	case errors.Is(err, llm.ErrPausedSessionExpired):
		respondError(w, http.StatusGone, "This clarification session expired. Please ask again.")
	case errors.Is(err, llm.ErrPausedSessionAlreadyResumed):
		respondError(w, http.StatusConflict, "This clarification session has already been resumed.")
	case errors.Is(err, llm.ErrPausedSessionNotFound):
		respondError(w, http.StatusNotFound, "Clarification session not found.")
	default:
		respondError(w, http.StatusInternalServerError, "Failed to resume clarification session: %v", err)
	}
}
