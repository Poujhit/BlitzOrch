package api

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"

	"blitzorch/internal/models"

	"github.com/go-chi/chi/v5"
)

func (h *APIHandler) ListLibraryAssets(w http.ResponseWriter, r *http.Request) {
	claims, ok := GetUserFromContext(r.Context())
	if !ok {
		respondError(w, http.StatusUnauthorized, "ListLibraryAssets failed: Unable to get user from context")
		return
	}

	userID := fmt.Sprintf("%d", claims.UserID)
	assetType := strings.TrimSpace(r.URL.Query().Get("asset_type"))
	status := strings.TrimSpace(r.URL.Query().Get("status"))

	assets, err := h.WorkflowManager.ListLibraryAssets(r.Context(), userID, assetType, status)
	if err != nil {
		if strings.Contains(err.Error(), "invalid library asset") {
			respondError(w, http.StatusBadRequest, "Failed to list library assets: %v", err)
			return
		}
		respondError(w, http.StatusInternalServerError, "Failed to list library assets: %v", err)
		return
	}

	respondJSON(w, http.StatusOK, map[string]interface{}{
		"assets": assets,
		"count":  len(assets),
	})
}

func (h *APIHandler) GetLibraryAsset(w http.ResponseWriter, r *http.Request) {
	claims, ok := GetUserFromContext(r.Context())
	if !ok {
		respondError(w, http.StatusUnauthorized, "GetLibraryAsset failed: Unable to get user from context")
		return
	}

	assetID := chi.URLParam(r, "asset_id")
	if assetID == "" {
		respondError(w, http.StatusBadRequest, "GetLibraryAsset failed: asset id is required")
		return
	}

	userID := fmt.Sprintf("%d", claims.UserID)
	asset, err := h.WorkflowManager.GetLibraryAsset(r.Context(), assetID, userID)
	if err != nil {
		if strings.Contains(err.Error(), "not found") {
			respondError(w, http.StatusNotFound, "Library asset '%s' not found", assetID)
			return
		}
		respondError(w, http.StatusInternalServerError, "Failed to get library asset '%s': %v", assetID, err)
		return
	}

	respondJSON(w, http.StatusOK, asset)
}

func (h *APIHandler) CreateLibraryAsset(w http.ResponseWriter, r *http.Request) {
	claims, ok := GetUserFromContext(r.Context())
	if !ok {
		respondError(w, http.StatusUnauthorized, "CreateLibraryAsset failed: Unable to get user from context")
		return
	}

	var req models.CreateLibraryAssetRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondError(w, http.StatusBadRequest, "Invalid request payload: %v", err)
		return
	}
	defer r.Body.Close()

	userID := fmt.Sprintf("%d", claims.UserID)
	asset, err := h.WorkflowManager.CreateLibraryAsset(r.Context(), userID, &req)
	if err != nil {
		if strings.Contains(err.Error(), "required") || strings.Contains(err.Error(), "invalid") {
			respondError(w, http.StatusBadRequest, "Failed to create library asset: %v", err)
			return
		}
		respondError(w, http.StatusInternalServerError, "Failed to create library asset: %v", err)
		return
	}

	respondJSON(w, http.StatusCreated, asset)
}

func (h *APIHandler) SaveWorkflowNodeToLibrary(w http.ResponseWriter, r *http.Request) {
	claims, ok := GetUserFromContext(r.Context())
	if !ok {
		respondError(w, http.StatusUnauthorized, "SaveWorkflowNodeToLibrary failed: Unable to get user from context")
		return
	}

	var req models.SaveWorkflowNodeToLibraryRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondError(w, http.StatusBadRequest, "Invalid request payload: %v", err)
		return
	}
	defer r.Body.Close()

	userID := fmt.Sprintf("%d", claims.UserID)
	asset, err := h.WorkflowManager.SaveWorkflowNodeToLibrary(r.Context(), userID, &req)
	if err != nil {
		if strings.Contains(err.Error(), "required") || strings.Contains(err.Error(), "invalid") || strings.Contains(err.Error(), "cannot be saved") || strings.Contains(err.Error(), "missing python_code") {
			respondError(w, http.StatusBadRequest, "Failed to save workflow node to library: %v", err)
			return
		}
		respondError(w, http.StatusInternalServerError, "Failed to save workflow node to library: %v", err)
		return
	}

	respondJSON(w, http.StatusCreated, asset)
}

func (h *APIHandler) UpdateLibraryAsset(w http.ResponseWriter, r *http.Request) {
	claims, ok := GetUserFromContext(r.Context())
	if !ok {
		respondError(w, http.StatusUnauthorized, "UpdateLibraryAsset failed: Unable to get user from context")
		return
	}

	assetID := chi.URLParam(r, "asset_id")
	if assetID == "" {
		respondError(w, http.StatusBadRequest, "UpdateLibraryAsset failed: asset id is required")
		return
	}

	var req models.UpdateLibraryAssetRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondError(w, http.StatusBadRequest, "Invalid request payload: %v", err)
		return
	}
	defer r.Body.Close()

	userID := fmt.Sprintf("%d", claims.UserID)
	asset, err := h.WorkflowManager.UpdateLibraryAsset(r.Context(), assetID, userID, &req)
	if err != nil {
		if strings.Contains(err.Error(), "not found") {
			respondError(w, http.StatusNotFound, "Library asset '%s' not found", assetID)
			return
		}
		if strings.Contains(err.Error(), "required") || strings.Contains(err.Error(), "invalid") {
			respondError(w, http.StatusBadRequest, "Failed to update library asset '%s': %v", assetID, err)
			return
		}
		respondError(w, http.StatusInternalServerError, "Failed to update library asset '%s': %v", assetID, err)
		return
	}

	respondJSON(w, http.StatusOK, asset)
}

func (h *APIHandler) DeleteLibraryAsset(w http.ResponseWriter, r *http.Request) {
	claims, ok := GetUserFromContext(r.Context())
	if !ok {
		respondError(w, http.StatusUnauthorized, "DeleteLibraryAsset failed: Unable to get user from context")
		return
	}

	assetID := chi.URLParam(r, "asset_id")
	if assetID == "" {
		respondError(w, http.StatusBadRequest, "DeleteLibraryAsset failed: asset id is required")
		return
	}

	userID := fmt.Sprintf("%d", claims.UserID)
	asset, err := h.WorkflowManager.ArchiveLibraryAsset(r.Context(), assetID, userID)
	if err != nil {
		if strings.Contains(err.Error(), "not found") {
			respondError(w, http.StatusNotFound, "Library asset '%s' not found", assetID)
			return
		}
		respondError(w, http.StatusInternalServerError, "Failed to archive library asset '%s': %v", assetID, err)
		return
	}

	respondJSON(w, http.StatusOK, asset)
}
