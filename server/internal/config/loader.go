package config

import (
	"fmt"

	"github.com/joho/godotenv"
	"github.com/spf13/viper"
)

type Config struct {
	HTTPServerPort int    `mapstructure:"http_server_port"`
	WorkerPoolSize int    `mapstructure:"worker_pool_size"`
	JwtSecretKey   string `mapstructure:"jwt_secret_key"`
	FrontendURL    string `mapstructure:"frontend_url"`

	// NATS configuration
	NATSUrl         string `mapstructure:"nats_url"`
	NATSTaskTimeout int    `mapstructure:"nats_task_timeout"` // seconds

	// Execution mode configuration
	PythonExecutionMode string `mapstructure:"python_execution_mode"` // "grpc" or "direct"
	AllowedBaseIOPath   string `mapstructure:"allowed_base_io_path"`  // Base path for direct execution sandbox
	PythonInterpreter   string `mapstructure:"python_interpreter"`    // Python interpreter path for direct execution

	// Database configuration
	DatabaseType     string `mapstructure:"database_type"` // "sqlite" or "postgres"
	DatabaseHost     string `mapstructure:"database_host"`
	DatabasePort     int    `mapstructure:"database_port"`
	DatabaseName     string `mapstructure:"database_name"`
	DatabaseUser     string `mapstructure:"database_user"`
	DatabasePassword string `mapstructure:"database_password"`
	DatabaseSSLMode  string `mapstructure:"database_ssl_mode"`
	SQLiteDBPath     string `mapstructure:"sqlite_db_path"`
}

// LoadConfig loads configuration from .env file and environment variables.
func LoadConfig() (*Config, error) {
	// 1. Load variables from .env file
	// godotenv.Load() looks for a .env file in the current directory by default.
	// It will not overwrite existing environment variables.
	err := godotenv.Load()
	if err != nil {
		fmt.Println("Warning: .env file not found or could not be loaded. Relying solely on system environment variables and defaults.")
	}

	// Set defaults
	viper.SetDefault("http_server_port", 8080)                // Default HTTP port
	viper.SetDefault("frontend_url", "http://localhost:3000") // Default frontend URL

	// Execution mode defaults
	viper.SetDefault("python_execution_mode", "grpc")          // Default to gRPC mode for backward compatibility
	viper.SetDefault("allowed_base_io_path", "./pep_io_tasks") // Default sandbox path for direct execution
	viper.SetDefault("python_interpreter", "python3")          // Default Python interpreter

	// NATS defaults
	viper.SetDefault("nats_url", "nats://localhost:4222")
	viper.SetDefault("nats_task_timeout", 300) // 5 minutes

	// Database defaults
	viper.SetDefault("database_type", "sqlite") // Default to SQLite for development
	viper.SetDefault("database_host", "localhost")
	viper.SetDefault("database_port", 5432)
	viper.SetDefault("database_name", "blitzorch")
	viper.SetDefault("database_user", "postgres")
	viper.SetDefault("database_password", "")
	viper.SetDefault("database_ssl_mode", "prefer")
	viper.SetDefault("sqlite_db_path", "./workflows.db")

	viper.SetEnvPrefix("ORCHESTRATOR")
	viper.AutomaticEnv()

	var cfg Config
	if err := viper.Unmarshal(&cfg); err != nil {
		return nil, fmt.Errorf("failed to unmarshal config from environment: %w", err)
	}

	return &cfg, nil
}
