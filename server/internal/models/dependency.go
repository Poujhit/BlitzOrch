package models

import (
	"time"
)

// InstallStatus constants for dependency installation state.
const (
	InstallStatusPending   = "pending"
	InstallStatusInstalled = "installed"
	InstallStatusFailed    = "failed"
)

// DependencyDB is the GORM model for storing system-wide Python dependencies
type DependencyDB struct {
	ID            uint      `gorm:"primaryKey;autoIncrement" json:"id"`
	Name          string    `gorm:"uniqueIndex;not null" json:"name"`      // Package name (e.g., "pandas")
	Version       string    `json:"version"`                               // Version specification (e.g., ">=1.0.0")
	Source        string    `json:"source"`                                // Source URL (e.g., custom PyPI)
	Username      string    `json:"username"`                              // Username for private PyPI auth
	Password      string    `json:"password"`                              // Password for private PyPI auth
	PackageInfo   []byte    `json:"-"`                                     // Full PipPackage info as JSON blob
	InstallStatus string    `gorm:"default:pending" json:"install_status"` // "pending" | "installed" | "failed"
	InstallError  string    `json:"install_error"`                         // Last pip error message (empty on success)
	CreatedAt     time.Time `gorm:"autoCreateTime" json:"created_at"`
	UpdatedAt     time.Time `gorm:"autoUpdateTime" json:"updated_at"`
}

func (d *DependencyDB) TableName() string {
	return "dependencies"
}

// UpsertDependenciesRequest represents the API request for upserting dependencies
type UpsertDependenciesRequest struct {
	Dependencies []PipPackage `json:"dependencies"`
}

// UpsertDependenciesResponse represents the API response for upserting dependencies
type UpsertDependenciesResponse struct {
	Success          bool   `json:"success"`
	Message          string `json:"message"`
	DependencyCount  int    `json:"dependency_count"`
	InstallTriggered bool   `json:"install_triggered"`
}

// GetDependenciesResponse represents the API response for getting dependencies
type GetDependenciesResponse struct {
	Dependencies []PipPackage `json:"dependencies"`
	Count        int          `json:"count"`
}

// RetriggerInstallResponse represents the response for retriggering installation
type RetriggerInstallResponse struct {
	Success           bool     `json:"success"`
	Message           string   `json:"message"`
	TriggeredPackages []string `json:"triggered_packages"`
	InstallTriggered  bool     `json:"install_triggered"`
}
