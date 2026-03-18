package api

import (
	"context"
	"fmt"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"blitzorch/internal/callback"
	"blitzorch/internal/config"
	"blitzorch/internal/executor"
	"blitzorch/internal/logging"
	"blitzorch/internal/state"
	"blitzorch/internal/workflow"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
)

func StartHTTPServer(port int, cfg *config.Config, wm *workflow.Manager, stm *state.Manager, ec *executor.Manager) error {
	handler := NewAPIHandler(wm, stm, ec, cfg)
	router := chi.NewRouter()

	// Initialize callback dispatcher
	callbackSecret := os.Getenv("CALLBACK_SECRET")
	callbackDispatcher := callback.NewDispatcher(stm, callbackSecret)
	handler.CallbackDispatcher = callbackDispatcher

	router.Use(middleware.RequestID)
	router.Use(middleware.RealIP)
	router.Use(middleware.Logger)
	router.Use(middleware.Recoverer)
	router.Use(middleware.Timeout(2260 * time.Second))
	router.Use(CORSMiddleware(cfg.FrontendURL))

	// Public routes
	router.Post("/auth/register", handler.Register)
	router.Post("/auth/login", handler.Login)

	// Health check endpoint
	router.Get("/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		w.Write([]byte(`{"status": "OK"}`))
	})

	// Debug endpoints for worker pool monitoring
	router.Get("/debug/workers", handler.GetWorkerPoolDebug)
	router.Post("/debug/workers/test", handler.TestWorkerPoolConnectivity)

	// Protected routes
	router.Group(func(r chi.Router) {
		r.Use(JWTMiddleware(wm))

		// Workflow CRUD
		r.Post("/workflows", handler.CreateWorkflow)
		r.Get("/workflows", handler.ListWorkflows)
		r.Get("/workflows/{workflow_id}", handler.GetWorkflowByID)
		r.Put("/workflows/{workflow_id}", handler.UpdateWorkflow)
		r.Delete("/workflows/{workflow_id}", handler.DeleteWorkflow)
		r.Post("/workflows/{workflow_id}/trigger", handler.TriggerWorkflow)

		// Execution status & streaming
		r.Get("/instances/{instance_id}/status", handler.GetWorkflowStatus)
		r.Get("/instances/{instance_id}/stream", handler.StreamInstance)

		// Workflow runs (execution history)
		r.Get("/workflows/{workflow_id}/runs", handler.ListWorkflowRuns)
		r.Get("/runs/{instance_id}", handler.GetRun)

		// Node operations
		r.Get("/nodes/types", handler.GetNodeTypes)
		r.Post("/nodes/speedrun", handler.SpeedrunNode)

		// Dependency management (save packages to DB + install on workers via NATS)
		r.Post("/dependencies", handler.UpsertDependencies)
		r.Get("/dependencies", handler.GetDependencies)
		r.Post("/dependencies/install", handler.RetriggerInstall)

		// Reusable library assets
		r.Get("/library/assets", handler.ListLibraryAssets)
		r.Post("/library/assets", handler.CreateLibraryAsset)
		r.Post("/library/assets/node-templates/from-workflow-node", handler.SaveWorkflowNodeToLibrary)
		r.Get("/library/assets/{asset_id}", handler.GetLibraryAsset)
		r.Patch("/library/assets/{asset_id}", handler.UpdateLibraryAsset)
		r.Delete("/library/assets/{asset_id}", handler.DeleteLibraryAsset)

		// LLM orchestration
		r.Post("/llm/threads", handler.CreateLLMThread)
		r.Get("/llm/threads", handler.ListLLMThreads)
		r.Get("/llm/threads/{thread_id}", handler.GetLLMThread)
		r.Patch("/llm/threads/{thread_id}", handler.UpdateLLMThread)
		r.Delete("/llm/threads/{thread_id}", handler.DeleteLLMThread)
		r.Post("/llm/run", handler.RunLLM)
		r.Post("/llm/respond", handler.RespondLLM)
	})

	serverAddr := fmt.Sprintf(":%d", port)
	srv := &http.Server{
		Addr:         serverAddr,
		Handler:      router,
		WriteTimeout: 0, // Disabled for SSE streaming (long-lived connections)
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
