package llm

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"blitzorch/internal/config"
	"blitzorch/internal/logging"
)

// Orchestrator implements the ReAct loop:
// Reason → Act → Observe → Repeat until final answer or max iterations.
type Orchestrator struct {
	provider       Provider
	dispatcher     *Dispatcher
	pausedSessions *PausedSessionStore
	maxIters       int
}

const generatedCodeMaxAttempts = 3

type generatedCodeRetryState struct {
	attempts    int
	lastError   string
	retryQueued bool
}

// NewOrchestrator creates a new orchestrator with the given provider and dispatcher.
func NewOrchestrator(cfg *config.Config, provider Provider, dispatcher *Dispatcher, pausedSessions *PausedSessionStore) *Orchestrator {
	maxIters := cfg.LLMMaxIterations
	if maxIters <= 0 {
		maxIters = 10
	}

	return &Orchestrator{
		provider:       provider,
		dispatcher:     dispatcher,
		pausedSessions: pausedSessions,
		maxIters:       maxIters,
	}
}

// Run executes the ReAct loop for the given user query.
// Events are emitted to eventCh for SSE streaming.
// The channel is NOT closed by Run — the caller is responsible for closing it.
func (o *Orchestrator) Run(ctx context.Context, query string, history []ChatMessage, userID string, threadID string, mode string, eventCh chan<- Event) {
	// Build initial messages
	messages := make([]ChatMessage, 0, len(history)+2)
	messages = append(messages, ChatMessage{Role: "system", Content: SystemPromptForMode(mode)})
	messages = append(messages, history...)
	messages = append(messages, ChatMessage{Role: "user", Content: query})
	o.runLoop(ctx, messages, userID, threadID, mode, eventCh)
}

func (o *Orchestrator) Resume(ctx context.Context, session *PausedSession, answer string, userID string, mode string, eventCh chan<- Event) {
	if session == nil {
		eventCh <- Event{
			Type:    "error",
			Content: "Paused session could not be restored.",
		}
		return
	}

	answer = strings.TrimSpace(answer)
	messages := cloneChatMessages(session.Messages)

	toolResultContent, _ := json.Marshal(map[string]interface{}{
		"status":   "user_responded",
		"question": session.AskUser.Question,
		"answer":   answer,
	})
	messages = append(messages, ChatMessage{
		Role:       "tool",
		Content:    string(toolResultContent),
		ToolCallID: session.PendingToolCallID,
	})
	messages = append(messages, ChatMessage{
		Role:    "user",
		Content: answer,
	})

	o.runLoop(ctx, messages, userID, session.ThreadID, mode, eventCh)
}

func (o *Orchestrator) runLoop(ctx context.Context, messages []ChatMessage, userID string, threadID string, mode string, eventCh chan<- Event) {
	codeGenState := generatedCodeRetryState{}
	catalog := GetToolCatalog(mode)

	for i := 0; i < o.maxIters; i++ {
		logging.LogInfo("LLM orchestration loop iteration %d/%d", i+1, o.maxIters)

		if codeGenState.retryQueued {
			messages = append(messages, ChatMessage{
				Role: "system",
				Content: fmt.Sprintf(
					"The previous generate_and_run_python_node attempt failed. Retry with corrected Python code if generated code is still required. This is attempt %d of %d. Prior error summary: %s",
					codeGenState.attempts+1,
					generatedCodeMaxAttempts,
					codeGenState.lastError,
				),
			})
			codeGenState.retryQueued = false
		}

		var streamedAnswer string
		var streamedThinking string

		// Send to LLM
		resp, err := o.provider.StreamChatCompletion(ctx, messages, catalog, func(delta ChatCompletionDelta) {
			if delta.ThinkingDelta != "" {
				streamedThinking += delta.ThinkingDelta
				eventCh <- Event{
					Type:    "thinking_delta",
					Content: delta.ThinkingDelta,
				}
			}

			if delta.AnswerDelta != "" {
				streamedAnswer += delta.AnswerDelta
				eventCh <- Event{
					Type:    "answer_delta",
					Content: delta.AnswerDelta,
				}
			}
		})
		if err != nil {
			eventCh <- Event{
				Type:    "error",
				Content: fmt.Sprintf("LLM request failed: %v", err),
			}
			return
		}

		// Emit any non-streamed thinking tail when the provider only surfaced part of it as deltas.
		if resp.Message.ReasoningContent != "" {
			remainder := resp.Message.ReasoningContent
			if strings.HasPrefix(resp.Message.ReasoningContent, streamedThinking) {
				remainder = resp.Message.ReasoningContent[len(streamedThinking):]
			}
			if remainder != "" {
				eventCh <- Event{
					Type:    "thinking_delta",
					Content: remainder,
				}
			}
		}

		// Emit any non-streamed answer tail when the provider only surfaced part of it as deltas.
		if resp.Message.Content != "" {
			remainder := resp.Message.Content
			if strings.HasPrefix(resp.Message.Content, streamedAnswer) {
				remainder = resp.Message.Content[len(streamedAnswer):]
			}
			if remainder != "" {
				eventCh <- Event{
					Type:    "answer_delta",
					Content: remainder,
				}
			}
		}

		// Emit the assistant's final text if present.
		if resp.Message.Content != "" {
			if len(resp.Message.ToolCalls) == 0 {
				eventCh <- Event{
					Type:    "final_answer",
					Content: resp.Message.Content,
				}
				return
			} else {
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
				var askArgs AskUserPayload
				if err := json.Unmarshal([]byte(tc.Arguments), &askArgs); err != nil {
					eventCh <- Event{
						Type:    "error",
						Content: fmt.Sprintf("ask_user arguments were invalid: %v", err),
					}
					return
				}
				if strings.TrimSpace(askArgs.Question) == "" {
					eventCh <- Event{
						Type:    "error",
						Content: "ask_user question was empty.",
					}
					return
				}

				if o.pausedSessions == nil {
					eventCh <- Event{
						Type:    "error",
						Content: "ask_user pause is unavailable because no paused-session store is configured.",
					}
					return
				}

				sessionID, err := o.pausedSessions.Pause(userID, threadID, messages, tc.ID, askArgs)
				if err != nil {
					eventCh <- Event{
						Type:    "error",
						Content: fmt.Sprintf("Failed to pause for user clarification: %v", err),
					}
					return
				}

				askArgs.SessionID = sessionID
				eventCh <- Event{
					Type:    "ask_user",
					Content: askArgs,
				}
				return
			}

			var generatedCodeAttempt int
			if tc.Name == "generate_and_run_python_node" {
				generatedCodeAttempt = 1
				if codeGenState.attempts > 0 && codeGenState.lastError != "" {
					generatedCodeAttempt = codeGenState.attempts + 1
				}
				eventCh <- Event{
					Type: "code_gen_start",
					Content: map[string]interface{}{
						"tool_call_id":        tc.ID,
						"attempt":             generatedCodeAttempt,
						"max_attempts":        generatedCodeMaxAttempts,
						"prior_error_summary": codeGenState.lastError,
						"retry_in_progress":   generatedCodeAttempt > 1,
					},
				}
			}

			// Dispatch the tool call
			result := o.dispatcher.Dispatch(ctx, tc, userID, threadID)
			if tc.Name == "generate_and_run_python_node" {
				annotateGeneratedCodeResult(result, generatedCodeAttempt, generatedCodeMaxAttempts)
				errorSummary := summarizeGeneratedCodeError(result)
				eventCh <- Event{
					Type: "code_gen_result",
					Content: map[string]interface{}{
						"tool_call_id":       tc.ID,
						"attempt":            generatedCodeAttempt,
						"max_attempts":       generatedCodeMaxAttempts,
						"success":            result.Error == "",
						"error_summary":      errorSummary,
						"validation_success": extractGeneratedCodeStageSuccess(result.Output, "validation"),
						"execution_success":  extractGeneratedCodeStageSuccess(result.Output, "execution"),
					},
				}

				if result.Error != "" {
					if generatedCodeAttempt < generatedCodeMaxAttempts {
						codeGenState.attempts = generatedCodeAttempt
						codeGenState.lastError = errorSummary
						codeGenState.retryQueued = true
						eventCh <- Event{
							Type: "code_gen_retry",
							Content: map[string]interface{}{
								"tool_call_id":        tc.ID,
								"attempt":             generatedCodeAttempt + 1,
								"max_attempts":        generatedCodeMaxAttempts,
								"prior_error_summary": errorSummary,
							},
						}
					} else {
						messages = append(messages, ChatMessage{
							Role: "system",
							Content: fmt.Sprintf(
								"generate_and_run_python_node has already failed %d times for this task. Do not call it again unless the user changes the request. Prior error summary: %s",
								generatedCodeMaxAttempts,
								errorSummary,
							),
						})
						codeGenState = generatedCodeRetryState{}
					}
				} else {
					codeGenState = generatedCodeRetryState{}
				}
			}

			// Emit tool_result event
			eventCh <- Event{
				Type: "tool_result",
				Content: map[string]interface{}{
					"tool_call_id": result.ToolCallID,
					"output":       result.Output,
					"error":        result.Error,
					"metadata":     result.Metadata,
				},
			}

			// Build the tool result message for conversation history
			resultContent, _ := json.Marshal(map[string]interface{}{
				"output":   result.Output,
				"error":    result.Error,
				"metadata": result.Metadata,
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

func annotateGeneratedCodeResult(result *ToolResult, attempt int, maxAttempts int) {
	if result.Metadata == nil {
		result.Metadata = &ToolResultMetadata{
			Tool:     "generate_and_run_python_node",
			NodeType: "python",
			Status:   "failed",
		}
	}

	result.Metadata.FlowKind = "generated_code"
	result.Metadata.Attempt = attempt
	result.Metadata.MaxAttempts = maxAttempts

	outputMap, ok := result.Output.(map[string]interface{})
	if !ok || outputMap == nil {
		outputMap = map[string]interface{}{
			"tool_kind": "generated_code_flow",
		}
	}
	outputMap["attempt"] = attempt
	outputMap["max_attempts"] = maxAttempts
	result.Output = outputMap
}

func summarizeGeneratedCodeError(result *ToolResult) string {
	if result == nil {
		return ""
	}
	if strings.TrimSpace(result.Error) != "" {
		return strings.TrimSpace(result.Error)
	}

	outputMap, ok := result.Output.(map[string]interface{})
	if !ok {
		return ""
	}

	for _, key := range []string{"validation", "execution"} {
		stage, ok := outputMap[key].(map[string]interface{})
		if !ok {
			continue
		}
		if errMsg, ok := stage["error"].(string); ok && strings.TrimSpace(errMsg) != "" {
			return strings.TrimSpace(errMsg)
		}
	}

	return ""
}

func extractGeneratedCodeStageSuccess(output interface{}, stageName string) interface{} {
	outputMap, ok := output.(map[string]interface{})
	if !ok {
		return nil
	}

	stage, ok := outputMap[stageName].(map[string]interface{})
	if !ok {
		return nil
	}

	success, exists := stage["success"]
	if !exists {
		return nil
	}

	return success
}
