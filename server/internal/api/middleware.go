package api

import (
	"context"
	"net/http"
	"strings"

	"blitzorch/internal/logging"
	"blitzorch/internal/models"
	"blitzorch/internal/workflow"
)

// ContextKey represents the type for context keys
type ContextKey string

const (
	// UserContextKey is the key for storing user claims in context
	UserContextKey ContextKey = "user"
)

// CORSMiddleware adds CORS headers to allow frontend access
func CORSMiddleware(frontendURL string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			// Set CORS headers
			w.Header().Set("Access-Control-Allow-Origin", frontendURL)
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers", "Accept, Content-Type, Content-Length, Accept-Encoding, X-CSRF-Token, Authorization")
			w.Header().Set("Access-Control-Allow-Credentials", "true")

			// Handle preflight OPTIONS request
			if r.Method == "OPTIONS" {
				w.WriteHeader(http.StatusOK)
				return
			}

			next.ServeHTTP(w, r)
		})
	}
}

// JWTMiddleware creates a middleware that validates JWT tokens
func JWTMiddleware(wm *workflow.Manager) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			authHeader := r.Header.Get("Authorization")

			// Fallback: support ?token=xxx for SSE (EventSource doesn't support custom headers)
			var token string
			if authHeader == "" {
				token = r.URL.Query().Get("token")
				if token == "" {
					http.Error(w, "Authorization header or token query param required", http.StatusUnauthorized)
					return
				}
			} else {
				// Extract token from "Bearer <token>"
				bearerToken := strings.Split(authHeader, " ")
				if len(bearerToken) != 2 || strings.ToLower(bearerToken[0]) != "bearer" {
					http.Error(w, "Invalid authorization header format. Expected: Bearer <token>", http.StatusUnauthorized)
					return
				}
				token = bearerToken[1]
			}

			// Validate token
			claims, err := wm.ValidateJWTToken(token)
			if err != nil {
				logging.LogError("JWT validation failed: %v", err)
				http.Error(w, "Invalid or expired token", http.StatusUnauthorized)
				return
			}

			// Add user claims to request context
			ctx := context.WithValue(r.Context(), UserContextKey, claims)
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

// GetUserFromContext extracts user claims from request context
func GetUserFromContext(ctx context.Context) (*models.JWTClaims, bool) {
	claims, ok := ctx.Value(UserContextKey).(*models.JWTClaims)
	return claims, ok
}
