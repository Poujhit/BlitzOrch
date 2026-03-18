package llm

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"strings"
	"sync"
	"time"
)

const DefaultPausedSessionTTL = 15 * time.Minute

var (
	ErrPausedSessionNotFound       = errors.New("paused session not found")
	ErrPausedSessionExpired        = errors.New("paused session expired")
	ErrPausedSessionAlreadyResumed = errors.New("paused session already resumed")
	ErrPausedSessionBlankAnswer    = errors.New("answer is required")
)

type PausedSessionStatus string

const (
	PausedSessionStatusWaiting PausedSessionStatus = "waiting"
	PausedSessionStatusResumed PausedSessionStatus = "resumed"
)

type PausedSession struct {
	ID                string              `json:"id"`
	UserID            string              `json:"user_id"`
	ThreadID          string              `json:"thread_id"`
	Messages          []ChatMessage       `json:"messages"`
	PendingToolCallID string              `json:"pending_tool_call_id"`
	AskUser           AskUserPayload      `json:"ask_user"`
	Status            PausedSessionStatus `json:"status"`
	CreatedAt         time.Time           `json:"created_at"`
	ExpiresAt         time.Time           `json:"expires_at"`
	ResumedAt         *time.Time          `json:"resumed_at,omitempty"`
}

type PausedSessionStore struct {
	mu       sync.Mutex
	ttl      time.Duration
	sessions map[string]*PausedSession
	resumed  map[string]resumedSessionTombstone
}

type resumedSessionTombstone struct {
	UserID    string
	ExpiresAt time.Time
}

func NewPausedSessionStore(ttl time.Duration) *PausedSessionStore {
	if ttl <= 0 {
		ttl = DefaultPausedSessionTTL
	}

	return &PausedSessionStore{
		ttl:      ttl,
		sessions: make(map[string]*PausedSession),
		resumed:  make(map[string]resumedSessionTombstone),
	}
}

// Pause stores a waiting clarification session and returns only its ID.
// The paused state remains owned by the store until ClaimResume transfers it out.
func (s *PausedSessionStore) Pause(userID string, threadID string, messages []ChatMessage, pendingToolCallID string, askUser AskUserPayload) (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	now := time.Now().UTC()
	s.cleanupExpiredLocked(now)

	sessionID, err := newPausedSessionID()
	if err != nil {
		return "", err
	}

	session := &PausedSession{
		ID:                sessionID,
		UserID:            userID,
		ThreadID:          threadID,
		Messages:          cloneChatMessages(messages),
		PendingToolCallID: pendingToolCallID,
		AskUser:           askUser,
		Status:            PausedSessionStatusWaiting,
		CreatedAt:         now,
		ExpiresAt:         now.Add(s.ttl),
	}
	session.AskUser.SessionID = sessionID
	s.sessions[sessionID] = session

	return sessionID, nil
}

// ClaimResume atomically transfers ownership of a paused session to the caller.
// After a successful claim, the live session is no longer stored and duplicate resumes hit a tombstone.
func (s *PausedSessionStore) ClaimResume(sessionID string, userID string, answer string) (*PausedSession, error) {
	if strings.TrimSpace(answer) == "" {
		return nil, ErrPausedSessionBlankAnswer
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	now := time.Now().UTC()
	s.cleanupExpiredLocked(now)

	if tombstone, ok := s.resumed[sessionID]; ok {
		if tombstone.UserID == userID {
			return nil, ErrPausedSessionAlreadyResumed
		}
		return nil, ErrPausedSessionNotFound
	}

	session, ok := s.sessions[sessionID]
	if !ok || session.UserID != userID {
		return nil, ErrPausedSessionNotFound
	}
	if now.After(session.ExpiresAt) {
		delete(s.sessions, sessionID)
		return nil, ErrPausedSessionExpired
	}
	if session.Status != PausedSessionStatusWaiting {
		return nil, ErrPausedSessionAlreadyResumed
	}

	delete(s.sessions, sessionID)
	session.Status = PausedSessionStatusResumed
	session.ResumedAt = &now
	s.resumed[sessionID] = resumedSessionTombstone{
		UserID:    userID,
		ExpiresAt: session.ExpiresAt,
	}

	return session, nil
}

func (s *PausedSessionStore) cleanupExpiredLocked(now time.Time) {
	for id, session := range s.sessions {
		if now.After(session.ExpiresAt) {
			delete(s.sessions, id)
		}
	}

	for id, tombstone := range s.resumed {
		if now.After(tombstone.ExpiresAt) {
			delete(s.resumed, id)
		}
	}
}

func cloneChatMessages(messages []ChatMessage) []ChatMessage {
	if len(messages) == 0 {
		return nil
	}

	cloned := make([]ChatMessage, 0, len(messages))
	for _, msg := range messages {
		clonedMsg := msg
		if len(msg.ToolCalls) > 0 {
			clonedMsg.ToolCalls = append([]ToolCall(nil), msg.ToolCalls...)
		}
		cloned = append(cloned, clonedMsg)
	}

	return cloned
}

func newPausedSessionID() (string, error) {
	buf := make([]byte, 16)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}

	return hex.EncodeToString(buf), nil
}
