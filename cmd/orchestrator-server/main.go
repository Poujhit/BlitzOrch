package main

import (
	"BlitzOrch/internal/api/http"
	"BlitzOrch/internal/config"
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

	stm := state_manager.NewManager(wm)
	logging.Info("State Manager initialized.")

	// --- Start HTTP Server (passing WM as dependency) ---
	if err := http.StartHTTPServer(cfg.HTTPServerPort, wm, stm); err != nil {
		logging.Fatal("Failed to start HTTP server", err)
		os.Exit(1)
	}

	logging.Info("Orchestrator server stopped gracefully.")

}
