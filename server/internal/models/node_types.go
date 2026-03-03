package models

// NodeTypeInfo defines the metadata for a prebuilt node type
type NodeTypeInfo struct {
	Type        string                 `json:"type"`        // Unique identifier: "python", "http", "transform", "conditional"
	Name        string                 `json:"name"`        // Display name
	Description string                 `json:"description"` // Brief description
	Icon        string                 `json:"icon"`        // Icon name for UI (e.g., "code", "globe", "filter", "git-branch")
	Color       string                 `json:"color"`       // Color for UI (e.g., "#3B82F6")
	Category    string                 `json:"category"`    // Category: "code", "integrations", "logic", "data"
	ConfigSpec  map[string]ConfigField `json:"config_spec"` // Configuration fields for this node type
}

// ConfigField defines a configuration field for a node type
type ConfigField struct {
	Type        string      `json:"type"`                  // "string", "number", "boolean", "select", "json"
	Label       string      `json:"label"`                 // Display label
	Description string      `json:"description,omitempty"` // Help text
	Required    bool        `json:"required"`
	Default     interface{} `json:"default,omitempty"`
	Options     []string    `json:"options,omitempty"` // For "select" type
}

// NodeTypeRegistry contains all available node types
var NodeTypeRegistry = map[string]NodeTypeInfo{
	"python": {
		Type:        "python",
		Name:        "Python Script",
		Description: "Execute custom Python code",
		Icon:        "code",
		Color:       "#3572A5",
		Category:    "code",
		ConfigSpec:  map[string]ConfigField{},
	},
	"http": {
		Type:        "http",
		Name:        "HTTP Request",
		Description: "Make HTTP requests to external APIs",
		Icon:        "globe",
		Color:       "#10B981",
		Category:    "integrations",
		ConfigSpec: map[string]ConfigField{
			"url": {
				Type:        "string",
				Label:       "URL",
				Description: "The endpoint URL to call",
				Required:    true,
			},
			"method": {
				Type:     "select",
				Label:    "Method",
				Required: true,
				Default:  "GET",
				Options:  []string{"GET", "POST", "PUT", "PATCH", "DELETE"},
			},
			"params": {
				Type:        "json",
				Label:       "Query Params",
				Description: "URL query parameters as JSON object. Use $path.to.value to reference upstream outputs.",
				Required:    false,
			},
			"headers": {
				Type:        "json",
				Label:       "Headers",
				Description: "Request headers as JSON object. Use $path.to.value to reference upstream outputs.",
				Required:    false,
			},
			"body": {
				Type:        "json",
				Label:       "Body",
				Description: "Request body (for POST, PUT, PATCH). Use $path.to.value to reference upstream outputs.",
				Required:    false,
			},
			"timeout": {
				Type:        "number",
				Label:       "Timeout (ms)",
				Description: "Request timeout in milliseconds",
				Required:    false,
				Default:     30000,
			},
		},
	},
	"transform": {
		Type:        "transform",
		Name:        "Transform",
		Description: "Transform data using JSONPath or expressions",
		Icon:        "filter",
		Color:       "#8B5CF6",
		Category:    "data",
		ConfigSpec: map[string]ConfigField{
			"expression": {
				Type:        "string",
				Label:       "Expression",
				Description: "JSONPath or transformation expression",
				Required:    true,
			},
			"output_key": {
				Type:        "string",
				Label:       "Output Key",
				Description: "Name for the transformed value",
				Required:    true,
				Default:     "result",
			},
		},
	},
	"conditional": {
		Type:        "conditional",
		Name:        "Conditional",
		Description: "Branch workflow based on conditions",
		Icon:        "git-branch",
		Color:       "#F59E0B",
		Category:    "logic",
		ConfigSpec: map[string]ConfigField{
			"condition": {
				Type:        "string",
				Label:       "Condition",
				Description: "Python expression that evaluates to True/False",
				Required:    true,
			},
			"true_branch": {
				Type:        "string",
				Label:       "True Branch",
				Description: "Node ID to execute if condition is True",
				Required:    false,
			},
			"false_branch": {
				Type:        "string",
				Label:       "False Branch",
				Description: "Node ID to execute if condition is False",
				Required:    false,
			},
		},
	},
	"delay": {
		Type:        "delay",
		Name:        "Delay",
		Description: "Wait for a specified duration",
		Icon:        "clock",
		Color:       "#6B7280",
		Category:    "logic",
		ConfigSpec: map[string]ConfigField{
			"duration_ms": {
				Type:        "number",
				Label:       "Duration (ms)",
				Description: "Time to wait in milliseconds",
				Required:    true,
				Default:     1000,
			},
		},
	},
}

// GetNodeType returns the node type info for a given type name
func GetNodeType(typeName string) (NodeTypeInfo, bool) {
	info, exists := NodeTypeRegistry[typeName]
	return info, exists
}

// ListNodeTypes returns all available node types
func ListNodeTypes() []NodeTypeInfo {
	types := make([]NodeTypeInfo, 0, len(NodeTypeRegistry))
	for _, t := range NodeTypeRegistry {
		types = append(types, t)
	}
	return types
}
