package models

import (
	"database/sql/driver"
	"encoding/json"
	"fmt"
	"time"
)

// JSON is a custom type for GORM to handle JSON fields properly
type JSON map[string]interface{}

// Scan implements sql.Scanner for JSON
func (j *JSON) Scan(value interface{}) error {
	if value == nil {
		*j = nil
		return nil
	}
	bytes, ok := value.([]byte)
	if !ok {
		return fmt.Errorf("JSON.Scan: expected []byte, got %T", value)
	}
	if len(bytes) == 0 {
		*j = nil
		return nil
	}
	return json.Unmarshal(bytes, j)
}

// Value implements driver.Valuer for JSON
func (j JSON) Value() (driver.Value, error) {
	if j == nil {
		return nil, nil
	}
	return json.Marshal(j)
}

// --- Database Models (simplified from legacy) --- //

// Workflow represents a workflow definition stored in the database
type Workflow struct {
	ID          string    `gorm:"primaryKey" json:"id"`
	Name        string    `json:"name"`
	Description string    `json:"description"`
	UserID      string    `gorm:"index" json:"user_id,omitempty"`
	CreatedAt   time.Time `gorm:"autoCreateTime" json:"created_at"`
	UpdatedAt   time.Time `gorm:"autoUpdateTime" json:"updated_at"`

	// Related nodes
	Nodes []Node `gorm:"foreignKey:WorkflowID;constraint:OnUpdate:CASCADE,OnDelete:CASCADE;" json:"nodes"`
}

func (w *Workflow) TableName() string {
	return "workflows"
}

// Node represents a single step in a workflow (renamed from Task)
type Node struct {
	ID         uint   `gorm:"primaryKey;autoIncrement" json:"-"`
	NodeID     string `gorm:"index;not null" json:"node_id"`
	WorkflowID string `gorm:"index;not null" json:"workflow_id"`

	// Node Type: "python", "http", "transform", "conditional"
	NodeType string `json:"node_type"`

	// For Python nodes
	FunctionName string `json:"function_name,omitempty"`
	PythonCode   string `gorm:"type:text" json:"python_code,omitempty"` // Plain text, not compressed

	// For prebuilt nodes (HTTP, Transform, etc.) - configuration as JSON
	Config JSON `gorm:"type:json" json:"config,omitempty"`

	// Schema definitions for inputs and outputs
	InputSchema  JSON `gorm:"type:json" json:"input_schema,omitempty"`  // Expected input structure
	OutputSchema JSON `gorm:"type:json" json:"output_schema,omitempty"` // Produced output structure

	// Static inputs (hardcoded values)
	Inputs JSON `gorm:"type:json" json:"inputs,omitempty"`

	// Connections: {"param_name": "source_node_id.output_key"}
	Connections JSON `gorm:"type:json" json:"connections,omitempty"`

	// DAG structure
	NextNodes []byte `gorm:"type:json" json:"-"` // Store as JSON blob internally
	PrevNodes []byte `gorm:"type:json" json:"-"` // Store as JSON blob internally

	// Canvas position for UI
	PositionX int `json:"position_x"`
	PositionY int `json:"position_y"`

	// NATS worker configuration
	ResourceTier string `json:"resource_tier,omitempty"`                 // "default", "heavy", "gpu"
	Dependencies []byte `gorm:"type:json" json:"dependencies,omitempty"` // pip packages as JSON array

	// Timestamps
	CreatedAt time.Time `gorm:"autoCreateTime" json:"created_at"`
	UpdatedAt time.Time `gorm:"autoUpdateTime" json:"updated_at"`
}

func (n *Node) TableName() string {
	return "nodes"
}

// GetNextNodes returns the next node IDs from the JSON blob
func (n *Node) GetNextNodes() ([]string, error) {
	if len(n.NextNodes) == 0 {
		return []string{}, nil
	}
	var nodes []string
	if err := json.Unmarshal(n.NextNodes, &nodes); err != nil {
		return nil, err
	}
	return nodes, nil
}

// SetNextNodes sets the next node IDs as a JSON blob
func (n *Node) SetNextNodes(nodes []string) error {
	if len(nodes) == 0 {
		n.NextNodes = nil
		return nil
	}
	data, err := json.Marshal(nodes)
	if err != nil {
		return err
	}
	n.NextNodes = data
	return nil
}

// GetPrevNodes returns the previous node IDs from the JSON blob
func (n *Node) GetPrevNodes() ([]string, error) {
	if len(n.PrevNodes) == 0 {
		return []string{}, nil
	}
	var nodes []string
	if err := json.Unmarshal(n.PrevNodes, &nodes); err != nil {
		return nil, err
	}
	return nodes, nil
}

// SetPrevNodes sets the previous node IDs as a JSON blob
func (n *Node) SetPrevNodes(nodes []string) error {
	if len(nodes) == 0 {
		n.PrevNodes = nil
		return nil
	}
	data, err := json.Marshal(nodes)
	if err != nil {
		return err
	}
	n.PrevNodes = data
	return nil
}

// Execution represents a workflow execution history record
type Execution struct {
	ID           uint      `gorm:"primaryKey;autoIncrement" json:"id"`
	InstanceID   string    `gorm:"uniqueIndex;not null" json:"instance_id"`
	WorkflowID   string    `gorm:"index;not null" json:"workflow_id"`
	WorkflowName string    `json:"workflow_name"`
	UserID       string    `gorm:"index" json:"user_id"`
	Status       string    `json:"status"` // PENDING, RUNNING, COMPLETED, FAILED
	NodeOutputs  JSON      `gorm:"type:json" json:"node_outputs,omitempty"`
	NodeStatuses JSON      `gorm:"type:json" json:"node_statuses,omitempty"`
	ErrorMessage string    `json:"error_message,omitempty"`
	DurationMs   int64     `json:"duration_ms"`
	StartedAt    time.Time `gorm:"autoCreateTime" json:"started_at"`
	CompletedAt  time.Time `json:"completed_at,omitempty"`
}

func (e *Execution) TableName() string {
	return "executions"
}

// --- In-Memory Runtime Structs --- //

// WorkflowRuntime is the in-memory representation for workflow execution
type WorkflowRuntime struct {
	ID          string
	Name        string
	Description string
	UserID      string
	Nodes       map[string]*NodeRuntime
	StartNodes  []string
}

// NodeRuntime is the in-memory representation of a node for execution
type NodeRuntime struct {
	NodeID       string
	NodeType     string
	FunctionName string
	PythonCode   string
	Config       map[string]interface{}
	InputSchema  map[string]interface{}
	OutputSchema map[string]interface{}
	Inputs       map[string]interface{}
	Connections  map[string]string // {"param": "node_id.output_key"}
	NextNodes    []string
	PrevNodes    []string
	PositionX    int
	PositionY    int
	ResourceTier string
	Dependencies []string
}

// ToRuntime converts a database Workflow to an in-memory WorkflowRuntime
func (w *Workflow) ToRuntime() (*WorkflowRuntime, error) {
	runtime := &WorkflowRuntime{
		ID:          w.ID,
		Name:        w.Name,
		Description: w.Description,
		UserID:      w.UserID,
		Nodes:       make(map[string]*NodeRuntime),
		StartNodes:  []string{},
	}

	for _, node := range w.Nodes {
		nextNodes, err := node.GetNextNodes()
		if err != nil {
			return nil, fmt.Errorf("failed to get next nodes for %s: %w", node.NodeID, err)
		}
		prevNodes, err := node.GetPrevNodes()
		if err != nil {
			return nil, fmt.Errorf("failed to get prev nodes for %s: %w", node.NodeID, err)
		}

		// Convert JSON to map[string]string for connections
		connections := make(map[string]string)
		for k, v := range node.Connections {
			if s, ok := v.(string); ok {
				connections[k] = s
			}
		}

		// Convert JSON to map[string]interface{}
		inputs := make(map[string]interface{})
		for k, v := range node.Inputs {
			inputs[k] = v
		}

		nodeRuntime := &NodeRuntime{
			NodeID:       node.NodeID,
			NodeType:     node.NodeType,
			FunctionName: node.FunctionName,
			PythonCode:   node.PythonCode,
			Config:       node.Config,
			InputSchema:  node.InputSchema,
			OutputSchema: node.OutputSchema,
			Inputs:       inputs,
			Connections:  connections,
			NextNodes:    nextNodes,
			PrevNodes:    prevNodes,
			PositionX:    node.PositionX,
			PositionY:    node.PositionY,
		}

		runtime.Nodes[node.NodeID] = nodeRuntime

		// Nodes with no previous nodes are start nodes
		if len(prevNodes) == 0 {
			runtime.StartNodes = append(runtime.StartNodes, node.NodeID)
		}
	}

	return runtime, nil
}

// ValidateDAG validates the workflow graph structure
func (wr *WorkflowRuntime) ValidateDAG() error {
	if len(wr.Nodes) == 0 {
		return nil // Empty workflow is valid
	}

	if len(wr.StartNodes) == 0 {
		return fmt.Errorf("workflow '%s' has nodes but no start nodes (potential cycle)", wr.ID)
	}

	// Check all nodes exist
	for _, startNodeID := range wr.StartNodes {
		if _, exists := wr.Nodes[startNodeID]; !exists {
			return fmt.Errorf("start node '%s' does not exist in workflow '%s'", startNodeID, wr.ID)
		}
	}

	// Detect cycles using DFS
	visited := make(map[string]bool)
	recStack := make(map[string]bool)

	for _, startNodeID := range wr.StartNodes {
		if err := wr.dfsDetectCycle(startNodeID, visited, recStack); err != nil {
			return err
		}
	}

	// Check for unreachable nodes
	if len(visited) != len(wr.Nodes) {
		unreachable := []string{}
		for nodeID := range wr.Nodes {
			if !visited[nodeID] {
				unreachable = append(unreachable, nodeID)
			}
		}
		return fmt.Errorf("workflow '%s' has unreachable nodes: %v", wr.ID, unreachable)
	}

	return nil
}

func (wr *WorkflowRuntime) dfsDetectCycle(nodeID string, visited, recStack map[string]bool) error {
	visited[nodeID] = true
	recStack[nodeID] = true

	node, exists := wr.Nodes[nodeID]
	if !exists {
		return fmt.Errorf("node '%s' not found in workflow", nodeID)
	}

	for _, nextNodeID := range node.NextNodes {
		if recStack[nextNodeID] {
			return fmt.Errorf("cycle detected in workflow '%s' involving node '%s'", wr.ID, nextNodeID)
		}
		if !visited[nextNodeID] {
			if err := wr.dfsDetectCycle(nextNodeID, visited, recStack); err != nil {
				return err
			}
		}
	}

	recStack[nodeID] = false
	return nil
}
