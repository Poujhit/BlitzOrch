package executor

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"blitzorch/internal/logging"

	"github.com/nats-io/nats.go"
)

// NATSTaskRequest is the message sent to the Python worker via NATS.
// Mirrors the old TaskRequest struct from python_worker.go.
type NATSTaskRequest struct {
	TaskID         string                 `json:"task_id"`
	InstanceID     string                 `json:"instance_id"`
	UserCode       string                 `json:"user_code"`
	FunctionName   string                 `json:"function_name"`
	Inputs         map[string]interface{} `json:"inputs"`
	IOPath         string                 `json:"io_path,omitempty"`
	TimeoutSeconds int                    `json:"timeout_seconds"`
	Type           string                 `json:"type"`
	ResourceTier   string                 `json:"resource_tier,omitempty"`
	Dependencies   []string               `json:"dependencies,omitempty"`
}

// NATSTaskResult is the reply from the Python worker.
// Mirrors the old TaskResult struct from python_worker.go.
type NATSTaskResult struct {
	TaskID          string      `json:"task_id"`
	InstanceID      string      `json:"instance_id"`
	Status          string      `json:"status"` // "SUCCESS" or "ERROR"
	Output          interface{} `json:"output,omitempty"`
	Error           interface{} `json:"error,omitempty"`
	Stdout          string      `json:"stdout,omitempty"`
	Stderr          string      `json:"stderr,omitempty"`
	ExecutionTimeMS int         `json:"execution_time_ms"`
	Type            string      `json:"type,omitempty"`
}

// NATSInstallRequest is used to request dependency installation.
type NATSInstallRequest struct {
	Packages []string `json:"packages"`
}

// NATSInstallResult is the reply from a worker after pip install.
type NATSInstallResult struct {
	Status    string   `json:"status"` // "SUCCESS" or "ERROR"
	Installed []string `json:"installed,omitempty"`
	Error     string   `json:"error,omitempty"`
}

// NATSClient wraps a NATS connection for dispatching Python tasks
// to external worker pods via Request/Reply.
type NATSClient struct {
	conn    *nats.Conn
	timeout time.Duration
}

// NewNATSClient connects to a NATS server and returns a client.
func NewNATSClient(url string, timeout time.Duration) (*NATSClient, error) {
	nc, err := nats.Connect(url,
		nats.RetryOnFailedConnect(true),
		nats.MaxReconnects(-1), // Reconnect forever
		nats.ReconnectWait(2*time.Second),
		nats.DisconnectErrHandler(func(_ *nats.Conn, err error) {
			if err != nil {
				logging.LogError("NATS disconnected: %v", err)
			}
		}),
		nats.ReconnectHandler(func(_ *nats.Conn) {
			logging.Info("NATS reconnected")
		}),
	)
	if err != nil {
		return nil, fmt.Errorf("failed to connect to NATS at %s: %w", url, err)
	}

	logging.Info(fmt.Sprintf("Connected to NATS at %s", url))
	return &NATSClient{conn: nc, timeout: timeout}, nil
}

// ExecuteTask sends a Python task to the appropriate worker tier via NATS
// and waits for the result (Request/Reply pattern).
func (c *NATSClient) ExecuteTask(ctx context.Context, req *NATSTaskRequest) (*NATSTaskResult, error) {
	tier := req.ResourceTier
	if tier == "" {
		tier = "default"
	}
	subject := fmt.Sprintf("blitzorch.tasks.python.%s", tier)

	data, err := json.Marshal(req)
	if err != nil {
		return nil, fmt.Errorf("failed to marshal task request: %w", err)
	}

	logging.Info(fmt.Sprintf("Publishing task '%s' to NATS subject '%s'", req.TaskID, subject))

	msg, err := c.conn.Request(subject, data, c.timeout)
	if err != nil {
		if err == nats.ErrTimeout {
			return nil, fmt.Errorf("NATS task '%s' timed out after %v", req.TaskID, c.timeout)
		}
		return nil, fmt.Errorf("NATS request failed for task '%s': %w", req.TaskID, err)
	}

	var result NATSTaskResult
	if err := json.Unmarshal(msg.Data, &result); err != nil {
		return nil, fmt.Errorf("failed to unmarshal task result: %w", err)
	}

	return &result, nil
}

// InstallDependencies sends a pip install command to a worker via NATS.
func (c *NATSClient) InstallDependencies(ctx context.Context, packages []string) error {
	req := NATSInstallRequest{Packages: packages}
	data, err := json.Marshal(req)
	if err != nil {
		return fmt.Errorf("failed to marshal install request: %w", err)
	}

	logging.Info(fmt.Sprintf("Requesting install of packages: %v", packages))

	// Give pip install up to 5 minutes
	msg, err := c.conn.Request("blitzorch.deps.install", data, 5*time.Minute)
	if err != nil {
		return fmt.Errorf("NATS install request failed: %w", err)
	}

	var result NATSInstallResult
	if err := json.Unmarshal(msg.Data, &result); err != nil {
		return fmt.Errorf("failed to unmarshal install result: %w", err)
	}

	if result.Status != "SUCCESS" {
		return fmt.Errorf("pip install failed: %s", result.Error)
	}

	logging.Info(fmt.Sprintf("Successfully installed packages: %v", result.Installed))
	return nil
}

// IsConnected returns whether the NATS connection is active.
func (c *NATSClient) IsConnected() bool {
	return c.conn != nil && c.conn.IsConnected()
}

// Close closes the NATS connection.
func (c *NATSClient) Close() {
	if c.conn != nil {
		c.conn.Drain()
		logging.Info("NATS connection closed")
	}
}
