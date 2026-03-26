package models

import "time"

const (
	WorkflowReuseSourceSavedWorkflow   = "saved_workflow"
	WorkflowReuseSourceLibraryWorkflow = "library_workflow"
	WorkflowReuseSourceLibraryNode     = "library_node"
	WorkflowReuseSourceBuiltIn         = "built_in"
	WorkflowReuseSourceGeneratedPython = "generated_python"
)

type WorkflowPreview struct {
	WorkflowDefinition WorkflowDefinition     `json:"workflow_definition"`
	IntentSummary      string                 `json:"intent_summary,omitempty"`
	InitialContext     map[string]interface{} `json:"initial_context,omitempty"`
	ReuseSourceType    string                 `json:"reuse_source_type,omitempty"`
	ReuseSourceID      string                 `json:"reuse_source_id,omitempty"`
	ReuseSourceName    string                 `json:"reuse_source_name,omitempty"`
	SavedWorkflowID    string                 `json:"saved_workflow_id,omitempty"`
	SavedAt            *time.Time             `json:"saved_at,omitempty"`
	CreatedAt          time.Time              `json:"created_at"`
}

type CreateWorkflowPreviewRequest struct {
	WorkflowDefinition WorkflowDefinition     `json:"workflow_definition"`
	IntentSummary      string                 `json:"intent_summary,omitempty"`
	InitialContext     map[string]interface{} `json:"initial_context,omitempty"`
	ReuseSourceType    string                 `json:"reuse_source_type,omitempty"`
	ReuseSourceID      string                 `json:"reuse_source_id,omitempty"`
	ReuseSourceName    string                 `json:"reuse_source_name,omitempty"`
}

type ComposerHandoff struct {
	SourceThreadID           string                 `json:"source_thread_id"`
	DestinationThreadID      string                 `json:"destination_thread_id,omitempty"`
	Title                    string                 `json:"title"`
	IntentSummary            string                 `json:"intent_summary,omitempty"`
	WorkflowGoal             string                 `json:"workflow_goal"`
	Constraints              []string               `json:"constraints,omitempty"`
	RelevantOutputs          map[string]interface{} `json:"relevant_outputs,omitempty"`
	InitialContext           map[string]interface{} `json:"initial_context,omitempty"`
	SuggestedWorkflowOutline string                 `json:"suggested_workflow_outline,omitempty"`
	CreatedAt                time.Time              `json:"created_at"`
}

type CreateComposerHandoffRequest struct {
	Title                    string                 `json:"title"`
	IntentSummary            string                 `json:"intent_summary,omitempty"`
	WorkflowGoal             string                 `json:"workflow_goal"`
	Constraints              []string               `json:"constraints,omitempty"`
	RelevantOutputs          map[string]interface{} `json:"relevant_outputs,omitempty"`
	InitialContext           map[string]interface{} `json:"initial_context,omitempty"`
	SuggestedWorkflowOutline string                 `json:"suggested_workflow_outline,omitempty"`
	CreateThread             bool                   `json:"create_thread"`
}

type LibraryAssetMatchSummary struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	AssetType string `json:"asset_type"`
	MatchType string `json:"match_type,omitempty"`
}
