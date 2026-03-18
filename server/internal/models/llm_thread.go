package models

import "time"

const (
	LLMThreadModeOrchestrator = "orchestrator"
	LLMThreadModeComposer     = "composer"

	LLMThreadStatusActive   = "active"
	LLMThreadStatusArchived = "archived"
)

type LLMThread struct {
	ID        string             `gorm:"primaryKey" json:"id"`
	UserID    string             `gorm:"index;not null" json:"user_id"`
	Mode      string             `gorm:"index;not null" json:"mode"`
	Title     string             `gorm:"not null" json:"title"`
	Status    string             `gorm:"index;not null" json:"status"`
	CreatedAt time.Time          `gorm:"autoCreateTime" json:"created_at"`
	UpdatedAt time.Time          `gorm:"autoUpdateTime" json:"updated_at"`
	Messages  []LLMThreadMessage `gorm:"foreignKey:ThreadID;constraint:OnUpdate:CASCADE,OnDelete:CASCADE;" json:"messages,omitempty"`
}

func (t *LLMThread) TableName() string {
	return "llm_threads"
}

type LLMThreadMessage struct {
	ID        string    `gorm:"primaryKey" json:"id"`
	ThreadID  string    `gorm:"index;not null" json:"thread_id"`
	Role      string    `gorm:"index;not null" json:"role"`
	Content   string    `gorm:"type:text" json:"content"`
	Metadata  RawJSON   `gorm:"type:json" json:"metadata,omitempty"`
	CreatedAt time.Time `gorm:"autoCreateTime" json:"created_at"`
}

func (m *LLMThreadMessage) TableName() string {
	return "llm_thread_messages"
}
