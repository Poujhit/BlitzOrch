package api

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"blitzorch/internal/llm"
	"blitzorch/internal/logging"
	"blitzorch/internal/models"
	"blitzorch/internal/workflow"
)

type LLMRunMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

// LLMRunRequest is the request body for POST /llm/run
type LLMRunRequest struct {
	ThreadID string                 `json:"thread_id"`
	Query    string                 `json:"query"`
	Context  map[string]interface{} `json:"context,omitempty"`
	Messages []LLMRunMessage        `json:"messages,omitempty"`
}

type LLMRespondRequest struct {
	SessionID string `json:"session_id"`
	Answer    string `json:"answer"`
}

type llmThreadRunCollector struct {
	manager  *workflow.Manager
	threadID string
	userID   string
	content  string
	events   []map[string]interface{}
}

// RunLLM handles POST /llm/run — SSE streaming endpoint for LLM orchestration.
func (h *APIHandler) RunLLM(w http.ResponseWriter, r *http.Request) {
	var req LLMRunRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondError(w, http.StatusBadRequest, "Invalid request body: %v", err)
		return
	}

	userID, ok := llmUserIDFromRequest(r)
	if !ok {
		respondError(w, http.StatusUnauthorized, "Unable to get user from context")
		return
	}

	threadID := strings.TrimSpace(req.ThreadID)
	query := strings.TrimSpace(req.Query)
	if threadID == "" {
		respondError(w, http.StatusBadRequest, "thread_id is required")
		return
	}
	if query == "" {
		respondError(w, http.StatusBadRequest, "Query is required")
		return
	}

	thread, err := h.WorkflowManager.GetLLMThread(r.Context(), threadID, userID)
	if err != nil {
		if strings.Contains(err.Error(), "not found") {
			respondError(w, http.StatusNotFound, "%v", err)
			return
		}
		respondError(w, http.StatusInternalServerError, "Failed to load thread: %v", err)
		return
	}
	if !llmThreadIsActive(thread) {
		respondError(w, http.StatusConflict, "Thread '%s' is archived and cannot accept new messages", threadID)
		return
	}

	orchestrator, initErr := h.newLLMOrchestrator()
	if initErr != nil {
		respondError(w, initErr.status, initErr.message, initErr.args...)
		return
	}

	if _, err := h.WorkflowManager.AppendLLMThreadMessage(r.Context(), threadID, userID, "user", query, nil); err != nil {
		respondError(w, http.StatusInternalServerError, "Failed to persist user message: %v", err)
		return
	}

	history := buildLLMHistoryFromThread(thread.Messages)
	collector := newLLMThreadRunCollector(h.WorkflowManager, threadID, userID)

	h.streamLLMEvents(
		w,
		r,
		func(ctx context.Context, eventCh chan<- llm.Event) {
			orchestrator.Run(ctx, query, history, userID, threadID, eventCh)
		},
		collector,
	)
}

// RespondLLM handles POST /llm/respond — SSE streaming endpoint to resume a paused LLM orchestration session.
func (h *APIHandler) RespondLLM(w http.ResponseWriter, r *http.Request) {
	var req LLMRespondRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondError(w, http.StatusBadRequest, "Invalid request body: %v", err)
		return
	}

	sessionID := strings.TrimSpace(req.SessionID)
	answer := strings.TrimSpace(req.Answer)
	if sessionID == "" {
		respondError(w, http.StatusBadRequest, "session_id is required")
		return
	}
	if answer == "" {
		respondPausedSessionError(w, llm.ErrPausedSessionBlankAnswer)
		return
	}

	orchestrator, llmErr := h.newLLMOrchestrator()
	if llmErr != nil {
		respondError(w, llmErr.status, llmErr.message, llmErr.args...)
		return
	}

	userID, ok := llmUserIDFromRequest(r)
	if !ok {
		respondError(w, http.StatusUnauthorized, "Unable to get user from context")
		return
	}

	session, err := h.LLMPausedSessions.ClaimResume(sessionID, userID, answer)
	if err != nil {
		respondPausedSessionError(w, err)
		return
	}

	thread, err := h.WorkflowManager.GetLLMThread(r.Context(), session.ThreadID, userID)
	if err != nil {
		if strings.Contains(err.Error(), "not found") {
			respondError(w, http.StatusNotFound, "%v", err)
			return
		}
		respondError(w, http.StatusInternalServerError, "Failed to load thread: %v", err)
		return
	}
	if !llmThreadIsActive(thread) {
		respondError(w, http.StatusConflict, "Thread '%s' is archived and cannot accept new messages", session.ThreadID)
		return
	}

	if _, err := h.WorkflowManager.AppendLLMThreadMessage(r.Context(), session.ThreadID, userID, "user", answer, nil); err != nil {
		respondError(w, http.StatusInternalServerError, "Failed to persist user message: %v", err)
		return
	}

	collector := newLLMThreadRunCollector(h.WorkflowManager, session.ThreadID, userID)
	h.streamLLMEvents(
		w,
		r,
		func(ctx context.Context, eventCh chan<- llm.Event) {
			orchestrator.Resume(ctx, session, answer, userID, eventCh)
		},
		collector,
	)
}

func (h *APIHandler) streamLLMEvents(
	w http.ResponseWriter,
	r *http.Request,
	runner func(ctx context.Context, eventCh chan<- llm.Event),
	collector *llmThreadRunCollector,
) {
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
		if collector != nil {
			collector.Observe(event)
		}
		if err := writeLLMEvent(w, flusher, event); err != nil {
			logging.LogError("SSE write error (client disconnected?): %v", err)
			cancel()
			return
		}
	}

	if collector != nil {
		persistCtx, persistCancel := context.WithTimeout(context.Background(), 5*time.Second)
		err := collector.Persist(persistCtx)
		persistCancel()
		if err != nil {
			logging.LogError("Failed to persist thread assistant message: %v", err)
			_ = writeLLMEvent(w, flusher, llm.Event{
				Type:    "error",
				Content: fmt.Sprintf("Failed to persist thread history: %v", err),
			})
		}
	}

	_ = writeRawSSE(w, flusher, `{"type":"done"}`)
}

type llmOrchestratorInitError struct {
	status  int
	message string
	args    []interface{}
}

func (h *APIHandler) newLLMOrchestrator() (*llm.Orchestrator, *llmOrchestratorInitError) {
	cfg := h.Config
	if cfg == nil {
		return nil, &llmOrchestratorInitError{
			status:  http.StatusInternalServerError,
			message: "LLM configuration not available",
		}
	}
	if cfg.LLMApiKey == "" {
		return nil, &llmOrchestratorInitError{
			status:  http.StatusServiceUnavailable,
			message: "LLM API key not configured. Set ORCHESTRATOR_LLM_API_KEY environment variable.",
		}
	}

	provider, err := llm.NewProvider(cfg)
	if err != nil {
		return nil, &llmOrchestratorInitError{
			status:  http.StatusInternalServerError,
			message: "Failed to initialize LLM provider: %v",
			args:    []interface{}{err},
		}
	}

	dispatcher := llm.NewDispatcher(
		h.WorkflowManager,
		h.StateManager,
		h.ExecutionCoordinator,
		h.ExecutionCoordinator.GetNATSClient(),
	)

	return llm.NewOrchestrator(cfg, provider, dispatcher, h.LLMPausedSessions), nil
}

func buildLLMHistoryFromThread(messages []models.LLMThreadMessage) []llm.ChatMessage {
	history := make([]llm.ChatMessage, 0, len(messages))
	for _, msg := range messages {
		content := strings.TrimSpace(msg.Content)
		if content == "" {
			continue
		}
		if msg.Role != "user" && msg.Role != "assistant" {
			continue
		}

		history = append(history, llm.ChatMessage{
			Role:    msg.Role,
			Content: content,
		})
	}

	return history
}

func newLLMThreadRunCollector(manager *workflow.Manager, threadID, userID string) *llmThreadRunCollector {
	return &llmThreadRunCollector{
		manager:  manager,
		threadID: threadID,
		userID:   userID,
	}
}

func (c *llmThreadRunCollector) Observe(event llm.Event) {
	switch event.Type {
	case "answer_delta":
		c.content += normalizeAssistantContent(event.Content)
	case "final_answer":
		c.content = normalizeAssistantContent(event.Content)
	case "error":
		errText := strings.TrimSpace(normalizeAssistantContent(event.Content))
		if errText == "" {
			return
		}
		if c.content != "" {
			c.content += "\n\n"
		}
		c.content += "⚠ " + errText
	case "tool_call", "tool_result", "code_gen_start", "code_gen_result", "code_gen_retry", "ask_user":
		c.events = append(c.events, map[string]interface{}{
			"type":    event.Type,
			"content": normalizeJSONValue(event.Content),
		})
	}
}

func (c *llmThreadRunCollector) Persist(ctx context.Context) error {
	if c == nil {
		return nil
	}

	content := strings.TrimSpace(c.content)
	if content == "" && len(c.events) == 0 {
		return nil
	}

	var metadata models.RawJSON
	if len(c.events) > 0 {
		payload, err := json.Marshal(map[string]interface{}{
			"events": c.events,
		})
		if err != nil {
			return fmt.Errorf("failed to encode assistant metadata: %w", err)
		}
		metadata = models.RawJSON(payload)
	}

	if _, err := c.manager.AppendLLMThreadMessage(ctx, c.threadID, c.userID, "assistant", content, metadata); err != nil {
		return err
	}

	return nil
}

func writeLLMEvent(w http.ResponseWriter, flusher http.Flusher, event llm.Event) error {
	data, err := json.Marshal(event)
	if err != nil {
		return fmt.Errorf("failed to marshal SSE event: %w", err)
	}

	return writeRawSSE(w, flusher, string(data))
}

func writeRawSSE(w http.ResponseWriter, flusher http.Flusher, payload string) error {
	if _, err := fmt.Fprintf(w, "data: %s\n\n", payload); err != nil {
		return err
	}
	flusher.Flush()
	return nil
}

func normalizeAssistantContent(content interface{}) string {
	switch typed := content.(type) {
	case string:
		return typed
	default:
		return fmt.Sprintf("%v", typed)
	}
}

func normalizeJSONValue(value interface{}) interface{} {
	if value == nil {
		return nil
	}

	payload, err := json.Marshal(value)
	if err != nil {
		return map[string]interface{}{
			"value": fmt.Sprintf("%v", value),
		}
	}

	var normalized interface{}
	if err := json.Unmarshal(payload, &normalized); err != nil {
		return string(payload)
	}

	return normalized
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
