package llm

import (
	"context"
	"encoding/json"
	"fmt"

	"blitzorch/internal/config"
	"blitzorch/internal/logging"
)

// Orchestrator implements the ReAct loop:
// Reason → Act → Observe → Repeat until final answer or max iterations.
type Orchestrator struct {
	provider   Provider
	dispatcher *Dispatcher
	catalog    []Tool
	maxIters   int
}

// NewOrchestrator creates a new orchestrator with the given provider and dispatcher.
func NewOrchestrator(cfg *config.Config, provider Provider, dispatcher *Dispatcher) *Orchestrator {
	maxIters := cfg.LLMMaxIterations
	if maxIters <= 0 {
		maxIters = 10
	}

	return &Orchestrator{
		provider:   provider,
		dispatcher: dispatcher,
		catalog:    GetToolCatalog(),
		maxIters:   maxIters,
	}
}

// Run executes the ReAct loop for the given user query.
// Events are emitted to eventCh for SSE streaming.
// The channel is NOT closed by Run — the caller is responsible for closing it.
func (o *Orchestrator) Run(ctx context.Context, query string, userID string, eventCh chan<- Event) {
	// Build initial messages
	messages := []ChatMessage{
		{Role: "system", Content: SystemPrompt},
		{Role: "user", Content: query},
	}

	for i := 0; i < o.maxIters; i++ {
		logging.LogInfo("LLM orchestration loop iteration %d/%d", i+1, o.maxIters)

		// Send to LLM
		resp, err := o.provider.SendChatCompletion(ctx, messages, o.catalog)
		if err != nil {
			eventCh <- Event{
				Type:    "error",
				Content: fmt.Sprintf("LLM request failed: %v", err),
			}
			return
		}

		// Emit thinking if ReasoningContent is present
		if resp.Message.ReasoningContent != "" {
			eventCh <- Event{
				Type:    "thinking",
				Content: resp.Message.ReasoningContent,
			}
		}

		// Emit the assistant's text if present
		if resp.Message.Content != "" {
			// Pure text response (or text accompanying tool calls)
			// Text before a tool call is typically a preamble, and text without tool calls is a final answer.
			// We'll emit it as final_answer to let the UI display it correctly.
			if len(resp.Message.ToolCalls) == 0 {
				eventCh <- Event{
					Type:    "final_answer",
					Content: resp.Message.Content,
				}
				return
			} else {
				// Text with tool call. Use final_answer to show what the assistant is saying alongside the tool call
				eventCh <- Event{
					Type:    "final_answer",
					Content: resp.Message.Content,
				}
			}
		}

		// If no tool calls and no content (shouldn't happen, but guard)
		if len(resp.Message.ToolCalls) == 0 {
			if resp.Message.Content == "" {
				eventCh <- Event{
					Type:    "final_answer",
					Content: "I completed the task but have no additional output to show.",
				}
			}
			return
		}

		// Append the assistant's message (with tool calls) to conversation history
		messages = append(messages, resp.Message)

		// Process each tool call
		for _, tc := range resp.Message.ToolCalls {
			// Emit tool_call event
			eventCh <- Event{
				Type: "tool_call",
				Content: map[string]interface{}{
					"id":        tc.ID,
					"tool":      tc.Name,
					"arguments": json.RawMessage(tc.Arguments),
				},
			}

			// Check for ask_user (special handling)
			if tc.Name == "ask_user" {
				var askArgs map[string]interface{}
				_ = json.Unmarshal([]byte(tc.Arguments), &askArgs)
				eventCh <- Event{
					Type:    "ask_user",
					Content: askArgs,
				}
				// Append a placeholder tool result so the conversation is well-formed
				// The actual response will be handled when the user responds (Milestone 6)
				messages = append(messages, ChatMessage{
					Role:       "tool",
					Content:    `{"status": "waiting_for_user_response"}`,
					ToolCallID: tc.ID,
				})
				return // Pause the loop — will be resumed in Milestone 6
			}

			// Dispatch the tool call
			result := o.dispatcher.Dispatch(ctx, tc, userID)

			// Emit tool_result event
			eventCh <- Event{
				Type: "tool_result",
				Content: map[string]interface{}{
					"tool_call_id": result.ToolCallID,
					"output":       result.Output,
					"error":        result.Error,
				},
			}

			// Build the tool result message for conversation history
			resultContent, _ := json.Marshal(map[string]interface{}{
				"output": result.Output,
				"error":  result.Error,
			})
			messages = append(messages, ChatMessage{
				Role:       "tool",
				Content:    string(resultContent),
				ToolCallID: tc.ID,
			})
		}
	}

	// Max iterations reached
	eventCh <- Event{
		Type:    "error",
		Content: fmt.Sprintf("Maximum iterations (%d) reached without a final answer. The task may be too complex.", o.maxIters),
	}
}
