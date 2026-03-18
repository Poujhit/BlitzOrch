package workflow

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"time"

	"blitzorch/internal/models"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

func (m *Manager) CreateLLMThread(ctx context.Context, userID, mode, title string) (*models.LLMThread, error) {
	mode = strings.TrimSpace(mode)
	title = strings.TrimSpace(title)

	if err := validateLLMThreadMode(mode); err != nil {
		return nil, err
	}
	if title == "" {
		return nil, fmt.Errorf("thread title is required")
	}

	threadID, err := newLLMRecordID("thread")
	if err != nil {
		return nil, fmt.Errorf("failed to create thread id: %w", err)
	}

	thread := &models.LLMThread{
		ID:     threadID,
		UserID: userID,
		Mode:   mode,
		Title:  title,
		Status: models.LLMThreadStatusActive,
	}

	if err := m.db.WithContext(ctx).Create(thread).Error; err != nil {
		return nil, fmt.Errorf("failed to create thread: %w", err)
	}

	return thread, nil
}

func (m *Manager) ListLLMThreads(ctx context.Context, userID string) ([]*models.LLMThread, error) {
	var threads []*models.LLMThread
	if err := m.db.WithContext(ctx).
		Where("user_id = ?", userID).
		Order("updated_at DESC").
		Find(&threads).Error; err != nil {
		return nil, fmt.Errorf("failed to list threads: %w", err)
	}

	return threads, nil
}

func (m *Manager) GetLLMThread(ctx context.Context, threadID, userID string) (*models.LLMThread, error) {
	var thread models.LLMThread
	if err := m.db.WithContext(ctx).
		Preload("Messages", func(db *gorm.DB) *gorm.DB {
			return db.Order("created_at ASC")
		}).
		First(&thread, "id = ? AND user_id = ?", threadID, userID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, fmt.Errorf("thread '%s' not found", threadID)
		}
		return nil, fmt.Errorf("failed to get thread: %w", err)
	}

	return &thread, nil
}

func (m *Manager) UpdateLLMThread(ctx context.Context, threadID, userID string, title *string, status *string) (*models.LLMThread, error) {
	updates := map[string]interface{}{}

	if title != nil {
		trimmed := strings.TrimSpace(*title)
		if trimmed == "" {
			return nil, fmt.Errorf("thread title is required")
		}
		updates["title"] = trimmed
	}

	if status != nil {
		trimmed := strings.TrimSpace(*status)
		if err := validateLLMThreadStatus(trimmed); err != nil {
			return nil, err
		}
		updates["status"] = trimmed
	}

	if len(updates) == 0 {
		return m.GetLLMThread(ctx, threadID, userID)
	}

	updates["updated_at"] = time.Now().UTC()

	result := m.db.WithContext(ctx).
		Model(&models.LLMThread{}).
		Where("id = ? AND user_id = ?", threadID, userID).
		Updates(updates)
	if result.Error != nil {
		return nil, fmt.Errorf("failed to update thread: %w", result.Error)
	}
	if result.RowsAffected == 0 {
		return nil, fmt.Errorf("thread '%s' not found", threadID)
	}

	return m.GetLLMThread(ctx, threadID, userID)
}

func (m *Manager) DeleteLLMThread(ctx context.Context, threadID, userID string) error {
	result := m.db.WithContext(ctx).
		Where("id = ? AND user_id = ?", threadID, userID).
		Delete(&models.LLMThread{})
	if result.Error != nil {
		return fmt.Errorf("failed to delete thread: %w", result.Error)
	}
	if result.RowsAffected == 0 {
		return fmt.Errorf("thread '%s' not found", threadID)
	}

	return nil
}

func (m *Manager) AppendLLMThreadMessage(ctx context.Context, threadID, userID, role, content string, metadata models.RawJSON) (*models.LLMThreadMessage, error) {
	role = strings.TrimSpace(role)
	if role != "user" && role != "assistant" {
		return nil, fmt.Errorf("invalid thread message role '%s'", role)
	}

	messageID, err := newLLMRecordID("msg")
	if err != nil {
		return nil, fmt.Errorf("failed to create message id: %w", err)
	}

	now := time.Now().UTC()
	message := &models.LLMThreadMessage{
		ID:        messageID,
		ThreadID:  threadID,
		Role:      role,
		Content:   content,
		Metadata:  metadata,
		CreatedAt: now,
	}

	err = m.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var thread models.LLMThread
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).
			First(&thread, "id = ? AND user_id = ?", threadID, userID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return fmt.Errorf("thread '%s' not found", threadID)
			}
			return fmt.Errorf("failed to load thread: %w", err)
		}

		if err := tx.Create(message).Error; err != nil {
			return fmt.Errorf("failed to create thread message: %w", err)
		}

		if err := tx.Model(&thread).Update("updated_at", now).Error; err != nil {
			return fmt.Errorf("failed to update thread timestamp: %w", err)
		}

		return nil
	})
	if err != nil {
		return nil, err
	}

	return message, nil
}

func validateLLMThreadMode(mode string) error {
	switch mode {
	case models.LLMThreadModeOrchestrator, models.LLMThreadModeComposer:
		return nil
	default:
		return fmt.Errorf("invalid thread mode '%s'", mode)
	}
}

func validateLLMThreadStatus(status string) error {
	switch status {
	case models.LLMThreadStatusActive, models.LLMThreadStatusArchived:
		return nil
	default:
		return fmt.Errorf("invalid thread status '%s'", status)
	}
}

func newLLMRecordID(prefix string) (string, error) {
	buf := make([]byte, 12)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}

	return fmt.Sprintf("%s_%s", prefix, hex.EncodeToString(buf)), nil
}
