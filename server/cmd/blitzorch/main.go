package main

import (
	"os"
	"time"

	"blitzorch/internal/api"
	"blitzorch/internal/config"
	"blitzorch/internal/database"
	"blitzorch/internal/executor"
	"blitzorch/internal/logging"
	"blitzorch/internal/state"
	"blitzorch/internal/workflow"
)

func main() {
	logging.InitLogger()
	defer logging.Logger.Sync()
	logging.Info("Logger initialized")
	logging.Info("Loading config")
	cfg, err := config.LoadConfig()
	logging.Info(cfg.FrontendURL)
	if err != nil {
		logging.Fatal("Failed to load config", err)
	}
	logging.LogInfo("Configs loaded: %+v", cfg)

	// Initialize the database connection using the new database package
	db, err := database.InitDatabase(cfg)
	if err != nil {
		logging.Fatal("Failed to initialize database", err)
	}

	// Initialize the Workflow Manager
	wm, err := workflow.NewManager(db)
	if err != nil {
		logging.Fatal("Failed to initialize Workflow Manager with DB", err)
		os.Exit(1)
	}
	defer func() {
		if err := wm.Close(); err != nil {
			logging.Fatal("Failed to close Workflow Manager DB", err)
		}
	}()
	logging.Info("Workflow Manager initialized.")

	// Initialize the Agent Hook
	ah := executor.NewSimpleAgentHook()
	logging.Info("Agent Hook (Simple) initialized.")

	// Connect to NATS
	natsClient, err := executor.NewNATSClient(
		cfg.NATSUrl,
		time.Duration(cfg.NATSTaskTimeout)*time.Second,
	)
	if err != nil {
		logging.LogError("Failed to connect to NATS: %v (Python execution will be unavailable)", err)
		// Don't fatal — allow orchestrator to start without NATS for non-Python workflows
		natsClient = nil
	}

	// Initialize the Execution Coordinator
	ec, err := executor.NewManager(
		cfg.WorkerPoolSize,
		ah,
		natsClient,
	)
	if err != nil {
		logging.Fatal("Failed to initialize Execution Coordinator", err)
	}
	defer ec.Shutdown()

	// Initialize the State Manager
	stm := state.NewManager(wm, ec)
	logging.Info("State Manager initialized with Executor")

	logging.Info("Starting orchestrator server")

	// --- Start HTTP Server (passing WM, STM, and EC as dependencies) ---
	if err := api.StartHTTPServer(cfg.HTTPServerPort, cfg, wm, stm, ec); err != nil {
		logging.Fatal("Failed to start HTTP server", err)
		os.Exit(1)
	}

	logging.Info("Orchestrator server stopped gracefully.")
}
