package models

import (
	"time"
)

// DependencyDB is the GORM model for storing system-wide Python dependencies
type DependencyDB struct {
	ID          uint      `gorm:"primaryKey;autoIncrement" json:"id"`
	Name        string    `gorm:"uniqueIndex;not null" json:"name"` // Package name (e.g., "pandas")
	Version     string    `json:"version"`                          // Version specification (e.g., ">=1.0.0")
	Source      string    `json:"source"`                           // Source (e.g., "pypi", custom URL)
	Username    string    `json:"username"`                         // Username for private PyPI server authentication
	Password    string    `json:"password"`                         // Password for private PyPI server authentication
	PackageInfo []byte    `json:"-"`                                // Full PipPackage info as JSON blob
	CreatedAt   time.Time `gorm:"autoCreateTime" json:"created_at"`
	UpdatedAt   time.Time `gorm:"autoUpdateTime" json:"updated_at"`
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
	RestartTriggered bool   `json:"restart_triggered"`
}

// GetDependenciesResponse represents the API response for getting dependencies
type GetDependenciesResponse struct {
	Dependencies []PipPackage `json:"dependencies"`
	Count        int          `json:"count"`
}
