package models

import "encoding/json"

type PersistedThreadEvent struct {
	Type    string      `json:"type"`
	Content interface{} `json:"content"`
}

type PersistedThreadMessageMetadata struct {
	Events        []PersistedThreadEvent `json:"events,omitempty"`
	MemorySummary string                 `json:"memory_summary,omitempty"`
	Preview       *WorkflowPreview       `json:"preview,omitempty"`
	Handoff       *ComposerHandoff       `json:"handoff,omitempty"`
}

func DecodePersistedThreadMessageMetadata(raw RawJSON) PersistedThreadMessageMetadata {
	if len(raw) == 0 {
		return PersistedThreadMessageMetadata{}
	}

	var meta PersistedThreadMessageMetadata
	if err := json.Unmarshal(raw, &meta); err != nil {
		return PersistedThreadMessageMetadata{}
	}

	return meta
}

func EncodePersistedThreadMessageMetadata(meta PersistedThreadMessageMetadata) (RawJSON, error) {
	if len(meta.Events) == 0 && meta.MemorySummary == "" && meta.Preview == nil && meta.Handoff == nil {
		return nil, nil
	}

	payload, err := json.Marshal(meta)
	if err != nil {
		return nil, err
	}

	return RawJSON(payload), nil
}
