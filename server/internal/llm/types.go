package llm

// ChatMessage is the universal message format for all providers.
type ChatMessage struct {
	Role             string     `json:"role"`                        // "system", "user", "assistant", "tool"
	Content          string     `json:"content"`                     // Text content
	ReasoningContent string     `json:"reasoning_content,omitempty"` // Explicit thinking/reasoning blocks
	ToolCalls        []ToolCall `json:"tool_calls,omitempty"`        // Only for assistant messages requesting tool use
	ToolCallID       string     `json:"tool_call_id,omitempty"`      // Only for tool-result messages (references ToolCall.ID)
}

// ToolCall represents a single tool invocation requested by the LLM.
type ToolCall struct {
	ID        string `json:"id"`        // Provider-assigned unique ID for this call
	Name      string `json:"name"`      // Tool function name (e.g., "execute_http")
	Arguments string `json:"arguments"` // JSON string of arguments
}

// Tool defines a function the LLM can call.
// Parameters follow the JSON Schema format.
type Tool struct {
	Name        string                 `json:"name"`
	Description string                 `json:"description"`
	Parameters  map[string]interface{} `json:"parameters"` // JSON Schema object
}

// ChatResponse is the normalized response from any provider.
type ChatResponse struct {
	Message      ChatMessage `json:"message"`       // The assistant's reply
	FinishReason string      `json:"finish_reason"` // "stop", "tool_calls", "end_turn", etc.
}

// ChatCompletionDelta is a normalized incremental update emitted while a provider is streaming.
type ChatCompletionDelta struct {
	AnswerDelta   string `json:"answer_delta,omitempty"`
	ThinkingDelta string `json:"thinking_delta,omitempty"`
}

// ToolResult is the output from dispatching a tool call.
type ToolResult struct {
	ToolCallID string      `json:"tool_call_id"`
	Output     interface{} `json:"output,omitempty"`
	Error      string      `json:"error,omitempty"`
}

// Event represents an SSE event emitted during orchestration.
type Event struct {
	Type    string      `json:"type"`    // "answer_delta", "thinking_delta", "tool_call", "tool_result", "final_answer", "ask_user", "error"
	Content interface{} `json:"content"` // Varies by type
}
