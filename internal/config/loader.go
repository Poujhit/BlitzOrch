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

	viper.SetDefault("http_server_port", 8080)                // Default HTTP port
	viper.SetDefault("frontend_url", "http://localhost:3000") // Default frontend URL

	viper.SetEnvPrefix("ORCHESTRATOR")
	viper.AutomaticEnv()

	var cfg Config
	if err := viper.Unmarshal(&cfg); err != nil {
		return nil, fmt.Errorf("failed to unmarshal config from environment: %w", err)
	}

	return &cfg, nil
}
