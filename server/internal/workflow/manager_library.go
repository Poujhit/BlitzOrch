package workflow

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"blitzorch/internal/models"

	"gorm.io/gorm"
)

const maxSimilarLibraryAssets = 3

func (m *Manager) ListLibraryAssets(ctx context.Context, userID, assetType, status string) ([]*models.LibraryAssetSummary, error) {
	assetType = strings.TrimSpace(assetType)
	status = strings.TrimSpace(status)

	if assetType != "" {
		if err := validateLibraryAssetType(assetType); err != nil {
			return nil, err
		}
	}
	if status != "" {
		if err := validateLibraryAssetStatus(status); err != nil {
			return nil, err
		}
	}

	results := make([]*models.LibraryAssetSummary, 0)

	if assetType == "" || assetType == models.LibraryAssetTypeNodeTemplate {
		var nodes []models.LibraryNode
		query := m.db.WithContext(ctx).
			Where("user_id = ?", userID)
		if status != "" {
			query = query.Where("status = ?", status)
		}
		if err := query.Order("updated_at DESC").Find(&nodes).Error; err != nil {
			return nil, fmt.Errorf("failed to list library nodes: %w", err)
		}

		for _, node := range nodes {
			results = append(results, &models.LibraryAssetSummary{
				ID:          node.ID,
				UserID:      node.UserID,
				Name:        node.Name,
				Description: node.Description,
				AssetType:   models.LibraryAssetTypeNodeTemplate,
				Status:      node.Status,
				NodeType:    node.NodeType,
				CreatedAt:   node.CreatedAt,
				UpdatedAt:   node.UpdatedAt,
			})
		}
	}

	if assetType == "" || assetType == models.LibraryAssetTypeWorkflowTemplate {
		var workflows []models.LibraryWorkflow
		query := m.db.WithContext(ctx).
			Where("user_id = ?", userID)
		if status != "" {
			query = query.Where("status = ?", status)
		}
		if err := query.Order("updated_at DESC").Find(&workflows).Error; err != nil {
			return nil, fmt.Errorf("failed to list library workflows: %w", err)
		}

		for _, workflow := range workflows {
			results = append(results, &models.LibraryAssetSummary{
				ID:                workflow.ID,
				UserID:            workflow.UserID,
				Name:              workflow.Name,
				Description:       workflow.Description,
				AssetType:         models.LibraryAssetTypeWorkflowTemplate,
				Status:            workflow.Status,
				WorkflowNodeCount: workflowDefinitionNodeCount(workflow.Definition),
				CreatedAt:         workflow.CreatedAt,
				UpdatedAt:         workflow.UpdatedAt,
			})
		}
	}

	sortLibraryAssetSummaries(results)
	return results, nil
}

func (m *Manager) GetLibraryAsset(ctx context.Context, assetID, userID string) (*models.LibraryAssetDetail, error) {
	if node, err := m.getLibraryNode(ctx, assetID, userID); err == nil {
		return libraryNodeToDetail(node)
	} else if !errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, err
	}

	if workflow, err := m.getLibraryWorkflow(ctx, assetID, userID); err == nil {
		return libraryWorkflowToDetail(workflow)
	} else if !errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, err
	}

	return nil, fmt.Errorf("library asset '%s' not found", assetID)
}

func (m *Manager) CreateLibraryAsset(ctx context.Context, userID string, req *models.CreateLibraryAssetRequest) (*models.LibraryAssetDetail, error) {
	assetType := strings.TrimSpace(req.AssetType)
	if err := validateLibraryAssetType(assetType); err != nil {
		return nil, err
	}

	name := strings.TrimSpace(req.Name)
	if name == "" {
		return nil, fmt.Errorf("library asset name is required")
	}

	status := strings.TrimSpace(req.Status)
	if status == "" {
		status = models.LibraryAssetStatusActive
	}
	if err := validateLibraryAssetStatus(status); err != nil {
		return nil, err
	}

	assetID, err := newLLMRecordID("lib")
	if err != nil {
		return nil, fmt.Errorf("failed to create library asset id: %w", err)
	}

	switch assetType {
	case models.LibraryAssetTypeNodeTemplate:
		if req.NodeTemplate == nil {
			return nil, fmt.Errorf("node_template payload is required")
		}

		template, nodeType, metadata, err := marshalLibraryNodeTemplate(req.NodeTemplate)
		if err != nil {
			return nil, err
		}

		record := &models.LibraryNode{
			ID:          assetID,
			UserID:      userID,
			Name:        name,
			Description: strings.TrimSpace(req.Description),
			Status:      status,
			NodeType:    nodeType,
			Template:    template,
			Metadata:    metadata,
		}

		if err := m.db.WithContext(ctx).Create(record).Error; err != nil {
			return nil, fmt.Errorf("failed to create library node: %w", err)
		}

		return libraryNodeToDetail(record)
	case models.LibraryAssetTypeWorkflowTemplate:
		if req.WorkflowTemplate == nil {
			return nil, fmt.Errorf("workflow_template payload is required")
		}

		definition, metadata, err := marshalLibraryWorkflowTemplate(req.WorkflowTemplate)
		if err != nil {
			return nil, err
		}

		record := &models.LibraryWorkflow{
			ID:          assetID,
			UserID:      userID,
			Name:        name,
			Description: strings.TrimSpace(req.Description),
			Status:      status,
			Definition:  definition,
			Metadata:    metadata,
		}

		if err := m.db.WithContext(ctx).Create(record).Error; err != nil {
			return nil, fmt.Errorf("failed to create library workflow: %w", err)
		}

		return libraryWorkflowToDetail(record)
	default:
		return nil, fmt.Errorf("invalid library asset type '%s'", assetType)
	}
}

func (m *Manager) SaveWorkflowNodeToLibrary(ctx context.Context, userID string, req *models.SaveWorkflowNodeToLibraryRequest) (*models.LibraryAssetDetail, error) {
	name := strings.TrimSpace(req.Name)
	if name == "" {
		return nil, fmt.Errorf("library asset name is required")
	}

	payload, err := workflowNodeToLibraryTemplate(req)
	if err != nil {
		return nil, err
	}

	return m.CreateLibraryAsset(ctx, userID, &models.CreateLibraryAssetRequest{
		AssetType:    models.LibraryAssetTypeNodeTemplate,
		Name:         name,
		Description:  strings.TrimSpace(req.Description),
		NodeTemplate: payload,
	})
}

func (m *Manager) UpdateLibraryAsset(ctx context.Context, assetID, userID string, req *models.UpdateLibraryAssetRequest) (*models.LibraryAssetDetail, error) {
	if node, err := m.getLibraryNode(ctx, assetID, userID); err == nil {
		updates := map[string]interface{}{}

		if req.Name != nil {
			name := strings.TrimSpace(*req.Name)
			if name == "" {
				return nil, fmt.Errorf("library asset name is required")
			}
			updates["name"] = name
		}
		if req.Description != nil {
			updates["description"] = strings.TrimSpace(*req.Description)
		}
		if req.Status != nil {
			status := strings.TrimSpace(*req.Status)
			if err := validateLibraryAssetStatus(status); err != nil {
				return nil, err
			}
			updates["status"] = status
		}
		if req.NodeTemplate != nil {
			template, nodeType, metadata, err := marshalLibraryNodeTemplate(req.NodeTemplate)
			if err != nil {
				return nil, err
			}
			updates["template"] = template
			updates["node_type"] = nodeType
			updates["metadata"] = metadata
		}
		if req.WorkflowTemplate != nil {
			return nil, fmt.Errorf("workflow_template payload is invalid for node_template assets")
		}

		if len(updates) == 0 {
			return libraryNodeToDetail(node)
		}
		updates["updated_at"] = time.Now().UTC()

		if err := m.db.WithContext(ctx).Model(&models.LibraryNode{}).
			Where("id = ? AND user_id = ?", assetID, userID).
			Updates(updates).Error; err != nil {
			return nil, fmt.Errorf("failed to update library node: %w", err)
		}

		return m.GetLibraryAsset(ctx, assetID, userID)
	} else if !errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, err
	}

	if workflow, err := m.getLibraryWorkflow(ctx, assetID, userID); err == nil {
		updates := map[string]interface{}{}

		if req.Name != nil {
			name := strings.TrimSpace(*req.Name)
			if name == "" {
				return nil, fmt.Errorf("library asset name is required")
			}
			updates["name"] = name
		}
		if req.Description != nil {
			updates["description"] = strings.TrimSpace(*req.Description)
		}
		if req.Status != nil {
			status := strings.TrimSpace(*req.Status)
			if err := validateLibraryAssetStatus(status); err != nil {
				return nil, err
			}
			updates["status"] = status
		}
		if req.WorkflowTemplate != nil {
			definition, metadata, err := marshalLibraryWorkflowTemplate(req.WorkflowTemplate)
			if err != nil {
				return nil, err
			}
			updates["definition"] = definition
			updates["metadata"] = metadata
		}
		if req.NodeTemplate != nil {
			return nil, fmt.Errorf("node_template payload is invalid for workflow_template assets")
		}

		if len(updates) == 0 {
			return libraryWorkflowToDetail(workflow)
		}
		updates["updated_at"] = time.Now().UTC()

		if err := m.db.WithContext(ctx).Model(&models.LibraryWorkflow{}).
			Where("id = ? AND user_id = ?", assetID, userID).
			Updates(updates).Error; err != nil {
			return nil, fmt.Errorf("failed to update library workflow: %w", err)
		}

		return m.GetLibraryAsset(ctx, assetID, userID)
	} else if !errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, err
	}

	return nil, fmt.Errorf("library asset '%s' not found", assetID)
}

func (m *Manager) ArchiveLibraryAsset(ctx context.Context, assetID, userID string) (*models.LibraryAssetDetail, error) {
	status := models.LibraryAssetStatusArchived
	req := &models.UpdateLibraryAssetRequest{
		Status: &status,
	}
	return m.UpdateLibraryAsset(ctx, assetID, userID, req)
}

func (m *Manager) getLibraryNode(ctx context.Context, assetID, userID string) (*models.LibraryNode, error) {
	var node models.LibraryNode
	if err := m.db.WithContext(ctx).
		First(&node, "id = ? AND user_id = ?", assetID, userID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, gorm.ErrRecordNotFound
		}
		return nil, fmt.Errorf("failed to get library node: %w", err)
	}
	return &node, nil
}

func (m *Manager) getLibraryWorkflow(ctx context.Context, assetID, userID string) (*models.LibraryWorkflow, error) {
	var workflow models.LibraryWorkflow
	if err := m.db.WithContext(ctx).
		First(&workflow, "id = ? AND user_id = ?", assetID, userID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, gorm.ErrRecordNotFound
		}
		return nil, fmt.Errorf("failed to get library workflow: %w", err)
	}
	return &workflow, nil
}

func validateLibraryAssetType(assetType string) error {
	switch assetType {
	case models.LibraryAssetTypeNodeTemplate, models.LibraryAssetTypeWorkflowTemplate:
		return nil
	default:
		return fmt.Errorf("invalid library asset type '%s'", assetType)
	}
}

func validateLibraryAssetStatus(status string) error {
	switch status {
	case models.LibraryAssetStatusActive, models.LibraryAssetStatusArchived:
		return nil
	default:
		return fmt.Errorf("invalid library asset status '%s'", status)
	}
}

func marshalLibraryNodeTemplate(payload *models.LibraryNodeTemplatePayload) (models.RawJSON, string, models.RawJSON, error) {
	nodeType := strings.TrimSpace(payload.NodeType)
	if nodeType == "" {
		return nil, "", nil, fmt.Errorf("node_template.node_type is required")
	}

	template, err := json.Marshal(payload)
	if err != nil {
		return nil, "", nil, fmt.Errorf("failed to marshal node_template: %w", err)
	}

	metadata, err := marshalOptionalJSON(payload.Metadata)
	if err != nil {
		return nil, "", nil, fmt.Errorf("failed to marshal node_template.metadata: %w", err)
	}

	return models.RawJSON(template), nodeType, metadata, nil
}

func marshalLibraryWorkflowTemplate(payload *models.LibraryWorkflowTemplatePayload) (models.RawJSON, models.RawJSON, error) {
	if payload.Definition == nil {
		return nil, nil, fmt.Errorf("workflow_template.definition is required")
	}

	definition, err := json.Marshal(payload.Definition)
	if err != nil {
		return nil, nil, fmt.Errorf("failed to marshal workflow_template.definition: %w", err)
	}

	metadata, err := marshalOptionalJSON(payload.Metadata)
	if err != nil {
		return nil, nil, fmt.Errorf("failed to marshal workflow_template.metadata: %w", err)
	}

	return models.RawJSON(definition), metadata, nil
}

func marshalOptionalJSON(payload map[string]interface{}) (models.RawJSON, error) {
	if payload == nil {
		return nil, nil
	}

	data, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}

	return models.RawJSON(data), nil
}

func libraryNodeToDetail(node *models.LibraryNode) (*models.LibraryAssetDetail, error) {
	var payload models.LibraryNodeTemplatePayload
	if len(node.Template) > 0 {
		if err := json.Unmarshal(node.Template, &payload); err != nil {
			return nil, fmt.Errorf("failed to unmarshal library node template: %w", err)
		}
	}

	return &models.LibraryAssetDetail{
		LibraryAssetSummary: models.LibraryAssetSummary{
			ID:          node.ID,
			UserID:      node.UserID,
			Name:        node.Name,
			Description: node.Description,
			AssetType:   models.LibraryAssetTypeNodeTemplate,
			Status:      node.Status,
			NodeType:    node.NodeType,
			CreatedAt:   node.CreatedAt,
			UpdatedAt:   node.UpdatedAt,
		},
		NodeTemplate: &payload,
	}, nil
}

func libraryWorkflowToDetail(workflow *models.LibraryWorkflow) (*models.LibraryAssetDetail, error) {
	payload := &models.LibraryWorkflowTemplatePayload{}
	if len(workflow.Definition) > 0 {
		payload.Definition = map[string]interface{}{}
		if err := json.Unmarshal(workflow.Definition, &payload.Definition); err != nil {
			return nil, fmt.Errorf("failed to unmarshal library workflow definition: %w", err)
		}
	}
	if len(workflow.Metadata) > 0 {
		payload.Metadata = map[string]interface{}{}
		if err := json.Unmarshal(workflow.Metadata, &payload.Metadata); err != nil {
			return nil, fmt.Errorf("failed to unmarshal library workflow metadata: %w", err)
		}
	}

	return &models.LibraryAssetDetail{
		LibraryAssetSummary: models.LibraryAssetSummary{
			ID:                workflow.ID,
			UserID:            workflow.UserID,
			Name:              workflow.Name,
			Description:       workflow.Description,
			AssetType:         models.LibraryAssetTypeWorkflowTemplate,
			Status:            workflow.Status,
			WorkflowNodeCount: workflowDefinitionNodeCount(workflow.Definition),
			CreatedAt:         workflow.CreatedAt,
			UpdatedAt:         workflow.UpdatedAt,
		},
		WorkflowTemplate: payload,
	}, nil
}

func workflowDefinitionNodeCount(raw models.RawJSON) int {
	if len(raw) == 0 {
		return 0
	}

	var definition map[string]interface{}
	if err := json.Unmarshal(raw, &definition); err != nil {
		return 0
	}

	nodes, ok := definition["nodes"].([]interface{})
	if !ok {
		return 0
	}

	return len(nodes)
}

func sortLibraryAssetSummaries(items []*models.LibraryAssetSummary) {
	for i := 0; i < len(items); i++ {
		for j := i + 1; j < len(items); j++ {
			if items[j].UpdatedAt.After(items[i].UpdatedAt) {
				items[i], items[j] = items[j], items[i]
			}
		}
	}
}

func workflowNodeToLibraryTemplate(req *models.SaveWorkflowNodeToLibraryRequest) (*models.LibraryNodeTemplatePayload, error) {
	nodeType := strings.ToLower(strings.TrimSpace(req.WorkflowNode.NodeType))
	if nodeType == "" {
		return nil, fmt.Errorf("workflow_node.node_type is required")
	}
	if _, ok := models.GetNodeType(nodeType); !ok {
		return nil, fmt.Errorf("workflow node type '%s' cannot be saved to the library", nodeType)
	}
	if nodeType == "python" && strings.TrimSpace(req.WorkflowNode.PythonCode) == "" {
		return nil, fmt.Errorf("workflow python node '%s' is missing python_code", req.WorkflowNode.NodeID)
	}

	metadata := map[string]interface{}{
		"copied_from_workflow_node": true,
		"source":                    "workflow_canvas",
		"workflow_node_id":          strings.TrimSpace(req.WorkflowNode.NodeID),
	}
	if workflowID := strings.TrimSpace(req.WorkflowID); workflowID != "" {
		metadata["workflow_id"] = workflowID
	}
	if workflowName := strings.TrimSpace(req.WorkflowName); workflowName != "" {
		metadata["workflow_name"] = workflowName
	}

	return &models.LibraryNodeTemplatePayload{
		NodeType:     nodeType,
		FunctionName: strings.TrimSpace(req.WorkflowNode.FunctionName),
		PythonCode:   req.WorkflowNode.PythonCode,
		Config:       cloneMap(req.WorkflowNode.Config),
		InputSchema:  cloneMap(req.WorkflowNode.InputSchema),
		OutputSchema: cloneMap(req.WorkflowNode.OutputSchema),
		Dependencies: cloneStrings(req.WorkflowNode.Dependencies),
		ResourceTier: strings.TrimSpace(req.WorkflowNode.ResourceTier),
		Metadata:     metadata,
	}, nil
}

func cloneMap(source map[string]interface{}) map[string]interface{} {
	if len(source) == 0 {
		return nil
	}

	cloned := make(map[string]interface{}, len(source))
	for key, value := range source {
		cloned[key] = cloneValue(value)
	}
	return cloned
}

func cloneValue(value interface{}) interface{} {
	switch typed := value.(type) {
	case map[string]interface{}:
		return cloneMap(typed)
	case []interface{}:
		cloned := make([]interface{}, len(typed))
		for i, item := range typed {
			cloned[i] = cloneValue(item)
		}
		return cloned
	default:
		return typed
	}
}

func cloneStrings(values []string) []string {
	if len(values) == 0 {
		return nil
	}

	cloned := make([]string, len(values))
	copy(cloned, values)
	return cloned
}

func (m *Manager) findSimilarLibraryAssets(
	ctx context.Context,
	userID string,
	assetType string,
	name string,
	nodeTemplate *models.LibraryNodeTemplatePayload,
	workflowTemplate *models.LibraryWorkflowTemplatePayload,
) ([]models.LibraryAssetMatchSummary, bool, error) {
	assetType = strings.TrimSpace(assetType)
	if err := validateLibraryAssetType(assetType); err != nil {
		return nil, false, err
	}

	candidateFingerprint, err := buildCandidateLibraryAssetFingerprint(assetType, nodeTemplate, workflowTemplate)
	if err != nil {
		return nil, false, err
	}

	normalizedName := normalizeLibraryAssetName(name)
	exactMatches := make([]models.LibraryAssetMatchSummary, 0, 1)
	similarMatches := make([]models.LibraryAssetMatchSummary, 0, maxSimilarLibraryAssets)
	seen := make(map[string]struct{}, maxSimilarLibraryAssets)

	appendMatch := func(id, assetName, matchType string, isExact bool) {
		if strings.TrimSpace(id) == "" {
			return
		}
		if _, exists := seen[id]; exists {
			return
		}
		seen[id] = struct{}{}
		match := models.LibraryAssetMatchSummary{
			ID:        id,
			Name:      strings.TrimSpace(assetName),
			AssetType: assetType,
			MatchType: matchType,
		}
		if isExact {
			exactMatches = append(exactMatches, match)
			return
		}
		similarMatches = append(similarMatches, match)
	}

	switch assetType {
	case models.LibraryAssetTypeNodeTemplate:
		var nodes []models.LibraryNode
		if err := m.db.WithContext(ctx).
			Where("user_id = ? AND status = ?", userID, models.LibraryAssetStatusActive).
			Order("updated_at DESC").
			Find(&nodes).Error; err != nil {
			return nil, false, fmt.Errorf("failed to list library nodes for similarity check: %w", err)
		}

		for _, node := range nodes {
			matchType, isExact := libraryAssetMatchType(
				normalizedName,
				node.Name,
				candidateFingerprint,
				fingerprintLibraryAssetPayload(assetType, node.Template),
			)
			if matchType == "" {
				continue
			}
			appendMatch(node.ID, node.Name, matchType, isExact)
		}
	case models.LibraryAssetTypeWorkflowTemplate:
		var workflows []models.LibraryWorkflow
		if err := m.db.WithContext(ctx).
			Where("user_id = ? AND status = ?", userID, models.LibraryAssetStatusActive).
			Order("updated_at DESC").
			Find(&workflows).Error; err != nil {
			return nil, false, fmt.Errorf("failed to list library workflows for similarity check: %w", err)
		}

		for _, workflow := range workflows {
			matchType, isExact := libraryAssetMatchType(
				normalizedName,
				workflow.Name,
				candidateFingerprint,
				fingerprintLibraryAssetPayload(assetType, workflow.Definition),
			)
			if matchType == "" {
				continue
			}
			appendMatch(workflow.ID, workflow.Name, matchType, isExact)
		}
	default:
		return nil, false, fmt.Errorf("invalid library asset type '%s'", assetType)
	}

	matches := append(exactMatches, similarMatches...)
	if len(matches) > maxSimilarLibraryAssets {
		matches = matches[:maxSimilarLibraryAssets]
	}

	return matches, len(exactMatches) > 0, nil
}

func buildCandidateLibraryAssetFingerprint(
	assetType string,
	nodeTemplate *models.LibraryNodeTemplatePayload,
	workflowTemplate *models.LibraryWorkflowTemplatePayload,
) (string, error) {
	switch assetType {
	case models.LibraryAssetTypeNodeTemplate:
		if nodeTemplate == nil {
			return "", fmt.Errorf("node_template payload is required")
		}
		raw, _, _, err := marshalLibraryNodeTemplate(nodeTemplate)
		if err != nil {
			return "", err
		}
		return fingerprintLibraryAssetPayload(assetType, raw), nil
	case models.LibraryAssetTypeWorkflowTemplate:
		if workflowTemplate == nil {
			return "", fmt.Errorf("workflow_template payload is required")
		}
		raw, _, err := marshalLibraryWorkflowTemplate(workflowTemplate)
		if err != nil {
			return "", err
		}
		return fingerprintLibraryAssetPayload(assetType, raw), nil
	default:
		return "", fmt.Errorf("invalid library asset type '%s'", assetType)
	}
}

func libraryAssetMatchType(candidateName string, existingName string, candidateFingerprint string, existingFingerprint string) (string, bool) {
	if candidateFingerprint != "" && candidateFingerprint == existingFingerprint {
		return "exact_fingerprint", true
	}

	normalizedExistingName := normalizeLibraryAssetName(existingName)
	if candidateName == "" || normalizedExistingName == "" {
		return "", false
	}
	if candidateName == normalizedExistingName {
		return "exact_name", false
	}
	if len(candidateName) >= 4 && len(normalizedExistingName) >= 4 {
		if strings.Contains(candidateName, normalizedExistingName) || strings.Contains(normalizedExistingName, candidateName) {
			return "similar_name", false
		}
	}

	return "", false
}

func normalizeLibraryAssetName(value string) string {
	value = strings.ToLower(strings.TrimSpace(value))
	if value == "" {
		return ""
	}

	var builder strings.Builder
	builder.Grow(len(value))
	lastDash := false
	for _, r := range value {
		switch {
		case (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9'):
			builder.WriteRune(r)
			lastDash = false
		default:
			if !lastDash {
				builder.WriteByte('-')
				lastDash = true
			}
		}
	}

	return strings.Trim(builder.String(), "-")
}

func fingerprintLibraryAssetPayload(assetType string, raw models.RawJSON) string {
	if len(raw) == 0 {
		return ""
	}

	var decoded interface{}
	normalized := []byte(raw)
	if err := json.Unmarshal(raw, &decoded); err == nil {
		if assetType == models.LibraryAssetTypeWorkflowTemplate {
			if definition, ok := decoded.(map[string]interface{}); ok {
				delete(definition, "workflow_id")
				delete(definition, "user_id")
				delete(definition, "created_at")
				delete(definition, "updated_at")
			}
		}
		if data, marshalErr := json.Marshal(decoded); marshalErr == nil {
			normalized = data
		}
	}

	sum := sha256.Sum256(normalized)
	return hex.EncodeToString(sum[:])
}
