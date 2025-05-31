package dependency_manager

import (
	"BlitzOrch/internal/core/types"
	"BlitzOrch/internal/logging"
	"context"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"sync"
	"time"

	"gorm.io/gorm"
)

// Manager handles system-wide Python dependencies and PEP server management
type Manager struct {
	db                   *gorm.DB
	mu                   sync.RWMutex
	cachedDependencies   []types.PipPackage
	pepProcessPID        int
	pepRestartInProgress bool
}

// NewManager creates a new dependency manager
func NewManager(db *gorm.DB) (*Manager, error) {
	dm := &Manager{
		db: db,
	}

	// Initialize the dependencies table
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	if err := dm.db.WithContext(ctx).AutoMigrate(&types.DependencyDB{}); err != nil {
		return nil, fmt.Errorf("failed to auto-migrate dependencies table: %w", err)
	}

	// Load dependencies into cache
	if err := dm.loadDependenciesIntoCache(ctx); err != nil {
		return nil, fmt.Errorf("failed to load dependencies into cache: %w", err)
	}

	logging.LogInfo("Dependency Manager initialized with %d cached dependencies", len(dm.cachedDependencies))
	return dm, nil
}

// loadDependenciesIntoCache loads all dependencies from the database into memory
func (dm *Manager) loadDependenciesIntoCache(ctx context.Context) error {
	var dependencyDBs []types.DependencyDB
	if err := dm.db.WithContext(ctx).Find(&dependencyDBs).Error; err != nil {
		return fmt.Errorf("failed to fetch dependencies from database: %w", err)
	}

	dm.cachedDependencies = make([]types.PipPackage, 0, len(dependencyDBs))
	for _, depDB := range dependencyDBs {
		var pipPkg types.PipPackage
		if err := json.Unmarshal(depDB.PackageInfo, &pipPkg); err != nil {
			logging.LogError("Failed to unmarshal dependency %s: %v", depDB.Name, err)
			continue
		}
		dm.cachedDependencies = append(dm.cachedDependencies, pipPkg)
	}

	return nil
}

// UpsertDependencies updates the system dependencies and restarts the PEP server
func (dm *Manager) UpsertDependencies(ctx context.Context, dependencies []types.PipPackage) error {
	dm.mu.Lock()
	defer dm.mu.Unlock()

	if dm.pepRestartInProgress {
		return fmt.Errorf("PEP server restart already in progress, please wait")
	}

	// Start transaction to update dependencies
	err := dm.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		// Clear existing dependencies
		if err := tx.Where("1=1").Delete(&types.DependencyDB{}).Error; err != nil {
			return fmt.Errorf("failed to clear existing dependencies: %w", err)
		}

		// Insert new dependencies
		for _, dep := range dependencies {
			packageInfoBytes, err := json.Marshal(dep)
			if err != nil {
				return fmt.Errorf("failed to marshal dependency %s: %w", dep.Name, err)
			}

			depDB := types.DependencyDB{
				Name:        dep.Name,
				Version:     dep.Version,
				Source:      dep.Source,
				Username:    dep.Username,
				Password:    dep.Password,
				PackageInfo: packageInfoBytes,
			}

			if err := tx.Create(&depDB).Error; err != nil {
				return fmt.Errorf("failed to create dependency %s: %w", dep.Name, err)
			}
		}

		return nil
	})

	if err != nil {
		return fmt.Errorf("failed to upsert dependencies: %w", err)
	}

	// Update cache
	dm.cachedDependencies = make([]types.PipPackage, len(dependencies))
	copy(dm.cachedDependencies, dependencies)

	logging.LogInfo("Successfully upserted %d dependencies", len(dependencies))

	// Restart PEP server asynchronously
	go dm.restartPEPServer()

	return nil
}

// GetDependencies returns the current system dependencies
func (dm *Manager) GetDependencies() []types.PipPackage {
	dm.mu.RLock()
	defer dm.mu.RUnlock()

	// Return a copy to prevent external modifications
	deps := make([]types.PipPackage, len(dm.cachedDependencies))
	copy(deps, dm.cachedDependencies)
	return deps
}

// restartPEPServer stops and starts the PEP server
func (dm *Manager) restartPEPServer() {
	dm.pepRestartInProgress = true
	defer func() {
		dm.pepRestartInProgress = false
	}()

	logging.LogInfo("Starting PEP server restart process...")

	// Stop the current PEP server if running
	if err := dm.stopPEPServer(); err != nil {
		logging.LogError("Failed to stop PEP server: %v", err)
	}

	// Wait a moment for the server to fully stop
	time.Sleep(2 * time.Second)

	// Start the PEP server
	if err := dm.startPEPServer(); err != nil {
		logging.LogError("Failed to start PEP server: %v", err)
		return
	}

	logging.LogInfo("PEP server restart completed successfully")
}

// stopPEPServer stops the currently running PEP server
func (dm *Manager) stopPEPServer() error {
	// Find the PEP server process
	cmd := exec.Command("pkill", "-f", "pep_server.py")
	if err := cmd.Run(); err != nil {
		logging.LogInfo("Failed to kill PEP server processes: %v (this might be normal if no PEP server was running)", err)
	}

	return nil
}

// startPEPServer starts the PEP server with dependency installation
func (dm *Manager) startPEPServer() error {
	// Try different possible paths for the project root (where run_pep.sh is located)
	possiblePaths := []string{
		".",
		"..",
		"../..",
	}

	var projectRoot string
	var found bool

	// Check which path contains the run_pep.sh script
	for _, path := range possiblePaths {
		scriptPath := path + "/run_pep.sh"
		if _, err := os.Stat(scriptPath); err == nil {
			projectRoot = path
			found = true
			break
		}
	}

	if !found {
		return fmt.Errorf("run_pep.sh script not found in any of the expected locations")
	}

	// Start the PEP server using the bash script
	cmd := exec.Command("bash", "run_pep.sh")
	cmd.Dir = projectRoot

	// // Set environment variables for dependency installation
	// cmd.Env = append(os.Environ(),
	// 	"INSTALL_DEPENDENCIES=true",
	// 	"ORCHESTRATOR_DEPS_ENDPOINT=http://localhost:8080/api/dependencies",
	// )

	// Start the process in the background
	if err := cmd.Start(); err != nil {
		return fmt.Errorf("failed to start PEP server: %w", err)
	}

	// Save PID for later cleanup
	dm.pepProcessPID = cmd.Process.Pid

	logging.LogInfo("Started PEP server with PID %d using run_pep.sh from directory %s", dm.pepProcessPID, projectRoot)
	return nil
}

// IsRestartInProgress returns whether a PEP restart is currently happening
func (dm *Manager) IsRestartInProgress() bool {
	dm.mu.RLock()
	defer dm.mu.RUnlock()
	return dm.pepRestartInProgress
}
