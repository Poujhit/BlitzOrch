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

const openAIDefaultBaseURL = "https://api.openai.com/v1"

// OpenAIAdapter translates common SDK types to/from the OpenAI Chat Completions API format.
// It handles both "openai" and "openai-compatible" providers (Ollama, Groq, Together, LMStudio, etc.).
type OpenAIAdapter struct {
	apiKey     string
	baseURL    string
	model      string
	maxTokens  int
	httpClient *http.Client
}

// NewOpenAIAdapter creates an OpenAI adapter from config.
func NewOpenAIAdapter(cfg *config.Config) (*OpenAIAdapter, error) {
	baseURL := cfg.LLMBaseURL
	if baseURL == "" {
		if cfg.LLMProvider == "openai-compatible" {
			return nil, fmt.Errorf("LLM_BASE_URL is required when using openai-compatible provider")
		}
		baseURL = openAIDefaultBaseURL
	}

	return &OpenAIAdapter{
		apiKey:    cfg.LLMApiKey,
		baseURL:   baseURL,
		model:     cfg.LLMModel,
		maxTokens: cfg.LLMMaxTokens,
		httpClient: &http.Client{
			Timeout: 120 * time.Second,
		},
	}, nil
}

// SendChatCompletion translates common types → OpenAI request, makes the call,
// and translates the response back to common types.
func (a *OpenAIAdapter) SendChatCompletion(ctx context.Context, messages []ChatMessage, tools []Tool) (*ChatResponse, error) {
	// Build request body
	reqBody := a.buildRequest(messages, tools)

	jsonBody, err := json.Marshal(reqBody)
	if err != nil {
		return nil, fmt.Errorf("failed to marshal OpenAI request: %w", err)
	}

	// Make HTTP request
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, a.baseURL+"/chat/completions", bytes.NewReader(jsonBody))
	if err != nil {
		return nil, fmt.Errorf("failed to create OpenAI request: %w", err)
	}

	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+a.apiKey)

	// Add OpenRouter recommended headers
	req.Header.Set("HTTP-Referer", "http://localhost:3000") // Default local frontend
	req.Header.Set("X-Title", "BlitzOrch")

	resp, err := a.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("OpenAI API request failed: %w", err)
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, fmt.Errorf("failed to read OpenAI response: %w", err)
	}

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("OpenAI API error (status %d): %s", resp.StatusCode, string(body))
	}

	// Parse response
	return a.parseResponse(body)
}

// --- OpenAI-specific request/response types (private) ---

type openAIRequest struct {
	Model       string          `json:"model"`
	Messages    []openAIMessage `json:"messages"`
	Tools       []openAITool    `json:"tools,omitempty"`
	MaxTokens   int             `json:"max_tokens,omitempty"`
	Temperature float64         `json:"temperature,omitempty"`
}

type openAIMessage struct {
	Role             string           `json:"role"`
	Content          string           `json:"content"`
	ReasoningContent string           `json:"reasoning_content,omitempty"` // Added for openrouter reasoning
	ToolCalls        []openAIToolCall `json:"tool_calls,omitempty"`
	ToolCallID       string           `json:"tool_call_id,omitempty"`
}

type openAIToolCall struct {
	ID       string             `json:"id"`
	Type     string             `json:"type"`
	Function openAIFunctionCall `json:"function"`
}

type openAIFunctionCall struct {
	Name      string `json:"name"`
	Arguments string `json:"arguments"`
}

type openAITool struct {
	Type     string         `json:"type"`
	Function openAIFunction `json:"function"`
}

type openAIFunction struct {
	Name        string                 `json:"name"`
	Description string                 `json:"description"`
	Parameters  map[string]interface{} `json:"parameters"`
}

type openAIResponse struct {
	Choices []openAIChoice `json:"choices"`
	Error   *openAIError   `json:"error,omitempty"`
}

type openAIChoice struct {
	Message      openAIMessage `json:"message"`
	FinishReason string        `json:"finish_reason"`
}

type openAIError struct {
	Message string `json:"message"`
	Type    string `json:"type"`
}

// --- Translation methods ---

func (a *OpenAIAdapter) buildRequest(messages []ChatMessage, tools []Tool) openAIRequest {
	// Convert common messages → OpenAI messages
	oaiMessages := make([]openAIMessage, 0, len(messages))
	for _, msg := range messages {
		oaiMsg := openAIMessage{
			Role:       msg.Role,
			Content:    msg.Content,
			ToolCallID: msg.ToolCallID,
		}

		// Convert tool calls
		if len(msg.ToolCalls) > 0 {
			oaiMsg.ToolCalls = make([]openAIToolCall, 0, len(msg.ToolCalls))
			for _, tc := range msg.ToolCalls {
				oaiMsg.ToolCalls = append(oaiMsg.ToolCalls, openAIToolCall{
					ID:   tc.ID,
					Type: "function",
					Function: openAIFunctionCall{
						Name:      tc.Name,
						Arguments: tc.Arguments,
					},
				})
			}
		}

		oaiMessages = append(oaiMessages, oaiMsg)
	}

	// Convert common tools → OpenAI tools
	var oaiTools []openAITool
	if len(tools) > 0 {
		oaiTools = make([]openAITool, 0, len(tools))
		for _, t := range tools {
			oaiTools = append(oaiTools, openAITool{
				Type: "function",
				Function: openAIFunction{
					Name:        t.Name,
					Description: t.Description,
					Parameters:  t.Parameters,
				},
			})
		}
	}

	req := openAIRequest{
		Model:    a.model,
		Messages: oaiMessages,
		Tools:    oaiTools,
	}

	if a.maxTokens > 0 {
		req.MaxTokens = a.maxTokens
	}

	return req
}

func (a *OpenAIAdapter) parseResponse(body []byte) (*ChatResponse, error) {
	var oaiResp openAIResponse
	if err := json.Unmarshal(body, &oaiResp); err != nil {
		return nil, fmt.Errorf("failed to parse OpenAI response: %w", err)
	}

	if oaiResp.Error != nil {
		return nil, fmt.Errorf("OpenAI API error: %s (%s)", oaiResp.Error.Message, oaiResp.Error.Type)
	}

	if len(oaiResp.Choices) == 0 {
		return nil, fmt.Errorf("OpenAI returned no choices")
	}

	choice := oaiResp.Choices[0]

	// Convert OpenAI message → common ChatMessage
	msg := ChatMessage{
		Role:             choice.Message.Role,
		Content:          choice.Message.Content,
		ReasoningContent: choice.Message.ReasoningContent,
	}

	// Convert tool calls
	if len(choice.Message.ToolCalls) > 0 {
		msg.ToolCalls = make([]ToolCall, 0, len(choice.Message.ToolCalls))
		for _, tc := range choice.Message.ToolCalls {
			msg.ToolCalls = append(msg.ToolCalls, ToolCall{
				ID:        tc.ID,
				Name:      tc.Function.Name,
				Arguments: tc.Function.Arguments,
			})
		}
	}

	// Normalize finish reason
	finishReason := choice.FinishReason
	if finishReason == "tool_calls" {
		finishReason = "tool_calls"
	}

	return &ChatResponse{
		Message:      msg,
		FinishReason: finishReason,
	}, nil
}
