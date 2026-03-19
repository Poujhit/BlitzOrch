package llm

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"time"

	"blitzorch/internal/config"
)

const (
	anthropicDefaultBaseURL = "https://api.anthropic.com"
	anthropicAPIVersion     = "2023-06-01"
)

// AnthropicAdapter translates common SDK types to/from the Anthropic Messages API format.
type AnthropicAdapter struct {
	apiKey     string
	baseURL    string
	model      string
	maxTokens  int
	httpClient *http.Client
}

// NewAnthropicAdapter creates an Anthropic adapter from config.
func NewAnthropicAdapter(cfg *config.Config) (*AnthropicAdapter, error) {
	baseURL := cfg.LLMBaseURL
	if baseURL == "" {
		baseURL = anthropicDefaultBaseURL
	}

	requestTimeout := 300 * time.Second
	if cfg.LLMRequestTimeoutSeconds > 0 {
		requestTimeout = time.Duration(cfg.LLMRequestTimeoutSeconds) * time.Second
	}

	return &AnthropicAdapter{
		apiKey:    cfg.LLMApiKey,
		baseURL:   baseURL,
		model:     cfg.LLMModel,
		maxTokens: cfg.LLMMaxTokens,
		httpClient: &http.Client{
			Timeout: requestTimeout,
		},
	}, nil
}

// SendChatCompletion translates common types → Anthropic request, makes the call,
// and translates the response back to common types.
func (a *AnthropicAdapter) SendChatCompletion(ctx context.Context, messages []ChatMessage, tools []Tool) (*ChatResponse, error) {
	// Build request body
	reqBody := a.buildRequest(messages, tools)

	jsonBody, err := json.Marshal(reqBody)
	if err != nil {
		return nil, fmt.Errorf("failed to marshal Anthropic request: %w", err)
	}

	// Make HTTP request
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, a.baseURL+"/v1/messages", bytes.NewReader(jsonBody))
	if err != nil {
		return nil, fmt.Errorf("failed to create Anthropic request: %w", err)
	}

	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("x-api-key", a.apiKey)
	req.Header.Set("anthropic-version", anthropicAPIVersion)

	resp, err := a.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("Anthropic API request failed: %w", err)
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, fmt.Errorf("failed to read Anthropic response: %w", err)
	}

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("Anthropic API error (status %d): %s", resp.StatusCode, string(body))
	}

	// Parse response
	return a.parseResponse(body)
}

// StreamChatCompletion translates common types → Anthropic streaming request, emits normalized deltas,
// and returns the final normalized response.
func (a *AnthropicAdapter) StreamChatCompletion(ctx context.Context, messages []ChatMessage, tools []Tool, onDelta func(ChatCompletionDelta)) (*ChatResponse, error) {
	reqBody := a.buildRequest(messages, tools)
	reqBody.Stream = true

	jsonBody, err := json.Marshal(reqBody)
	if err != nil {
		return nil, fmt.Errorf("failed to marshal Anthropic streaming request: %w", err)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, a.baseURL+"/v1/messages", bytes.NewReader(jsonBody))
	if err != nil {
		return nil, fmt.Errorf("failed to create Anthropic streaming request: %w", err)
	}

	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("x-api-key", a.apiKey)
	req.Header.Set("anthropic-version", anthropicAPIVersion)

	resp, err := a.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("Anthropic streaming request failed: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		body, readErr := io.ReadAll(resp.Body)
		if readErr != nil {
			return nil, fmt.Errorf("Anthropic API error (status %d): failed to read body: %w", resp.StatusCode, readErr)
		}
		return nil, fmt.Errorf("Anthropic API error (status %d): %s", resp.StatusCode, string(body))
	}

	return a.parseStreamResponse(resp.Body, onDelta)
}

// --- Anthropic-specific request/response types (private) ---

type anthropicRequest struct {
	Model     string             `json:"model"`
	Messages  []anthropicMessage `json:"messages"`
	System    string             `json:"system,omitempty"`
	Tools     []anthropicTool    `json:"tools,omitempty"`
	MaxTokens int                `json:"max_tokens"`
	Stream    bool               `json:"stream,omitempty"`
}

type anthropicMessage struct {
	Role    string      `json:"role"`
	Content interface{} `json:"content"` // string or []anthropicContentBlock
}

type anthropicContentBlock struct {
	Type      string      `json:"type"`                  // "text", "tool_use", "tool_result", "thinking", "redacted_thinking"
	Text      string      `json:"text,omitempty"`        // For "text" blocks
	ID        string      `json:"id,omitempty"`          // For "tool_use" blocks
	Name      string      `json:"name,omitempty"`        // For "tool_use" blocks
	Input     interface{} `json:"input,omitempty"`       // For "tool_use" blocks (parsed JSON)
	ToolUseID string      `json:"tool_use_id,omitempty"` // For "tool_result" blocks
	Content   string      `json:"content,omitempty"`     // For "tool_result" blocks
	Thinking  string      `json:"thinking,omitempty"`    // For "thinking" blocks
	Data      string      `json:"data,omitempty"`        // For "redacted_thinking" blocks
}

type anthropicTool struct {
	Name        string                 `json:"name"`
	Description string                 `json:"description"`
	InputSchema map[string]interface{} `json:"input_schema"`
}

type anthropicResponse struct {
	Content    []anthropicContentBlock `json:"content"`
	StopReason string                  `json:"stop_reason"` // "end_turn", "tool_use", "max_tokens"
	Error      *anthropicError         `json:"error,omitempty"`
}

type anthropicError struct {
	Type    string `json:"type"`
	Message string `json:"message"`
}

type anthropicStreamEvent struct {
	Type         string                 `json:"type"`
	Message      anthropicStreamMessage `json:"message,omitempty"`
	Index        int                    `json:"index,omitempty"`
	ContentBlock anthropicContentBlock  `json:"content_block,omitempty"`
	Delta        anthropicStreamDelta   `json:"delta,omitempty"`
	Error        *anthropicError        `json:"error,omitempty"`
}

type anthropicStreamMessage struct {
	Role       string `json:"role,omitempty"`
	StopReason string `json:"stop_reason,omitempty"`
}

type anthropicStreamDelta struct {
	Type        string `json:"type,omitempty"`
	Text        string `json:"text,omitempty"`
	Thinking    string `json:"thinking,omitempty"`
	PartialJSON string `json:"partial_json,omitempty"`
	StopReason  string `json:"stop_reason,omitempty"`
}

type anthropicStreamBlockState struct {
	ToolCall      *ToolCall
	InitialInput  interface{}
	SawInputDelta bool
}

// --- Translation methods ---

func (a *AnthropicAdapter) buildRequest(messages []ChatMessage, tools []Tool) anthropicRequest {
	// Extract system prompt (Anthropic requires it as a separate field)
	var systemPrompt string
	var nonSystemMessages []ChatMessage
	for _, msg := range messages {
		if msg.Role == "system" {
			systemPrompt = msg.Content
		} else {
			nonSystemMessages = append(nonSystemMessages, msg)
		}
	}

	// Convert common messages → Anthropic messages
	antMessages := make([]anthropicMessage, 0, len(nonSystemMessages))
	for _, msg := range nonSystemMessages {
		switch msg.Role {
		case "assistant":
			if len(msg.ToolCalls) > 0 {
				// Assistant message with tool calls → multi-block content
				blocks := make([]anthropicContentBlock, 0)
				if msg.Content != "" {
					blocks = append(blocks, anthropicContentBlock{
						Type: "text",
						Text: msg.Content,
					})
				}
				for _, tc := range msg.ToolCalls {
					var input interface{}
					_ = json.Unmarshal([]byte(tc.Arguments), &input)
					blocks = append(blocks, anthropicContentBlock{
						Type:  "tool_use",
						ID:    tc.ID,
						Name:  tc.Name,
						Input: input,
					})
				}
				antMessages = append(antMessages, anthropicMessage{
					Role:    "assistant",
					Content: blocks,
				})
			} else {
				antMessages = append(antMessages, anthropicMessage{
					Role:    "assistant",
					Content: msg.Content,
				})
			}

		case "tool":
			// Tool result → user message with tool_result content block
			antMessages = append(antMessages, anthropicMessage{
				Role: "user",
				Content: []anthropicContentBlock{
					{
						Type:      "tool_result",
						ToolUseID: msg.ToolCallID,
						Content:   msg.Content,
					},
				},
			})

		default:
			// "user" messages
			antMessages = append(antMessages, anthropicMessage{
				Role:    msg.Role,
				Content: msg.Content,
			})
		}
	}

	// Convert common tools → Anthropic tools
	var antTools []anthropicTool
	if len(tools) > 0 {
		antTools = make([]anthropicTool, 0, len(tools))
		for _, t := range tools {
			antTools = append(antTools, anthropicTool{
				Name:        t.Name,
				Description: t.Description,
				InputSchema: t.Parameters,
			})
		}
	}

	maxTokens := a.maxTokens
	if maxTokens == 0 {
		maxTokens = 4096
	}

	return anthropicRequest{
		Model:     a.model,
		Messages:  antMessages,
		System:    systemPrompt,
		Tools:     antTools,
		MaxTokens: maxTokens,
	}
}

func (a *AnthropicAdapter) parseResponse(body []byte) (*ChatResponse, error) {
	var antResp anthropicResponse
	if err := json.Unmarshal(body, &antResp); err != nil {
		return nil, fmt.Errorf("failed to parse Anthropic response: %w", err)
	}

	if antResp.Error != nil {
		return nil, fmt.Errorf("Anthropic API error: %s (%s)", antResp.Error.Message, antResp.Error.Type)
	}

	// Convert Anthropic multi-block response → common ChatMessage
	msg := ChatMessage{
		Role: "assistant",
	}

	var textParts []string
	var thinkingParts []string
	var toolCalls []ToolCall

	for _, block := range antResp.Content {
		switch block.Type {
		case "text":
			textParts = append(textParts, block.Text)
		case "thinking":
			thinkingParts = append(thinkingParts, block.Thinking)
		case "redacted_thinking":
			thinkingParts = append(thinkingParts, block.Data)
		case "tool_use":
			argsJSON, _ := json.Marshal(block.Input)
			toolCalls = append(toolCalls, ToolCall{
				ID:        block.ID,
				Name:      block.Name,
				Arguments: string(argsJSON),
			})
		}
	}

	// Join text parts
	if len(textParts) > 0 {
		for i, part := range textParts {
			if i > 0 {
				msg.Content += "\n"
			}
			msg.Content += part
		}
	}

	// Join thinking parts
	if len(thinkingParts) > 0 {
		for i, part := range thinkingParts {
			if i > 0 {
				msg.ReasoningContent += "\n"
			}
			msg.ReasoningContent += part
		}
	}

	msg.ToolCalls = toolCalls

	// Normalize finish reason
	finishReason := antResp.StopReason
	switch finishReason {
	case "tool_use":
		finishReason = "tool_calls"
	case "end_turn":
		finishReason = "stop"
	}

	return &ChatResponse{
		Message:      msg,
		FinishReason: finishReason,
	}, nil
}

func (a *AnthropicAdapter) parseStreamResponse(body io.Reader, onDelta func(ChatCompletionDelta)) (*ChatResponse, error) {
	msg := ChatMessage{Role: "assistant"}
	blockStates := make(map[int]*anthropicStreamBlockState)
	blockOrder := make([]int, 0)
	var finishReason string

	err := consumeSSEStream(body, func(_ string, data string) error {
		if data == "" {
			return nil
		}

		var event anthropicStreamEvent
		if err := json.Unmarshal([]byte(data), &event); err != nil {
			return fmt.Errorf("failed to parse Anthropic streaming event: %w", err)
		}

		if event.Error != nil {
			return fmt.Errorf("Anthropic API error: %s (%s)", event.Error.Message, event.Error.Type)
		}

		switch event.Type {
		case "ping":
			return nil
		case "message_start":
			if event.Message.Role != "" {
				msg.Role = event.Message.Role
			}
		case "content_block_start":
			blockStates[event.Index] = &anthropicStreamBlockState{}
			blockOrder = append(blockOrder, event.Index)

			switch event.ContentBlock.Type {
			case "text":
				if event.ContentBlock.Text != "" {
					msg.Content += event.ContentBlock.Text
					if onDelta != nil {
						onDelta(ChatCompletionDelta{AnswerDelta: event.ContentBlock.Text})
					}
				}
			case "thinking":
				if event.ContentBlock.Thinking != "" {
					msg.ReasoningContent += event.ContentBlock.Thinking
					if onDelta != nil {
						onDelta(ChatCompletionDelta{ThinkingDelta: event.ContentBlock.Thinking})
					}
				}
			case "redacted_thinking":
				if event.ContentBlock.Data != "" {
					msg.ReasoningContent += event.ContentBlock.Data
					if onDelta != nil {
						onDelta(ChatCompletionDelta{ThinkingDelta: event.ContentBlock.Data})
					}
				}
			case "tool_use":
				blockStates[event.Index] = &anthropicStreamBlockState{
					ToolCall: &ToolCall{
						ID:   event.ContentBlock.ID,
						Name: event.ContentBlock.Name,
					},
					InitialInput: event.ContentBlock.Input,
				}
			}
		case "content_block_delta":
			state := blockStates[event.Index]
			if state == nil {
				state = &anthropicStreamBlockState{}
				blockStates[event.Index] = state
				blockOrder = append(blockOrder, event.Index)
			}

			switch event.Delta.Type {
			case "text_delta":
				msg.Content += event.Delta.Text
				if onDelta != nil && event.Delta.Text != "" {
					onDelta(ChatCompletionDelta{AnswerDelta: event.Delta.Text})
				}
			case "thinking_delta":
				msg.ReasoningContent += event.Delta.Thinking
				if onDelta != nil && event.Delta.Thinking != "" {
					onDelta(ChatCompletionDelta{ThinkingDelta: event.Delta.Thinking})
				}
			case "input_json_delta":
				if state.ToolCall == nil {
					state.ToolCall = &ToolCall{}
				}
				state.SawInputDelta = true
				state.ToolCall.Arguments += event.Delta.PartialJSON
			}
		case "message_delta":
			if event.Delta.StopReason != "" {
				finishReason = event.Delta.StopReason
			}
		case "message_stop":
			return errStopSSE
		}

		return nil
	})
	if err != nil && err != errStopSSE {
		return nil, err
	}

	if len(blockOrder) > 0 {
		seen := make(map[int]struct{}, len(blockOrder))
		msg.ToolCalls = make([]ToolCall, 0)

		for _, idx := range blockOrder {
			if _, ok := seen[idx]; ok {
				continue
			}
			seen[idx] = struct{}{}

			state := blockStates[idx]
			if state == nil || state.ToolCall == nil {
				continue
			}

			tc := *state.ToolCall
			switch {
			case state.SawInputDelta:
				if tc.Arguments == "" {
					tc.Arguments = "{}"
				}
			case state.InitialInput != nil:
				argsJSON, marshalErr := json.Marshal(state.InitialInput)
				if marshalErr != nil {
					return nil, fmt.Errorf("failed to marshal Anthropic tool input: %w", marshalErr)
				}
				tc.Arguments = string(argsJSON)
			default:
				tc.Arguments = "{}"
			}

			msg.ToolCalls = append(msg.ToolCalls, tc)
		}
	}

	switch finishReason {
	case "tool_use":
		finishReason = "tool_calls"
	case "end_turn":
		finishReason = "stop"
	}

	return &ChatResponse{
		Message:      msg,
		FinishReason: finishReason,
	}, nil
}
