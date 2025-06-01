package dependency_manager

import (
	"BlitzOrch/internal/core/types"
	"BlitzOrch/internal/logging"
	"context"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"sync"
	"time"

	"gorm.io/gorm"
)

// Manager handles system-wide Python dependencies and PEP server management
type Manager struct {
	db                   *gorm.DB
	mu                   sync.RWMutex
	cachedDependencies   []types.PipPackage
	pepRestartInProgress bool
	workingDir           string // Cache the working directory
}

// NewManager creates a new dependency manager
func NewManager(db *gorm.DB) (*Manager, error) {
	dm := &Manager{
		db: db,
	}

	// Find the working directory containing supervisor scripts
	workingDir, err := dm.findWorkingDirectory()
	if err != nil {
		return nil, fmt.Errorf("failed to find working directory: %w", err)
	}
	dm.workingDir = workingDir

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
	logging.LogInfo("Working directory: %s", dm.workingDir)
	return dm, nil
}

// findWorkingDirectory finds the directory containing the supervisor scripts
func (dm *Manager) findWorkingDirectory() (string, error) {
	// Get current working directory
	currentDir, err := os.Getwd()
	if err != nil {
		return "", fmt.Errorf("failed to get current directory: %w", err)
	}

	// Check directories: current, parent, grandparent
	possibleDirs := []string{
		currentDir,
		filepath.Dir(currentDir),
		filepath.Dir(filepath.Dir(currentDir)),
	}

	for _, dir := range possibleDirs {
		scriptPath := filepath.Join(dir, "manage_supervisor.sh")
		if _, err := os.Stat(scriptPath); err == nil {
			absDir, err := filepath.Abs(dir)
			if err != nil {
				return "", fmt.Errorf("failed to get absolute path: %w", err)
			}
			return absDir, nil
		}
	}

	return "", fmt.Errorf("manage_supervisor.sh not found in any of these directories: %v", possibleDirs)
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

// restartPEPServer restarts the PEP server using Supervisor
func (dm *Manager) restartPEPServer() {
	dm.pepRestartInProgress = true
	defer func() {
		dm.pepRestartInProgress = false
	}()

	logging.LogInfo("Restarting PEP server via Supervisor...")

	cmd := exec.Command("bash", "manage_supervisor.sh", "restart-pep")
	cmd.Dir = dm.workingDir
	output, err := cmd.CombinedOutput()

	if err != nil {
		logging.LogError("Failed to restart PEP server: %v, output: %s", err, string(output))
		return
	}

	logging.LogInfo("PEP server restarted successfully: %s", string(output))
}

// StartSupervisor starts the Supervisor daemon
func (dm *Manager) StartSupervisor() error {
	logging.LogInfo("Starting Supervisor from directory: %s", dm.workingDir)

	cmd := exec.Command("bash", "manage_supervisor.sh", "start-clean")
	cmd.Dir = dm.workingDir
	output, err := cmd.CombinedOutput()

	if err != nil {
		return fmt.Errorf("failed to start Supervisor: %w, output: %s", err, string(output))
	}

	logging.LogInfo("Supervisor started: %s", string(output))
	return nil
}

// StopSupervisor stops the Supervisor daemon
func (dm *Manager) StopSupervisor() error {
	logging.LogInfo("Stopping Supervisor...")

	cmd := exec.Command("bash", "manage_supervisor.sh", "stop")
	cmd.Dir = dm.workingDir
	output, err := cmd.CombinedOutput()

	if err != nil {
		return fmt.Errorf("failed to stop Supervisor: %w, output: %s", err, string(output))
	}

	logging.LogInfo("Supervisor stopped: %s", string(output))
	return nil
}

// IsRestartInProgress returns whether a PEP restart is currently happening
func (dm *Manager) IsRestartInProgress() bool {
	dm.mu.RLock()
	defer dm.mu.RUnlock()
	return dm.pepRestartInProgress
}

// GetPEPServerStatus returns the current status of the PEP server
func (dm *Manager) GetPEPServerStatus() (string, error) {
	cmd := exec.Command("bash", "manage_supervisor.sh", "status")
	cmd.Dir = dm.workingDir
	output, err := cmd.CombinedOutput()

	if err != nil {
		return "", fmt.Errorf("failed to get PEP server status: %w", err)
	}

	return string(output), nil
}
