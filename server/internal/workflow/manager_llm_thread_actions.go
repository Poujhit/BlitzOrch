package workflow

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"blitzorch/internal/models"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

func (m *Manager) CreateLLMThreadWorkflowPreview(
	ctx context.Context,
	threadID, userID string,
	req *models.CreateWorkflowPreviewRequest,
) (*models.LLMThreadMessage, error) {
	if req == nil {
		return nil, fmt.Errorf("workflow preview request is required")
	}

	preview, err := m.buildWorkflowPreview(userID, req)
	if err != nil {
		return nil, err
	}

	messageID, err := newLLMRecordID("msg")
	if err != nil {
		return nil, fmt.Errorf("failed to create workflow preview message id: %w", err)
	}

	metadata, err := models.EncodePersistedThreadMessageMetadata(models.PersistedThreadMessageMetadata{
		Preview: preview,
	})
	if err != nil {
		return nil, fmt.Errorf("failed to encode workflow preview metadata: %w", err)
	}

	now := time.Now().UTC()
	message := &models.LLMThreadMessage{
		ID:        messageID,
		ThreadID:  threadID,
		Role:      "assistant",
		Content:   "",
		Metadata:  metadata,
		CreatedAt: now,
	}

	if err := m.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		thread, err := lockLLMThreadForUpdate(tx, threadID, userID)
		if err != nil {
			return err
		}
		if thread.Status != models.LLMThreadStatusActive {
			return fmt.Errorf("thread '%s' is archived", threadID)
		}

		if err := tx.Create(message).Error; err != nil {
			return fmt.Errorf("failed to create workflow preview message: %w", err)
		}
		if err := tx.Model(thread).Update("updated_at", now).Error; err != nil {
			return fmt.Errorf("failed to update thread timestamp: %w", err)
		}
		return nil
	}); err != nil {
		return nil, err
	}

	return message, nil
}

func (m *Manager) MarkLatestLLMThreadWorkflowPreviewSaved(
	ctx context.Context,
	threadID, userID string,
	definition *models.WorkflowDefinition,
) (*models.LLMThreadMessage, error) {
	if definition == nil || strings.TrimSpace(threadID) == "" {
		return nil, nil
	}

	var updated *models.LLMThreadMessage
	err := m.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		thread, err := lockLLMThreadForUpdate(tx, threadID, userID)
		if err != nil {
			return err
		}

		var messages []models.LLMThreadMessage
		if err := tx.
			Where("thread_id = ?", threadID).
			Order("created_at DESC").
			Find(&messages).Error; err != nil {
			return fmt.Errorf("failed to load workflow preview messages: %w", err)
		}

		var selected *models.LLMThreadMessage
		for idx := range messages {
			message := &messages[idx]
			meta := models.DecodePersistedThreadMessageMetadata(message.Metadata)
			if meta.Preview == nil {
				continue
			}
			if meta.Preview.SavedAt != nil || strings.TrimSpace(meta.Preview.SavedWorkflowID) != "" {
				continue
			}
			if strings.TrimSpace(meta.Preview.WorkflowDefinition.WorkflowID) == strings.TrimSpace(definition.WorkflowID) {
				selected = message
				break
			}
			if selected == nil {
				selected = message
			}
		}

		if selected == nil {
			return nil
		}

		meta := models.DecodePersistedThreadMessageMetadata(selected.Metadata)
		if meta.Preview == nil {
			return nil
		}

		now := time.Now().UTC()
		meta.Preview.WorkflowDefinition = *definition
		meta.Preview.SavedWorkflowID = definition.WorkflowID
		meta.Preview.SavedAt = &now

		metadata, err := models.EncodePersistedThreadMessageMetadata(meta)
		if err != nil {
			return fmt.Errorf("failed to encode saved workflow preview metadata: %w", err)
		}

		if err := tx.Model(selected).Update("metadata", metadata).Error; err != nil {
			return fmt.Errorf("failed to update workflow preview message: %w", err)
		}
		if err := tx.Model(thread).Update("updated_at", now).Error; err != nil {
			return fmt.Errorf("failed to update thread timestamp: %w", err)
		}

		selected.Metadata = metadata
		copyMessage := *selected
		updated = &copyMessage
		return nil
	})
	if err != nil {
		return nil, err
	}

	return updated, nil
}

func (m *Manager) CreateComposerHandoff(
	ctx context.Context,
	sourceThreadID, userID string,
	req *models.CreateComposerHandoffRequest,
) (*models.LLMThreadMessage, *models.LLMThread, error) {
	if req == nil {
		return nil, nil, fmt.Errorf("handoff request is required")
	}

	handoff, destinationTitle, err := normalizeComposerHandoff(sourceThreadID, req)
	if err != nil {
		return nil, nil, err
	}

	sourceMessageID, err := newLLMRecordID("msg")
	if err != nil {
		return nil, nil, fmt.Errorf("failed to create handoff message id: %w", err)
	}

	now := time.Now().UTC()
	var destinationThread *models.LLMThread
	var destinationMessage *models.LLMThreadMessage

	if req.CreateThread {
		threadID, err := newLLMRecordID("thread")
		if err != nil {
			return nil, nil, fmt.Errorf("failed to create composer thread id: %w", err)
		}
		destinationThread = &models.LLMThread{
			ID:        threadID,
			UserID:    userID,
			Mode:      models.LLMThreadModeComposer,
			Title:     destinationTitle,
			Status:    models.LLMThreadStatusActive,
			CreatedAt: now,
			UpdatedAt: now,
		}
		handoff.DestinationThreadID = destinationThread.ID

		destinationMetadata, err := models.EncodePersistedThreadMessageMetadata(models.PersistedThreadMessageMetadata{
			Handoff: handoff,
		})
		if err != nil {
			return nil, nil, fmt.Errorf("failed to encode composer handoff metadata: %w", err)
		}

		destinationMessageID, err := newLLMRecordID("msg")
		if err != nil {
			return nil, nil, fmt.Errorf("failed to create composer handoff message id: %w", err)
		}

		destinationMessage = &models.LLMThreadMessage{
			ID:        destinationMessageID,
			ThreadID:  destinationThread.ID,
			Role:      "assistant",
			Content:   "",
			Metadata:  destinationMetadata,
			CreatedAt: now,
		}
	}

	sourceMetadata, err := models.EncodePersistedThreadMessageMetadata(models.PersistedThreadMessageMetadata{
		Handoff: handoff,
	})
	if err != nil {
		return nil, nil, fmt.Errorf("failed to encode handoff metadata: %w", err)
	}

	sourceMessage := &models.LLMThreadMessage{
		ID:        sourceMessageID,
		ThreadID:  sourceThreadID,
		Role:      "assistant",
		Content:   "",
		Metadata:  sourceMetadata,
		CreatedAt: now,
	}

	if err := m.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		sourceThread, err := lockLLMThreadForUpdate(tx, sourceThreadID, userID)
		if err != nil {
			return err
		}
		if sourceThread.Status != models.LLMThreadStatusActive {
			return fmt.Errorf("thread '%s' is archived", sourceThreadID)
		}

		if destinationThread != nil {
			if err := tx.Create(destinationThread).Error; err != nil {
				return fmt.Errorf("failed to create composer thread: %w", err)
			}
			if err := tx.Create(destinationMessage).Error; err != nil {
				return fmt.Errorf("failed to create composer handoff message: %w", err)
			}
		}

		if err := tx.Create(sourceMessage).Error; err != nil {
			return fmt.Errorf("failed to create handoff message: %w", err)
		}
		if err := tx.Model(sourceThread).Update("updated_at", now).Error; err != nil {
			return fmt.Errorf("failed to update source thread timestamp: %w", err)
		}
		return nil
	}); err != nil {
		return nil, nil, err
	}

	return sourceMessage, destinationThread, nil
}

func (m *Manager) buildWorkflowPreview(userID string, req *models.CreateWorkflowPreviewRequest) (*models.WorkflowPreview, error) {
	definition := req.WorkflowDefinition
	definition.UserID = userID
	if strings.TrimSpace(definition.WorkflowID) == "" {
		workflowID, err := newLLMRecordID("wf")
		if err != nil {
			return nil, fmt.Errorf("failed to create workflow id: %w", err)
		}
		definition.WorkflowID = workflowID
	}
	for idx := range definition.Nodes {
		if definition.Nodes[idx].NodeType == "python" && strings.TrimSpace(definition.Nodes[idx].FunctionName) == "" {
			definition.Nodes[idx].FunctionName = "main"
		}
	}
	if _, err := m.ValidateWorkflowDefinition(&definition); err != nil {
		return nil, fmt.Errorf("invalid workflow preview: %w", err)
	}

	preview := &models.WorkflowPreview{
		WorkflowDefinition: definition,
		IntentSummary:      strings.TrimSpace(req.IntentSummary),
		InitialContext:     req.InitialContext,
		ReuseSourceType:    strings.TrimSpace(req.ReuseSourceType),
		ReuseSourceID:      strings.TrimSpace(req.ReuseSourceID),
		ReuseSourceName:    strings.TrimSpace(req.ReuseSourceName),
		CreatedAt:          time.Now().UTC(),
	}

	return preview, nil
}

func lockLLMThreadForUpdate(tx *gorm.DB, threadID, userID string) (*models.LLMThread, error) {
	var thread models.LLMThread
	if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).
		First(&thread, "id = ? AND user_id = ?", threadID, userID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, fmt.Errorf("thread '%s' not found", threadID)
		}
		return nil, fmt.Errorf("failed to load thread: %w", err)
	}

	return &thread, nil
}

func normalizeComposerHandoff(sourceThreadID string, req *models.CreateComposerHandoffRequest) (*models.ComposerHandoff, string, error) {
	title := strings.TrimSpace(req.Title)
	goal := strings.TrimSpace(req.WorkflowGoal)
	intentSummary := strings.TrimSpace(req.IntentSummary)
	outline := strings.TrimSpace(req.SuggestedWorkflowOutline)
	if goal == "" {
		return nil, "", fmt.Errorf("workflow_goal is required")
	}
	if title == "" {
		title = goal
	}

	destinationTitle := "Build workflow: " + clipForTitle(title)
	return &models.ComposerHandoff{
		SourceThreadID:           strings.TrimSpace(sourceThreadID),
		Title:                    title,
		IntentSummary:            intentSummary,
		WorkflowGoal:             goal,
		Constraints:              trimNonEmpty(req.Constraints),
		RelevantOutputs:          req.RelevantOutputs,
		InitialContext:           req.InitialContext,
		SuggestedWorkflowOutline: outline,
		CreatedAt:                time.Now().UTC(),
	}, destinationTitle, nil
}

func clipForTitle(value string) string {
	const max = 80
	value = strings.TrimSpace(value)
	if len(value) <= max {
		return value
	}
	return strings.TrimSpace(value[:max])
}

func trimNonEmpty(values []string) []string {
	if len(values) == 0 {
		return nil
	}
	result := make([]string, 0, len(values))
	for _, value := range values {
		if trimmed := strings.TrimSpace(value); trimmed != "" {
			result = append(result, trimmed)
		}
	}
	if len(result) == 0 {
		return nil
	}
	return result
}
