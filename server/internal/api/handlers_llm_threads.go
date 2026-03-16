package api

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"

	"blitzorch/internal/models"

	"github.com/go-chi/chi/v5"
)

type LLMCreateThreadRequest struct {
	Title string `json:"title"`
	Mode  string `json:"mode"`
}

type LLMUpdateThreadRequest struct {
	Title  *string `json:"title,omitempty"`
	Status *string `json:"status,omitempty"`
}

func (h *APIHandler) CreateLLMThread(w http.ResponseWriter, r *http.Request) {
	var req LLMCreateThreadRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondError(w, http.StatusBadRequest, "Invalid request body: %v", err)
		return
	}

	userID, ok := llmUserIDFromRequest(r)
	if !ok {
		respondError(w, http.StatusUnauthorized, "Unable to get user from context")
		return
	}

	thread, err := h.WorkflowManager.CreateLLMThread(r.Context(), userID, req.Mode, req.Title)
	if err != nil {
		respondError(w, http.StatusBadRequest, "Failed to create thread: %v", err)
		return
	}

	respondJSON(w, http.StatusCreated, thread)
}

func (h *APIHandler) ListLLMThreads(w http.ResponseWriter, r *http.Request) {
	userID, ok := llmUserIDFromRequest(r)
	if !ok {
		respondError(w, http.StatusUnauthorized, "Unable to get user from context")
		return
	}

	threads, err := h.WorkflowManager.ListLLMThreads(r.Context(), userID)
	if err != nil {
		respondError(w, http.StatusInternalServerError, "Failed to list threads: %v", err)
		return
	}

	respondJSON(w, http.StatusOK, threads)
}

func (h *APIHandler) GetLLMThread(w http.ResponseWriter, r *http.Request) {
	threadID := strings.TrimSpace(chi.URLParam(r, "thread_id"))
	if threadID == "" {
		respondError(w, http.StatusBadRequest, "thread_id is required")
		return
	}

	userID, ok := llmUserIDFromRequest(r)
	if !ok {
		respondError(w, http.StatusUnauthorized, "Unable to get user from context")
		return
	}

	thread, err := h.WorkflowManager.GetLLMThread(r.Context(), threadID, userID)
	if err != nil {
		if strings.Contains(err.Error(), "not found") {
			respondError(w, http.StatusNotFound, "%v", err)
			return
		}
		respondError(w, http.StatusInternalServerError, "Failed to get thread: %v", err)
		return
	}

	respondJSON(w, http.StatusOK, thread)
}

func (h *APIHandler) UpdateLLMThread(w http.ResponseWriter, r *http.Request) {
	threadID := strings.TrimSpace(chi.URLParam(r, "thread_id"))
	if threadID == "" {
		respondError(w, http.StatusBadRequest, "thread_id is required")
		return
	}

	var req LLMUpdateThreadRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondError(w, http.StatusBadRequest, "Invalid request body: %v", err)
		return
	}

	userID, ok := llmUserIDFromRequest(r)
	if !ok {
		respondError(w, http.StatusUnauthorized, "Unable to get user from context")
		return
	}

	thread, err := h.WorkflowManager.UpdateLLMThread(r.Context(), threadID, userID, req.Title, req.Status)
	if err != nil {
		switch {
		case strings.Contains(err.Error(), "not found"):
			respondError(w, http.StatusNotFound, "%v", err)
		case strings.Contains(err.Error(), "invalid"), strings.Contains(err.Error(), "required"):
			respondError(w, http.StatusBadRequest, "Failed to update thread: %v", err)
		default:
			respondError(w, http.StatusInternalServerError, "Failed to update thread: %v", err)
		}
		return
	}

	respondJSON(w, http.StatusOK, thread)
}

func (h *APIHandler) DeleteLLMThread(w http.ResponseWriter, r *http.Request) {
	threadID := strings.TrimSpace(chi.URLParam(r, "thread_id"))
	if threadID == "" {
		respondError(w, http.StatusBadRequest, "thread_id is required")
		return
	}

	userID, ok := llmUserIDFromRequest(r)
	if !ok {
		respondError(w, http.StatusUnauthorized, "Unable to get user from context")
		return
	}

	if err := h.WorkflowManager.DeleteLLMThread(r.Context(), threadID, userID); err != nil {
		if strings.Contains(err.Error(), "not found") {
			respondError(w, http.StatusNotFound, "%v", err)
			return
		}
		respondError(w, http.StatusInternalServerError, "Failed to delete thread: %v", err)
		return
	}

	respondJSON(w, http.StatusOK, map[string]interface{}{
		"success": true,
		"message": fmt.Sprintf("Thread '%s' deleted successfully", threadID),
	})
}

func llmUserIDFromRequest(r *http.Request) (string, bool) {
	userID := strings.TrimSpace(llmUserIDFromContext(r.Context()))
	return userID, userID != ""
}

func llmThreadIsActive(thread *models.LLMThread) bool {
	return thread != nil && thread.Status == models.LLMThreadStatusActive
}
