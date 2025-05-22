package main

import (
	"BlitzOrch/internal/api/http"
	"BlitzOrch/internal/config"
	"BlitzOrch/internal/logging"
	"os"
)

func main() {
	logging.InitLogger()
	defer logging.Logger.Sync()
	logging.LogInfo("Logger initialized")
	logging.LogInfo("Loading config")
	cfg, err := config.LoadConfig()
	if err != nil {
		logging.Fatal("Failed to load config", err)
	}
	logging.LogInfo("Configs loaded: %+v", cfg)

	logging.LogInfo("Starting orchestrator server")

	if err := http.StartHTTPServer(cfg.HTTPServerPort); err != nil {
		logging.Fatal("Failed to start HTTP server", err)
		os.Exit(1)
	}

	logging.LogInfo("Orchestrator server stopped gracefully.")

}
