package callback

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"blitzorch/internal/logging"
	"blitzorch/internal/models"
	"blitzorch/internal/state"
)

// Dispatcher sends webhook callbacks when async workflows complete.
type Dispatcher struct {
	stateManager   *state.Manager
	httpClient     *http.Client
	callbackSecret string
}

// NewDispatcher creates a new callback Dispatcher.
func NewDispatcher(sm *state.Manager, secret string) *Dispatcher {
	return &Dispatcher{
		stateManager: sm,
		httpClient: &http.Client{
			Timeout: 30 * time.Second,
		},
		callbackSecret: secret,
	}
}

// WatchInstance subscribes to events for the given instance and sends a callback on completion.
// This should be called in a goroutine.
func (d *Dispatcher) WatchInstance(instanceID string) {
	ch := d.stateManager.SubscribeEvents(instanceID)
	defer d.stateManager.UnsubscribeEvents(instanceID, ch)

	for event := range ch {
		// Only act on terminal events
		if event.Type != state.EventWorkflowCompleted && event.Type != state.EventWorkflowFailed {
			continue
		}

		instance, exists := d.stateManager.GetInstance(event.InstanceID)
		if !exists {
			logging.LogError("CallbackDispatcher: instance '%s' not found", event.InstanceID)
			return
		}

		instance.Mu.RLock()
		callbackURL := instance.Caller.CallbackURL
		instance.Mu.RUnlock()

		if callbackURL == "" {
			return
		}

		// Build response
		instance.Mu.RLock()
		nodeStatuses := make(map[string]models.NodeStatus)
		nodeOutputs := make(map[string]interface{})
		for nodeID, nodeInstance := range instance.Nodes {
			nodeStatuses[nodeID] = nodeInstance.ToAPINodeStatus()
			if nodeInstance.Output != nil {
				nodeOutputs[nodeID] = nodeInstance.Output
			}
		}
		response := &models.ExecuteWorkflowResponse{
			InstanceID:   instance.InstanceID,
			WorkflowID:   instance.WorkflowID,
			Success:      instance.Status == models.InstanceStatusCompleted,
			Status:       string(instance.Status),
			NodeOutputs:  nodeOutputs,
			NodeStatuses: nodeStatuses,
			ErrorMessage: instance.ErrorMessage,
		}
		instance.Mu.RUnlock()

		d.sendWithRetries(callbackURL, response)
		return // done after terminal event
	}
}

// sendWithRetries attempts to POST the callback payload with exponential backoff.
func (d *Dispatcher) sendWithRetries(callbackURL string, response *models.ExecuteWorkflowResponse) {
	delays := []time.Duration{1 * time.Second, 5 * time.Second, 25 * time.Second}

	body, err := json.Marshal(response)
	if err != nil {
		logging.LogError("CallbackDispatcher: failed to marshal response: %v", err)
		return
	}

	for attempt := 0; attempt <= len(delays); attempt++ {
		if attempt > 0 {
			logging.LogInfo("CallbackDispatcher: retry %d for %s (instance %s)", attempt, callbackURL, response.InstanceID)
			time.Sleep(delays[attempt-1])
		}

		req, err := http.NewRequest("POST", callbackURL, bytes.NewReader(body))
		if err != nil {
			logging.LogError("CallbackDispatcher: failed to create request: %v", err)
			continue
		}

		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-BlitzOrch-Instance-ID", response.InstanceID)
		req.Header.Set("X-BlitzOrch-Event", fmt.Sprintf("workflow.%s", response.Status))

		if d.callbackSecret != "" {
			mac := hmac.New(sha256.New, []byte(d.callbackSecret))
			mac.Write(body)
			req.Header.Set("X-BlitzOrch-Signature", hex.EncodeToString(mac.Sum(nil)))
		}

		resp, err := d.httpClient.Do(req)
		if err != nil {
			logging.LogError("CallbackDispatcher: request failed for %s: %v", callbackURL, err)
			continue
		}
		resp.Body.Close()

		if resp.StatusCode >= 200 && resp.StatusCode < 300 {
			logging.LogInfo("CallbackDispatcher: delivered to %s (instance %s)", callbackURL, response.InstanceID)
			return
		}

		logging.LogError("CallbackDispatcher: non-2xx from %s: %d", callbackURL, resp.StatusCode)
	}

	logging.LogError("CallbackDispatcher: all retries exhausted for %s (instance %s)", callbackURL, response.InstanceID)
}
