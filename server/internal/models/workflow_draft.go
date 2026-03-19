package models

const (
	WorkflowDraftArtifactType = "workflow_draft"

	WorkflowDraftSourceSavedWorkflow   = "saved_workflow"
	WorkflowDraftSourceLibraryWorkflow = "library_workflow"
	WorkflowDraftSourceLibraryNode     = "library_node"
	WorkflowDraftSourceBuiltIn         = "built_in"
	WorkflowDraftSourceGeneratedPython = "generated_python"
)

type WorkflowDraftArtifact struct {
	ArtifactType   string                        `json:"artifact_type"`
	DraftID        string                        `json:"draft_id"`
	Title          string                        `json:"title"`
	Description    string                        `json:"description,omitempty"`
	IntentSummary  string                        `json:"intent_summary,omitempty"`
	Definition     WorkflowDefinition            `json:"definition"`
	NodeProvenance []WorkflowDraftNodeProvenance `json:"node_provenance"`
	Validation     WorkflowDraftValidation       `json:"validation"`
}

type WorkflowDraftNodeProvenance struct {
	NodeID     string `json:"node_id"`
	SourceType string `json:"source_type"`
	SourceID   string `json:"source_id,omitempty"`
	SourceName string `json:"source_name,omitempty"`
	Notes      string `json:"notes,omitempty"`
}

type WorkflowDraftValidation struct {
	Valid                bool     `json:"valid"`
	StartNodes           []string `json:"start_nodes,omitempty"`
	NodeCount            int      `json:"node_count"`
	FlowEdgeCount        int      `json:"flow_edge_count"`
	InputConnectionCount int      `json:"input_connection_count"`
	Errors               []string `json:"errors,omitempty"`
}
