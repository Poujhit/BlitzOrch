package http

import (
	"context"
	"fmt"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"BlitzOrch/internal/config"
	"BlitzOrch/internal/core/dependency_manager"
	"BlitzOrch/internal/core/execution_coordinator"
	"BlitzOrch/internal/core/workflow_manager"
	"BlitzOrch/internal/logging"
	"BlitzOrch/internal/state_manager"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
)

func StartHTTPServer(port int, cfg *config.Config, wm *workflow_manager.Manager, stm *state_manager.Manager, dm *dependency_manager.Manager, ec *execution_coordinator.Manager) error {
	handler := NewAPIHandler(wm, stm, dm, ec, cfg.PythonExecutionMode)
	router := chi.NewRouter()

	router.Use(middleware.RequestID)
	router.Use(middleware.RealIP)
	router.Use(middleware.Logger)
	router.Use(middleware.Recoverer)
	router.Use(middleware.Timeout(2260 * time.Second))
	router.Use(CORSMiddleware(cfg.FrontendURL))

	// Public routes
	router.Post("/auth/register", handler.Register)
	router.Post("/auth/login", handler.Login)
	router.Get("/api/dependencies", handler.GetDependencies)

	// Health check endpoint
	router.Get("/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		w.Write([]byte(`{"status": "OK"}`))
	})

	// Python Execution Plane status endpoint
	router.Get("/pep/status", handler.GetPEPStatus)

	// Debug endpoints for worker pool monitoring
	router.Get("/debug/workers", handler.GetWorkerPoolDebug)
	router.Post("/debug/workers/test", handler.TestWorkerPoolConnectivity)

	// Protected routes
	router.Group(func(r chi.Router) {
		r.Use(JWTMiddleware(wm))

		r.Post("/workflows", handler.CreateWorkflow)
		r.Get("/workflows", handler.ListWorkflows)
		r.Get("/workflows/{workflow_id}", handler.GetWorkflowByID)
		r.Put("/workflows/{workflow_id}", handler.UpdateWorkflow)
		r.Delete("/workflows/{workflow_id}", handler.DeleteWorkflow)
		r.Post("/workflows/{workflow_id}/trigger", handler.TriggerWorkflow)
		r.Get("/instances/{instance_id}/status", handler.GetWorkflowStatus)

		r.Post("/api/dependencies", handler.UpsertDependencies)
	})

	serverAddr := fmt.Sprintf(":%d", port)
	srv := &http.Server{
		Addr:    serverAddr,
		Handler: router,
		// Good practice to set timeouts to avoid Slowloris attacks
		WriteTimeout: 15 * time.Second,
		ReadTimeout:  15 * time.Second,
		IdleTimeout:  60 * time.Second,
	}

	// Goroutine to start the server
	go func() {
		logging.Logger.Info(fmt.Sprintf("HTTP server listening on %s", serverAddr))
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			logging.Logger.Error(fmt.Sprintf("HTTP server failed to listen: %v", err))
			os.Exit(1)
		}
	}()

	// Graceful shutdown
	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
	<-quit

	logging.Logger.Info("Shutting down HTTP server...")

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	if err := srv.Shutdown(ctx); err != nil {
		return fmt.Errorf("HTTP server graceful shutdown failed: %v", err)
	}

	logging.Logger.Info("HTTP server gracefully stopped.")
	return nil
}
