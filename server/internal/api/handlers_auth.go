package api

import (
	"encoding/json"
	"net/http"

	"blitzorch/internal/logging"
	"blitzorch/internal/models"
)

// Register handles the POST /auth/register endpoint
func (h *APIHandler) Register(w http.ResponseWriter, r *http.Request) {
	logging.LogInfo("Received Register request")

	var req models.RegisterRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondError(w, http.StatusBadRequest, "Failed to decode register request body: %v", err)
		return
	}
	defer r.Body.Close()

	// Register user via WorkflowManager
	user, err := h.WorkflowManager.RegisterUser(r.Context(), &req)
	if err != nil {
		if err.Error() == "user with this username or email already exists" {
			respondError(w, http.StatusConflict, "User with this username or email already exists")
			return
		}
		respondError(w, http.StatusInternalServerError, "Failed to register user: %v", err)
		return
	}

	resp := models.AuthResponse{
		Success: true,
		Message: "User registered successfully",
		User:    user,
	}

	respondJSON(w, http.StatusCreated, resp)
	logging.LogInfo("User '%s' registered successfully", user.Username)
}

// Login handles the POST /auth/login endpoint
func (h *APIHandler) Login(w http.ResponseWriter, r *http.Request) {
	logging.LogInfo("Received Login request")

	var req models.LoginRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondError(w, http.StatusBadRequest, "Failed to decode login request body: %v", err)
		return
	}
	defer r.Body.Close()

	// Login user via WorkflowManager
	user, token, err := h.WorkflowManager.LoginUser(r.Context(), &req)
	if err != nil {
		if err.Error() == "invalid username or password" {
			respondError(w, http.StatusUnauthorized, "Invalid username or password")
			return
		}
		respondError(w, http.StatusInternalServerError, "Failed to login: %v", err)
		return
	}

	resp := models.AuthResponse{
		Success: true,
		Message: "Login successful",
		Token:   token,
		User:    user,
	}

	respondJSON(w, http.StatusOK, resp)
	logging.LogInfo("User '%s' logged in successfully", user.Username)
}
