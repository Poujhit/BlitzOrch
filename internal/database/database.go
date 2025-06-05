package database

import (
	"fmt"
	"os"

	"BlitzOrch/internal/config"
	"BlitzOrch/internal/logging"

	"gorm.io/driver/postgres"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

// InitDatabase initializes the database connection based on configuration
func InitDatabase(cfg *config.Config) (*gorm.DB, error) {
	var db *gorm.DB
	var err error

	switch cfg.DatabaseType {
	case "postgres":
		db, err = initPostgres(cfg)
	case "sqlite":
		db, err = initSQLite(cfg)
	default:
		return nil, fmt.Errorf("unsupported database type: %s", cfg.DatabaseType)
	}

	if err != nil {
		return nil, fmt.Errorf("failed to initialize %s database: %w", cfg.DatabaseType, err)
	}

	logging.LogInfo("Successfully connected to %s database", cfg.DatabaseType)
	return db, nil
}

// initPostgres initializes PostgreSQL connection
func initPostgres(cfg *config.Config) (*gorm.DB, error) {
	// Build PostgreSQL DSN
	dsn := fmt.Sprintf("host=%s user=%s password=%s dbname=%s port=%d sslmode=%s",
		cfg.DatabaseHost,
		cfg.DatabaseUser,
		cfg.DatabasePassword,
		cfg.DatabaseName,
		cfg.DatabasePort,
		cfg.DatabaseSSLMode,
	)

	// Add timezone parameter for better compatibility
	dsn += " TimeZone=UTC"

	logging.LogInfo("Connecting to PostgreSQL database at %s:%d/%s",
		cfg.DatabaseHost, cfg.DatabasePort, cfg.DatabaseName)

	db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{})
	if err != nil {
		return nil, fmt.Errorf("failed to connect to PostgreSQL: %w", err)
	}

	// Configure connection pool for production
	sqlDB, err := db.DB()
	if err != nil {
		return nil, fmt.Errorf("failed to get underlying sql.DB: %w", err)
	}

	// Set connection pool settings
	sqlDB.SetMaxIdleConns(10)
	sqlDB.SetMaxOpenConns(100)

	return db, nil
}

// initSQLite initializes SQLite connection
func initSQLite(cfg *config.Config) (*gorm.DB, error) {
	// Get database path from config, fallback to environment variable for backward compatibility
	dbPath := cfg.SQLiteDBPath
	if envPath := os.Getenv("SQLITE_DB_PATH"); envPath != "" {
		dbPath = envPath
	}

	logging.LogInfo("Using SQLite database at: %s", dbPath)

	db, err := gorm.Open(sqlite.Open(dbPath), &gorm.Config{})
	if err != nil {
		return nil, fmt.Errorf("failed to open SQLite database at %s: %w", dbPath, err)
	}

	return db, nil
}
