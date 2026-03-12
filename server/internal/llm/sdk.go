package llm

import (
	"context"
	"fmt"

	"blitzorch/internal/config"
)

// Provider is the common interface every LLM adapter must implement.
// It accepts common types and returns common types — the translation
// to/from provider-specific wire formats happens inside each adapter.
type Provider interface {
	// SendChatCompletion sends a chat completion request to the LLM provider.
	// The provider translates common types into its native format, makes the API call,
	// and translates the response back into common types.
	SendChatCompletion(ctx context.Context, messages []ChatMessage, tools []Tool) (*ChatResponse, error)
	// StreamChatCompletion streams incremental deltas while still returning the final normalized response.
	StreamChatCompletion(ctx context.Context, messages []ChatMessage, tools []Tool, onDelta func(ChatCompletionDelta)) (*ChatResponse, error)
}

// NewProvider creates the appropriate adapter based on config.
func NewProvider(cfg *config.Config) (Provider, error) {
	if cfg.LLMApiKey == "" {
		return nil, fmt.Errorf("LLM API key is required (set ORCHESTRATOR_LLM_API_KEY)")
	}

	switch cfg.LLMProvider {
	case "openai", "openai-compatible":
		return NewOpenAIAdapter(cfg)
	case "anthropic":
		return NewAnthropicAdapter(cfg)
	default:
		return nil, fmt.Errorf("unsupported LLM provider: %q (supported: openai, openai-compatible, anthropic)", cfg.LLMProvider)
	}
}
