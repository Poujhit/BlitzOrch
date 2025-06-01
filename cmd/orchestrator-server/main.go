package main

import (
	"BlitzOrch/internal/api/http"
	"BlitzOrch/internal/config"
	"BlitzOrch/internal/core/agent_hook"
	"BlitzOrch/internal/core/dependency_manager"
	"BlitzOrch/internal/core/execution_coordinator"
	"BlitzOrch/internal/core/workflow_manager"
	"BlitzOrch/internal/logging"
	"BlitzOrch/internal/state_manager"
	"os"
)

func main() {
	logging.InitLogger()
	defer logging.Logger.Sync()
	logging.Info("Logger initialized")
	logging.Info("Loading config")
	cfg, err := config.LoadConfig()
	if err != nil {
		logging.Fatal("Failed to load config", err)
	}
	logging.LogInfo("Configs loaded: %+v", cfg)

	logging.LogInfo("Starting orchestrator server")
	wm, err := workflow_manager.NewManager("./workflows.db")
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

	// Initialize Dependency Manager using the same database connection
	dm, err := dependency_manager.NewManager(wm.GetDB())
	if err != nil {
		logging.Fatal("Failed to initialize Dependency Manager", err)
		os.Exit(1)
	}
	logging.Info("Dependency Manager initialized.")

	// Start Supervisor to manage the PEP server
	logging.Info("Starting Supervisor daemon for PEP server management...")
	if err := dm.StartSupervisor(); err != nil {
		logging.LogError("Failed to start Supervisor: %v", err)
		logging.LogError("The orchestrator will continue but PEP server management may not work properly")
	} else {
		logging.Info("Supervisor started successfully")
	}

	// Setup graceful shutdown for Supervisor
	defer func() {
		logging.Info("Shutting down Supervisor daemon...")
		if err := dm.StopSupervisor(); err != nil {
			logging.LogError("Failed to stop Supervisor gracefully: %v", err)
		} else {
			logging.Info("Supervisor stopped successfully")
		}
	}()

	ah := agent_hook.NewSimpleAgentHook()
	logging.Info("Agent Hook (Simple) initialized.")

	stm := state_manager.NewManager(wm, nil)
	logging.Info("State Manager (partially initialized)")

	ec, err := execution_coordinator.NewManager(
		cfg.WorkerPoolSize,
		stm, // stm implements the StateUpdater interface
		ah,
		"localhost:50051",
	)
	if err != nil {
		logging.Fatal("Failed to initialize Execution Coordinator", err)
	}
	defer ec.Shutdown()

	stm.SetExecutionCoordinator(ec)
	logging.Info("State Manager: Execution Coordinator has been set and fully initialized")

	// --- Start HTTP Server (passing WM, STM, DM, and EC as dependencies) ---
	if err := http.StartHTTPServer(cfg.HTTPServerPort, wm, stm, dm, ec); err != nil {
		logging.Fatal("Failed to start HTTP server", err)
		os.Exit(1)
	}

	logging.Info("Orchestrator server stopped gracefully.")

}
