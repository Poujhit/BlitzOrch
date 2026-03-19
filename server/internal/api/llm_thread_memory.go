package api

import (
	"encoding/json"
	"fmt"
	"strings"

	"blitzorch/internal/llm"
	"blitzorch/internal/models"
)

const (
	orchestratorRecentHistoryMessages = 8
	orchestratorOlderSummaryMaxChars  = 2400
	orchestratorRecentUserMaxChars    = 2200
	orchestratorRecentAssistantMax    = 2800
	orchestratorRecentToolRecapMax    = 900
)

type persistedThreadEvent struct {
	Type    string      `json:"type"`
	Content interface{} `json:"content"`
}

type persistedThreadMessageMetadata struct {
	Events        []persistedThreadEvent `json:"events,omitempty"`
	MemorySummary string                 `json:"memory_summary,omitempty"`
}

func buildLLMHistoryFromThread(mode string, messages []models.LLMThreadMessage) []llm.ChatMessage {
	switch mode {
	case models.LLMThreadModeOrchestrator:
		return buildOrchestratorLLMHistoryFromThread(messages)
	case models.LLMThreadModeComposer:
		return buildComposerLLMHistoryFromThread(messages)
	default:
		return buildRawLLMHistoryFromThread(messages)
	}
}

func buildRawLLMHistoryFromThread(messages []models.LLMThreadMessage) []llm.ChatMessage {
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

func buildComposerLLMHistoryFromThread(messages []models.LLMThreadMessage) []llm.ChatMessage {
	history := make([]llm.ChatMessage, 0, len(messages))
	for _, msg := range messages {
		if msg.Role != "user" && msg.Role != "assistant" {
			continue
		}

		content := buildModelContentFromThreadMessage(msg)
		if content == "" {
			continue
		}

		history = append(history, llm.ChatMessage{
			Role:    msg.Role,
			Content: content,
		})
	}

	return history
}

func buildOrchestratorLLMHistoryFromThread(messages []models.LLMThreadMessage) []llm.ChatMessage {
	if len(messages) == 0 {
		return nil
	}

	recentStart := len(messages) - orchestratorRecentHistoryMessages
	if recentStart < 0 {
		recentStart = 0
	}

	history := make([]llm.ChatMessage, 0, len(messages)+1)
	if summary := buildOlderThreadMemorySummary(messages[:recentStart]); summary != "" {
		history = append(history, llm.ChatMessage{
			Role:    "assistant",
			Content: "Earlier thread memory summary:\n" + summary,
		})
	}

	for _, msg := range messages[recentStart:] {
		if msg.Role != "user" && msg.Role != "assistant" {
			continue
		}

		content := buildModelContentFromThreadMessage(msg)
		if content == "" {
			continue
		}

		history = append(history, llm.ChatMessage{
			Role:    msg.Role,
			Content: content,
		})
	}

	return history
}

func buildOlderThreadMemorySummary(messages []models.LLMThreadMessage) string {
	if len(messages) == 0 {
		return ""
	}

	lines := make([]string, 0, len(messages))
	for _, msg := range messages {
		if msg.Role != "user" && msg.Role != "assistant" {
			continue
		}

		line := buildCompactThreadMessageSummary(msg)
		if line == "" {
			continue
		}
		lines = append(lines, fmt.Sprintf("- %s: %s", msg.Role, line))
	}

	if len(lines) == 0 {
		return ""
	}

	summary := strings.Join(lines, "\n")
	if len(summary) <= orchestratorOlderSummaryMaxChars {
		return summary
	}

	return clipWithEllipsis(summary, orchestratorOlderSummaryMaxChars)
}

func buildModelContentFromThreadMessage(msg models.LLMThreadMessage) string {
	meta := decodePersistedThreadMessageMetadata(msg.Metadata)
	content := strings.TrimSpace(msg.Content)

	switch msg.Role {
	case "user":
		return clipWithEllipsis(content, orchestratorRecentUserMaxChars)
	case "assistant":
		toolRecap := clipWithEllipsis(strings.TrimSpace(meta.MemorySummary), orchestratorRecentToolRecapMax)
		base := clipWithEllipsis(content, orchestratorRecentAssistantMax)
		switch {
		case base != "" && toolRecap != "" && len(meta.Events) > 0:
			return base + "\n\nTool recap:\n" + toolRecap
		case base != "":
			return base
		default:
			return toolRecap
		}
	default:
		return ""
	}
}

func buildCompactThreadMessageSummary(msg models.LLMThreadMessage) string {
	meta := decodePersistedThreadMessageMetadata(msg.Metadata)
	if meta.MemorySummary != "" {
		return meta.MemorySummary
	}

	return clipWithEllipsis(strings.TrimSpace(msg.Content), 240)
}

func decodePersistedThreadMessageMetadata(raw models.RawJSON) persistedThreadMessageMetadata {
	if len(raw) == 0 {
		return persistedThreadMessageMetadata{}
	}

	var meta persistedThreadMessageMetadata
	if err := json.Unmarshal(raw, &meta); err != nil {
		return persistedThreadMessageMetadata{}
	}

	return meta
}

func clipWithEllipsis(text string, maxChars int) string {
	text = strings.TrimSpace(text)
	if text == "" || maxChars <= 0 || len(text) <= maxChars {
		return text
	}

	return strings.TrimSpace(text[:maxChars]) + "..."
}
