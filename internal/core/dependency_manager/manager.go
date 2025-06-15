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
	"strings"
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
	executionMode        string // "grpc" or "direct" - determines if PEP server management is needed
}

// NewManager creates a new dependency manager
func NewManager(db *gorm.DB, executionMode string) (*Manager, error) {
	dm := &Manager{
		db:            db,
		executionMode: executionMode,
	}

	// Find the working directory containing supervisor scripts (only needed for gRPC mode)
	if executionMode == "grpc" {
		workingDir, err := dm.findWorkingDirectory()
		if err != nil {
			return nil, fmt.Errorf("failed to find working directory: %w", err)
		}
		dm.workingDir = workingDir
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

	logging.LogInfo("Dependency Manager initialized with %d cached dependencies (execution mode: %s)", len(dm.cachedDependencies), executionMode)
	if executionMode == "grpc" {
		logging.LogInfo("Working directory: %s", dm.workingDir)
	} else {
		logging.LogInfo("Direct execution mode - PEP server management disabled")
	}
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

	if dm.executionMode == "grpc" && dm.pepRestartInProgress {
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

	// Handle dependency installation based on execution mode
	if dm.executionMode == "grpc" {
		// Restart PEP server asynchronously
		go dm.restartPEPServer()
	} else {
		// Install dependencies directly via Python subprocess
		go dm.InstallDependenciesDirectly()
	}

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
	if dm.executionMode != "grpc" {
		logging.LogInfo("Direct execution mode - PEP server restart not applicable")
		return
	}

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

// installDependenciesDirectly installs dependencies by directly executing pip commands
func (dm *Manager) InstallDependenciesDirectly() {
	// Get current dependencies from cache
	dependencies := dm.GetDependencies()

	if len(dependencies) == 0 {
		logging.LogInfo("No dependencies to install in direct mode")
		return
	}

	logging.LogInfo("Installing %d dependencies directly via pip subprocess...", len(dependencies))

	// Install each dependency
	for _, dep := range dependencies {
		if err := dm.installSingleDependency(dep); err != nil {
			logging.LogError("Failed to install dependency %s: %v", dep.Name, err)
			// Continue with other dependencies rather than failing completely
		}
	}

	logging.LogInfo("Finished installing dependencies directly")
}

// installSingleDependency installs a single Python dependency using pip
func (dm *Manager) installSingleDependency(dep types.PipPackage) error {
	if dep.Name == "" {
		return fmt.Errorf("dependency name is empty")
	}

	logging.LogInfo("Installing dependency: %s", dep.Name)

	// Build pip install command
	args := []string{"-m", "pip", "install"}

	// Handle version specification
	packageSpec := dep.Name
	if dep.Version != "" {
		packageSpec = dep.Name + dep.Version
	}

	// Handle custom source with authentication
	if dep.Source != "" && dep.Source != "pypi" {
		if dep.Username != "" && dep.Password != "" {
			// Construct authenticated URL
			authSource := dep.Source
			if !strings.Contains(authSource, "://") {
				// Assume https if no protocol specified
				authSource = "https://" + authSource
			}

			// Insert credentials into URL
			if strings.HasPrefix(authSource, "http://") {
				authSource = strings.Replace(authSource, "http://", fmt.Sprintf("http://%s:%s@", dep.Username, dep.Password), 1)
			} else if strings.HasPrefix(authSource, "https://") {
				authSource = strings.Replace(authSource, "https://", fmt.Sprintf("https://%s:%s@", dep.Username, dep.Password), 1)
			}

			args = append(args, "--index-url", authSource)
			logging.LogInfo("Installing %s from authenticated source: %s", dep.Name, dep.Source)
		} else {
			// No authentication
			args = append(args, "--index-url", dep.Source)
			logging.LogInfo("Installing %s from custom source: %s", dep.Name, dep.Source)
		}
	} else {
		logging.LogInfo("Installing %s from PyPI", dep.Name)
	}

	args = append(args, packageSpec)

	// Create and execute pip command with timeout
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Minute)
	defer cancel()

	cmd := exec.CommandContext(ctx, "python3", args...)
	output, err := cmd.CombinedOutput()

	if err != nil {
		// Log error without sensitive credentials
		safeArgs := make([]string, len(args))
		copy(safeArgs, args)
		for i, arg := range safeArgs {
			if dep.Username != "" && dep.Password != "" && strings.Contains(arg, dep.Username+":"+dep.Password) {
				safeArgs[i] = strings.Replace(arg, dep.Username+":"+dep.Password, "***:***", -1)
			}
		}
		return fmt.Errorf("pip install failed for %s. Command: python3 %v. Error: %w. Output: %s",
			dep.Name, safeArgs, err, string(output))
	}

	logging.LogInfo("Successfully installed %s", packageSpec)
	return nil
}

// StartSupervisor starts the Supervisor daemon
func (dm *Manager) StartSupervisor() error {
	if dm.executionMode != "grpc" {
		return fmt.Errorf("supervisor not needed in direct execution mode")
	}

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
	if dm.executionMode != "grpc" {
		return fmt.Errorf("supervisor not running in direct execution mode")
	}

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
	// In direct mode, there's never a PEP server restart (dependencies are installed directly)
	if dm.executionMode != "grpc" {
		return false
	}
	return dm.pepRestartInProgress
}

// GetPEPServerStatus returns the current status of the PEP server
func (dm *Manager) GetPEPServerStatus() (string, error) {
	if dm.executionMode != "grpc" {
		return "Direct execution mode - no PEP server", nil
	}

	cmd := exec.Command("bash", "manage_supervisor.sh", "status")
	cmd.Dir = dm.workingDir
	output, err := cmd.CombinedOutput()

	if err != nil {
		return "", fmt.Errorf("failed to get PEP server status: %w", err)
	}

	return string(output), nil
}

// InstallUserPythonPackages installs Python packages from database in user site-packages directory
func (dm *Manager) InstallUserPythonPackages() error {
	logging.LogInfo("Installing Python packages from database in user site-packages directory...")

	// Get dependencies from database
	dependencies := dm.GetDependencies()
	if len(dependencies) == 0 {
		logging.LogInfo("No dependencies found in database, skipping installation")
		return nil
	}

	// Install each dependency individually to handle private repositories
	for _, dep := range dependencies {
		if err := dm.installSingleDependencyAsUser(dep); err != nil {
			logging.LogError("Failed to install dependency %s in user site-packages: %v", dep.Name, err)
			// Continue with other dependencies rather than failing completely
		}
	}

	logging.LogInfo("Finished installing %d Python packages in user site-packages", len(dependencies))
	return nil
}

// installSingleDependencyAsUser installs a single Python dependency in user site-packages
func (dm *Manager) installSingleDependencyAsUser(dep types.PipPackage) error {
	if dep.Name == "" {
		return fmt.Errorf("dependency name is empty")
	}

	logging.LogInfo("Installing dependency in user site-packages: %s", dep.Name)

	// Build pip install command
	args := []string{"install", "--user", "--no-cache-dir"}

	// Handle version specification
	packageSpec := dep.Name
	if dep.Version != "" {
		packageSpec = dep.Name + dep.Version
	}

	// Handle custom source with authentication
	if dep.Source != "" && dep.Source != "pypi" {
		if dep.Username != "" && dep.Password != "" {
			// Construct authenticated URL
			authSource := dep.Source
			if !strings.Contains(authSource, "://") {
				// Assume https if no protocol specified
				authSource = "https://" + authSource
			}

			// Insert credentials into URL
			if strings.HasPrefix(authSource, "http://") {
				authSource = strings.Replace(authSource, "http://", fmt.Sprintf("http://%s:%s@", dep.Username, dep.Password), 1)
			} else if strings.HasPrefix(authSource, "https://") {
				authSource = strings.Replace(authSource, "https://", fmt.Sprintf("https://%s:%s@", dep.Username, dep.Password), 1)
			}

			args = append(args, "--index-url", authSource)
			logging.LogInfo("Installing %s from authenticated source: %s", dep.Name, dep.Source)
		} else {
			// No authentication
			args = append(args, "--index-url", dep.Source)
			logging.LogInfo("Installing %s from custom source: %s", dep.Name, dep.Source)
		}
	} else {
		logging.LogInfo("Installing %s from PyPI", dep.Name)
	}

	args = append(args, packageSpec)

	// Create and execute pip command with timeout
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Minute)
	defer cancel()

	cmd := exec.CommandContext(ctx, "pip3", args...)
	cmd.Env = append(os.Environ(), "PYTHONUSERBASE=/app/.local")

	output, err := cmd.CombinedOutput()

	if err != nil {
		// Log error without sensitive credentials
		safeArgs := make([]string, len(args))
		copy(safeArgs, args)
		for i, arg := range safeArgs {
			if dep.Username != "" && dep.Password != "" && strings.Contains(arg, dep.Username+":"+dep.Password) {
				safeArgs[i] = strings.Replace(arg, dep.Username+":"+dep.Password, "***:***", -1)
			}
		}
		return fmt.Errorf("pip install failed for %s. Command: pip3 %v. Error: %w. Output: %s",
			dep.Name, safeArgs, err, string(output))
	}

	logging.LogInfo("Successfully installed %s in user site-packages", packageSpec)
	return nil
}
