package api

import (
	"encoding/json"
	"fmt"
	"net/http"

	"blitzorch/internal/logging"
	"blitzorch/internal/state"

	"github.com/go-chi/chi/v5"
)

// StreamInstance handles GET /instances/{instance_id}/stream
// Opens an SSE connection and streams WorkflowEvents in real-time.
func (h *APIHandler) StreamInstance(w http.ResponseWriter, r *http.Request) {
	instanceID := chi.URLParam(r, "instance_id")

	// Verify the instance exists
	_, exists := h.StateManager.GetInstance(instanceID)
	if !exists {
		respondError(w, http.StatusNotFound, "Instance '%s' not found", instanceID)
		return
	}

	// Set SSE headers
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("Access-Control-Allow-Origin", "*")

	flusher, ok := w.(http.Flusher)
	if !ok {
		respondError(w, http.StatusInternalServerError, "Streaming not supported")
		return
	}

	// Subscribe — just get a channel
	ch := h.StateManager.SubscribeEvents(instanceID)
	defer h.StateManager.UnsubscribeEvents(instanceID, ch)

	// Send initial connection event
	writeSSEEvent(w, "connected", map[string]string{
		"instance_id": instanceID,
		"message":     "Connected to event stream",
	})
	flusher.Flush()

	logging.LogInfo("SSE stream opened for instance '%s'", instanceID)

	// Stream events until workflow completes or client disconnects
	for {
		select {
		case <-r.Context().Done():
			logging.LogInfo("SSE stream closed (client disconnected) for instance '%s'", instanceID)
			return

		case event, ok := <-ch:
			if !ok {
				return // channel closed
			}
			writeSSEEvent(w, string(event.Type), event)
			flusher.Flush()

			// Close stream on terminal events
			if event.Type == state.EventWorkflowCompleted || event.Type == state.EventWorkflowFailed {
				logging.LogInfo("SSE stream closed (workflow %s) for instance '%s'", event.Type, instanceID)
				return
			}
		}
	}
}

// writeSSEEvent writes a single SSE event to the response writer.
func writeSSEEvent(w http.ResponseWriter, eventType string, data interface{}) {
	jsonBytes, err := json.Marshal(data)
	if err != nil {
		logging.LogError("Failed to marshal SSE event: %v", err)
		return
	}
	fmt.Fprintf(w, "event: %s\ndata: %s\n\n", eventType, string(jsonBytes))
}
