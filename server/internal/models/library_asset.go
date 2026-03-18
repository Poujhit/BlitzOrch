package models

import "time"

const (
	LibraryAssetTypeNodeTemplate     = "node_template"
	LibraryAssetTypeWorkflowTemplate = "workflow_template"

	LibraryAssetStatusActive   = "active"
	LibraryAssetStatusArchived = "archived"
)

type LibraryNode struct {
	ID          string    `gorm:"primaryKey" json:"id"`
	UserID      string    `gorm:"index;not null" json:"user_id"`
	Name        string    `gorm:"index;not null" json:"name"`
	Description string    `gorm:"type:text" json:"description"`
	Status      string    `gorm:"index;not null" json:"status"`
	NodeType    string    `gorm:"index;not null" json:"node_type"`
	Template    RawJSON   `gorm:"type:json" json:"template"`
	Metadata    RawJSON   `gorm:"type:json" json:"metadata,omitempty"`
	CreatedAt   time.Time `gorm:"autoCreateTime" json:"created_at"`
	UpdatedAt   time.Time `gorm:"autoUpdateTime" json:"updated_at"`
}

func (n *LibraryNode) TableName() string {
	return "library_nodes"
}

type LibraryWorkflow struct {
	ID          string    `gorm:"primaryKey" json:"id"`
	UserID      string    `gorm:"index;not null" json:"user_id"`
	Name        string    `gorm:"index;not null" json:"name"`
	Description string    `gorm:"type:text" json:"description"`
	Status      string    `gorm:"index;not null" json:"status"`
	Definition  RawJSON   `gorm:"type:json" json:"definition"`
	Metadata    RawJSON   `gorm:"type:json" json:"metadata,omitempty"`
	CreatedAt   time.Time `gorm:"autoCreateTime" json:"created_at"`
	UpdatedAt   time.Time `gorm:"autoUpdateTime" json:"updated_at"`
}

func (w *LibraryWorkflow) TableName() string {
	return "library_workflows"
}

type LibraryNodeTemplatePayload struct {
	NodeType     string                 `json:"node_type"`
	FunctionName string                 `json:"function_name,omitempty"`
	PythonCode   string                 `json:"python_code,omitempty"`
	Config       map[string]interface{} `json:"config,omitempty"`
	InputSchema  map[string]interface{} `json:"input_schema,omitempty"`
	OutputSchema map[string]interface{} `json:"output_schema,omitempty"`
	Dependencies []string               `json:"dependencies,omitempty"`
	ResourceTier string                 `json:"resource_tier,omitempty"`
	Metadata     map[string]interface{} `json:"metadata,omitempty"`
}

type LibraryWorkflowTemplatePayload struct {
	Definition map[string]interface{} `json:"definition"`
	Metadata   map[string]interface{} `json:"metadata,omitempty"`
}

type LibraryAssetSummary struct {
	ID                string    `json:"id"`
	UserID            string    `json:"user_id"`
	Name              string    `json:"name"`
	Description       string    `json:"description"`
	AssetType         string    `json:"asset_type"`
	Status            string    `json:"status"`
	NodeType          string    `json:"node_type,omitempty"`
	WorkflowNodeCount int       `json:"workflow_node_count,omitempty"`
	CreatedAt         time.Time `json:"created_at"`
	UpdatedAt         time.Time `json:"updated_at"`
}

type LibraryAssetDetail struct {
	LibraryAssetSummary
	NodeTemplate     *LibraryNodeTemplatePayload     `json:"node_template,omitempty"`
	WorkflowTemplate *LibraryWorkflowTemplatePayload `json:"workflow_template,omitempty"`
}

type CreateLibraryAssetRequest struct {
	AssetType        string                          `json:"asset_type"`
	Name             string                          `json:"name"`
	Description      string                          `json:"description"`
	Status           string                          `json:"status,omitempty"`
	NodeTemplate     *LibraryNodeTemplatePayload     `json:"node_template,omitempty"`
	WorkflowTemplate *LibraryWorkflowTemplatePayload `json:"workflow_template,omitempty"`
}

type UpdateLibraryAssetRequest struct {
	Name             *string                         `json:"name,omitempty"`
	Description      *string                         `json:"description,omitempty"`
	Status           *string                         `json:"status,omitempty"`
	NodeTemplate     *LibraryNodeTemplatePayload     `json:"node_template,omitempty"`
	WorkflowTemplate *LibraryWorkflowTemplatePayload `json:"workflow_template,omitempty"`
}

type SaveWorkflowNodeToLibraryRequest struct {
	Name         string         `json:"name"`
	Description  string         `json:"description"`
	WorkflowID   string         `json:"workflow_id,omitempty"`
	WorkflowName string         `json:"workflow_name,omitempty"`
	WorkflowNode NodeDefinition `json:"workflow_node"`
}
