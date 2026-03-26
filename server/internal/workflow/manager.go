package workflow

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"blitzorch/internal/logging"
	"blitzorch/internal/models"

	"gorm.io/gorm"
)

// Manager handles the storage, validation, and retrieval of workflow definitions.
type Manager struct {
	db *gorm.DB
}

// NewManager creates and returns a new Workflow Manager.
func NewManager(db *gorm.DB) (*Manager, error) {
	m := &Manager{db: db}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	// AutoMigrate the new GORM models
	if err := m.db.WithContext(ctx).AutoMigrate(
		&models.Workflow{},
		&models.Node{},
		&models.Execution{},
		&models.UserDB{},
		&models.DependencyDB{},
		&models.LibraryNode{},
		&models.LibraryWorkflow{},
		&models.LLMThread{},
		&models.LLMThreadMessage{},
	); err != nil {
		return nil, fmt.Errorf("failed to auto-migrate tables: %w", err)
	}
	logging.LogInfo("Database tables (workflows, nodes, executions, users, dependencies, library assets, llm threads) initialized.")

	return m, nil
}

// CreateWorkflow creates a new workflow from an API definition.
func (m *Manager) CreateWorkflow(ctx context.Context, apiDef *models.WorkflowDefinition) (*models.WorkflowRuntime, error) {
	// Check for existing workflow
	var existing models.Workflow
	if err := m.db.WithContext(ctx).First(&existing, "id = ?", apiDef.WorkflowID).Error; err == nil {
		return nil, fmt.Errorf("workflow with ID '%s' already exists", apiDef.WorkflowID)
	} else if !errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, fmt.Errorf("failed to check for existing workflow: %w", err)
	}

	// Convert API definition to database models
	workflow, nodes, err := m.apiDefinitionToDBModels(apiDef)
	if err != nil {
		return nil, err
	}

	runtime, err := m.ValidateWorkflowDefinition(apiDef)
	if err != nil {
		return nil, err
	}

	// Store in database
	err = m.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(workflow).Error; err != nil {
			return fmt.Errorf("failed to save workflow: %w", err)
		}

		if len(nodes) > 0 {
			if err := tx.Create(&nodes).Error; err != nil {
				return fmt.Errorf("failed to save workflow nodes: %w", err)
			}
		}

		return nil
	})
	if err != nil {
		return nil, err
	}

	logging.LogInfo("Workflow '%s' created successfully with %d nodes.", workflow.ID, len(nodes))
	return runtime, nil
}

// GetWorkflow retrieves a workflow by ID.
func (m *Manager) GetWorkflow(ctx context.Context, workflowID string) (*models.WorkflowDefinition, error) {
	var workflow models.Workflow
	if err := m.db.WithContext(ctx).Preload("Nodes").First(&workflow, "id = ?", workflowID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, fmt.Errorf("workflow '%s' not found", workflowID)
		}
		return nil, fmt.Errorf("failed to retrieve workflow: %w", err)
	}

	return m.dbWorkflowToAPIDefinition(&workflow)
}

func (m *Manager) GetWorkflowForUser(ctx context.Context, workflowID, userID string) (*models.WorkflowDefinition, error) {
	var workflow models.Workflow
	if err := m.db.WithContext(ctx).
		Preload("Nodes").
		First(&workflow, "id = ? AND user_id = ?", workflowID, userID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, fmt.Errorf("workflow '%s' not found", workflowID)
		}
		return nil, fmt.Errorf("failed to retrieve workflow: %w", err)
	}

	return m.dbWorkflowToAPIDefinition(&workflow)
}

func (m *Manager) ValidateWorkflowDefinition(apiDef *models.WorkflowDefinition) (*models.WorkflowRuntime, error) {
	if apiDef == nil {
		return nil, fmt.Errorf("workflow definition is required")
	}
	if strings.TrimSpace(apiDef.WorkflowID) == "" {
		return nil, fmt.Errorf("workflow_id is required")
	}
	if strings.TrimSpace(apiDef.Name) == "" {
		return nil, fmt.Errorf("workflow name is required")
	}
	if len(apiDef.Nodes) == 0 {
		return nil, fmt.Errorf("workflow '%s' must contain at least one node", apiDef.WorkflowID)
	}

	seenNodeIDs := make(map[string]struct{}, len(apiDef.Nodes))
	for idx, nodeDef := range apiDef.Nodes {
		nodeID := strings.TrimSpace(nodeDef.NodeID)
		if nodeID == "" {
			return nil, fmt.Errorf("node at index %d is missing node_id", idx)
		}
		if _, exists := seenNodeIDs[nodeID]; exists {
			return nil, fmt.Errorf("workflow '%s' contains duplicate node_id '%s'", apiDef.WorkflowID, nodeID)
		}
		seenNodeIDs[nodeID] = struct{}{}

		nodeType := strings.TrimSpace(nodeDef.NodeType)
		if nodeType == "" {
			return nil, fmt.Errorf("node '%s' is missing node_type", nodeID)
		}

		nodeTypeInfo, exists := models.GetNodeType(nodeType)
		if !exists {
			return nil, fmt.Errorf("node '%s' uses unsupported node_type '%s'", nodeID, nodeType)
		}

		if nodeType == "python" {
			if strings.TrimSpace(nodeDef.PythonCode) == "" {
				return nil, fmt.Errorf("node '%s' of type 'python' is missing python_code", nodeID)
			}
			continue
		}

		for key, field := range nodeTypeInfo.ConfigSpec {
			if !field.Required {
				continue
			}
			if nodeDef.Config == nil {
				return nil, fmt.Errorf("node '%s' is missing required config '%s'", nodeID, key)
			}
			if !hasRequiredConfigValue(nodeDef.Config[key]) {
				return nil, fmt.Errorf("node '%s' is missing required config '%s'", nodeID, key)
			}
		}
	}

	for _, nodeDef := range apiDef.Nodes {
		for _, nextNodeID := range nodeDef.NextNodes {
			nextNodeID = strings.TrimSpace(nextNodeID)
			if nextNodeID == "" {
				return nil, fmt.Errorf("node '%s' contains an empty next_nodes reference", nodeDef.NodeID)
			}
			if _, exists := seenNodeIDs[nextNodeID]; !exists {
				return nil, fmt.Errorf("node '%s' points to missing next node '%s'", nodeDef.NodeID, nextNodeID)
			}
		}

		for param, source := range nodeDef.Connections {
			if strings.TrimSpace(param) == "" {
				return nil, fmt.Errorf("node '%s' contains a connection with an empty input name", nodeDef.NodeID)
			}

			sourceNodeID := parseConnectionSourceNodeID(source)
			if sourceNodeID == "" {
				return nil, fmt.Errorf("node '%s' has invalid connection source %q", nodeDef.NodeID, source)
			}
			if _, exists := seenNodeIDs[sourceNodeID]; !exists {
				return nil, fmt.Errorf("node '%s' references missing connection source node '%s'", nodeDef.NodeID, sourceNodeID)
			}
		}
	}

	workflow, nodes, err := m.apiDefinitionToDBModels(apiDef)
	if err != nil {
		return nil, err
	}

	workflow.Nodes = nodes
	runtime, err := workflow.ToRuntime()
	if err != nil {
		return nil, fmt.Errorf("failed to create runtime workflow: %w", err)
	}

	if err := runtime.ValidateDAG(); err != nil {
		return nil, fmt.Errorf("workflow validation failed: %w", err)
	}

	return runtime, nil
}

func hasRequiredConfigValue(value interface{}) bool {
	switch typed := value.(type) {
	case nil:
		return false
	case string:
		return strings.TrimSpace(typed) != ""
	default:
		return true
	}
}

func parseConnectionSourceNodeID(source string) string {
	source = strings.TrimSpace(source)
	if source == "" {
		return ""
	}

	if idx := strings.LastIndex(source, ":"); idx != -1 {
		source = source[:idx]
	}
	if idx := strings.Index(source, "."); idx != -1 {
		source = source[:idx]
	}

	return strings.TrimSpace(source)
}

// GetWorkflowRuntime retrieves a workflow and returns it as a runtime struct.
func (m *Manager) GetWorkflowRuntime(ctx context.Context, workflowID string) (*models.WorkflowRuntime, error) {
	var workflow models.Workflow
	if err := m.db.WithContext(ctx).Preload("Nodes").First(&workflow, "id = ?", workflowID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, fmt.Errorf("workflow '%s' not found", workflowID)
		}
		return nil, fmt.Errorf("failed to retrieve workflow: %w", err)
	}

	return workflow.ToRuntime()
}

// ListWorkflows retrieves all workflows for a user.
func (m *Manager) ListWorkflows(ctx context.Context, userID string) ([]*models.WorkflowDefinition, error) {
	var workflows []models.Workflow
	if err := m.db.WithContext(ctx).Preload("Nodes").Where("user_id = ?", userID).Find(&workflows).Error; err != nil {
		return nil, fmt.Errorf("failed to list workflows: %w", err)
	}

	result := make([]*models.WorkflowDefinition, 0, len(workflows))
	for _, wf := range workflows {
		apiDef, err := m.dbWorkflowToAPIDefinition(&wf)
		if err != nil {
			logging.LogError("Failed to convert workflow '%s': %v", wf.ID, err)
			continue
		}
		result = append(result, apiDef)
	}

	return result, nil
}

// UpdateWorkflow updates an existing workflow.
func (m *Manager) UpdateWorkflow(ctx context.Context, apiDef *models.WorkflowDefinition) (*models.WorkflowRuntime, error) {
	// Check if workflow exists
	var existing models.Workflow
	if err := m.db.WithContext(ctx).First(&existing, "id = ?", apiDef.WorkflowID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, fmt.Errorf("workflow '%s' not found", apiDef.WorkflowID)
		}
		return nil, fmt.Errorf("failed to check workflow: %w", err)
	}

	// Convert API definition to database models
	workflow, nodes, err := m.apiDefinitionToDBModels(apiDef)
	if err != nil {
		return nil, err
	}

	runtime, err := m.ValidateWorkflowDefinition(apiDef)
	if err != nil {
		return nil, err
	}

	// Update in database
	err = m.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		// Update workflow metadata
		if err := tx.Model(&existing).Updates(workflow).Error; err != nil {
			return fmt.Errorf("failed to update workflow: %w", err)
		}

		// Delete old nodes
		if err := tx.Where("workflow_id = ?", apiDef.WorkflowID).Delete(&models.Node{}).Error; err != nil {
			return fmt.Errorf("failed to delete old nodes: %w", err)
		}

		// Create new nodes
		if len(nodes) > 0 {
			if err := tx.Create(&nodes).Error; err != nil {
				return fmt.Errorf("failed to create new nodes: %w", err)
			}
		}

		return nil
	})
	if err != nil {
		return nil, err
	}

	logging.LogInfo("Workflow '%s' updated successfully.", workflow.ID)
	return runtime, nil
}

// DeleteWorkflow deletes a workflow and its nodes.
func (m *Manager) DeleteWorkflow(ctx context.Context, workflowID string) error {
	err := m.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		// Delete nodes first
		if err := tx.Where("workflow_id = ?", workflowID).Delete(&models.Node{}).Error; err != nil {
			return fmt.Errorf("failed to delete nodes: %w", err)
		}

		// Delete workflow
		result := tx.Where("id = ?", workflowID).Delete(&models.Workflow{})
		if result.Error != nil {
			return fmt.Errorf("failed to delete workflow: %w", result.Error)
		}
		if result.RowsAffected == 0 {
			return fmt.Errorf("workflow '%s' not found", workflowID)
		}

		return nil
	})
	if err != nil {
		return err
	}

	logging.LogInfo("Workflow '%s' deleted.", workflowID)
	return nil
}

// SaveExecution saves an execution record.
func (m *Manager) SaveExecution(ctx context.Context, execution *models.Execution) error {
	if err := m.db.WithContext(ctx).Create(execution).Error; err != nil {
		return fmt.Errorf("failed to save execution: %w", err)
	}
	return nil
}

// UpdateExecution updates an execution record.
func (m *Manager) UpdateExecution(ctx context.Context, execution *models.Execution) error {
	if err := m.db.WithContext(ctx).Model(execution).Where("instance_id = ?", execution.InstanceID).Updates(execution).Error; err != nil {
		return fmt.Errorf("failed to update execution: %w", err)
	}
	return nil
}

// GetExecution retrieves an execution by instance ID.
func (m *Manager) GetExecution(ctx context.Context, instanceID string) (*models.Execution, error) {
	var execution models.Execution
	if err := m.db.WithContext(ctx).Where("instance_id = ?", instanceID).First(&execution).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, fmt.Errorf("execution '%s' not found", instanceID)
		}
		return nil, fmt.Errorf("failed to get execution: %w", err)
	}
	return &execution, nil
}

// ListExecutionsByWorkflow retrieves all executions for a given workflow, ordered by most recent first.
func (m *Manager) ListExecutionsByWorkflow(ctx context.Context, workflowID, userID string) ([]*models.Execution, error) {
	var executions []*models.Execution
	query := m.db.WithContext(ctx).Where("workflow_id = ?", workflowID)
	if userID != "" {
		query = query.Where("user_id = ?", userID)
	}
	if err := query.Order("started_at DESC").Find(&executions).Error; err != nil {
		return nil, fmt.Errorf("failed to list executions for workflow '%s': %w", workflowID, err)
	}
	return executions, nil
}

// ListExecutionsByUser retrieves all executions for a given user, ordered by most recent first.
func (m *Manager) ListExecutionsByUser(ctx context.Context, userID string) ([]*models.Execution, error) {
	var executions []*models.Execution
	if err := m.db.WithContext(ctx).Where("user_id = ?", userID).Order("started_at DESC").Find(&executions).Error; err != nil {
		return nil, fmt.Errorf("failed to list executions for user '%s': %w", userID, err)
	}
	return executions, nil
}

// GetUser retrieves a user by ID.
func (m *Manager) GetUser(ctx context.Context, userID uint) (*models.UserDB, error) {
	var user models.UserDB
	if err := m.db.WithContext(ctx).First(&user, userID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, fmt.Errorf("user not found")
		}
		return nil, err
	}
	return &user, nil
}

// GetUserByUsername retrieves a user by username.
func (m *Manager) GetUserByUsername(ctx context.Context, username string) (*models.UserDB, error) {
	var user models.UserDB
	if err := m.db.WithContext(ctx).Where("username = ?", username).First(&user).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, fmt.Errorf("user not found")
		}
		return nil, err
	}
	return &user, nil
}

// CreateUser creates a new user.
func (m *Manager) CreateUser(ctx context.Context, user *models.UserDB) error {
	if err := m.db.WithContext(ctx).Create(user).Error; err != nil {
		return fmt.Errorf("failed to create user: %w", err)
	}
	return nil
}

// UpsertDependencies saves or updates the given pip packages in the database.
// New packages are inserted with InstallStatus="pending"; existing ones preserve their
// current status (resetting to pending so the caller re-triggers install).
func (m *Manager) UpsertDependencies(ctx context.Context, packages []models.PipPackage) error {
	return m.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		for _, pkg := range packages {
			var existing models.DependencyDB
			err := tx.Where("name = ?", pkg.Name).First(&existing).Error
			if errors.Is(err, gorm.ErrRecordNotFound) {
				// New dependency — insert with pending status
				dep := models.DependencyDB{
					Name:          pkg.Name,
					Version:       pkg.Version,
					Source:        pkg.Source,
					Username:      pkg.Username,
					Password:      pkg.Password,
					InstallStatus: models.InstallStatusPending,
					InstallError:  "",
				}
				if err := tx.Create(&dep).Error; err != nil {
					return fmt.Errorf("failed to create dependency '%s': %w", pkg.Name, err)
				}
			} else if err != nil {
				return fmt.Errorf("failed to look up dependency '%s': %w", pkg.Name, err)
			} else {
				// Existing — update fields and reset to pending so install is re-triggered
				updates := map[string]interface{}{
					"version":        pkg.Version,
					"source":         pkg.Source,
					"username":       pkg.Username,
					"password":       pkg.Password,
					"install_status": models.InstallStatusPending,
					"install_error":  "",
				}
				if err := tx.Model(&existing).Updates(updates).Error; err != nil {
					return fmt.Errorf("failed to update dependency '%s': %w", pkg.Name, err)
				}
			}
		}
		return nil
	})
}

// UpdateDependencyStatus updates the install_status and install_error fields for a package.
func (m *Manager) UpdateDependencyStatus(ctx context.Context, name, status, installError string) error {
	result := m.db.WithContext(ctx).Model(&models.DependencyDB{}).
		Where("name = ?", name).
		Updates(map[string]interface{}{
			"install_status": status,
			"install_error":  installError,
		})
	if result.Error != nil {
		return fmt.Errorf("failed to update status for dependency '%s': %w", name, result.Error)
	}
	return nil
}

// GetDependencies retrieves all stored pip packages from the database, including install status.
func (m *Manager) GetDependencies(ctx context.Context) ([]models.PipPackage, error) {
	var deps []models.DependencyDB
	if err := m.db.WithContext(ctx).Find(&deps).Error; err != nil {
		return nil, fmt.Errorf("failed to get dependencies: %w", err)
	}

	packages := make([]models.PipPackage, 0, len(deps))
	for _, dep := range deps {
		packages = append(packages, models.PipPackage{
			Name:          dep.Name,
			Version:       dep.Version,
			Source:        dep.Source,
			InstallStatus: dep.InstallStatus,
			InstallError:  dep.InstallError,
		})
	}
	return packages, nil
}

// GetPendingOrFailedDependencies retrieves all packages that need installation.
func (m *Manager) GetPendingOrFailedDependencies(ctx context.Context) ([]models.PipPackage, error) {
	var deps []models.DependencyDB
	if err := m.db.WithContext(ctx).
		Where("install_status IN ?", []string{models.InstallStatusPending, models.InstallStatusFailed}).
		Find(&deps).Error; err != nil {
		return nil, fmt.Errorf("failed to get pending/failed dependencies: %w", err)
	}

	packages := make([]models.PipPackage, 0, len(deps))
	for _, dep := range deps {
		packages = append(packages, models.PipPackage{
			Name:          dep.Name,
			Version:       dep.Version,
			Source:        dep.Source,
			InstallStatus: dep.InstallStatus,
			InstallError:  dep.InstallError,
		})
	}
	return packages, nil
}

// Close closes the database connection.
func (m *Manager) Close() error {
	sqlDB, err := m.db.DB()
	if err != nil {
		return fmt.Errorf("failed to get sql.DB: %w", err)
	}
	return sqlDB.Close()
}

// --- Helper Functions ---

func (m *Manager) apiDefinitionToDBModels(apiDef *models.WorkflowDefinition) (*models.Workflow, []models.Node, error) {
	workflow := &models.Workflow{
		ID:          apiDef.WorkflowID,
		Name:        apiDef.Name,
		Description: apiDef.Description,
		UserID:      apiDef.UserID,
	}

	nodes := make([]models.Node, 0, len(apiDef.Nodes))

	// Build prev nodes map
	prevNodesMap := make(map[string][]string)
	for _, nodeDef := range apiDef.Nodes {
		for _, nextID := range nodeDef.NextNodes {
			prevNodesMap[nextID] = append(prevNodesMap[nextID], nodeDef.NodeID)
		}
	}

	for _, nodeDef := range apiDef.Nodes {
		node := models.Node{
			NodeID:       nodeDef.NodeID,
			WorkflowID:   apiDef.WorkflowID,
			NodeType:     nodeDef.NodeType,
			FunctionName: nodeDef.FunctionName,
			PythonCode:   nodeDef.PythonCode,
			PositionX:    nodeDef.PositionX,
			PositionY:    nodeDef.PositionY,
			ResourceTier: nodeDef.ResourceTier,
		}

		// Convert maps to JSON fields
		if nodeDef.Config != nil {
			node.Config = models.JSON(nodeDef.Config)
		}
		if nodeDef.InputSchema != nil {
			node.InputSchema = models.JSON(nodeDef.InputSchema)
		}
		if nodeDef.OutputSchema != nil {
			node.OutputSchema = models.JSON(nodeDef.OutputSchema)
		}
		if nodeDef.Inputs != nil {
			node.Inputs = models.JSON(nodeDef.Inputs)
		}
		if nodeDef.Connections != nil {
			connMap := make(map[string]interface{})
			for k, v := range nodeDef.Connections {
				connMap[k] = v
			}
			node.Connections = models.JSON(connMap)
		}

		// Set next/prev nodes
		if err := node.SetNextNodes(nodeDef.NextNodes); err != nil {
			return nil, nil, fmt.Errorf("failed to set next nodes for '%s': %w", nodeDef.NodeID, err)
		}
		if err := node.SetPrevNodes(prevNodesMap[nodeDef.NodeID]); err != nil {
			return nil, nil, fmt.Errorf("failed to set prev nodes for '%s': %w", nodeDef.NodeID, err)
		}
		if len(nodeDef.Dependencies) > 0 {
			dependencies, err := json.Marshal(nodeDef.Dependencies)
			if err != nil {
				return nil, nil, fmt.Errorf("failed to marshal dependencies for '%s': %w", nodeDef.NodeID, err)
			}
			node.Dependencies = dependencies
		}

		nodes = append(nodes, node)
	}

	return workflow, nodes, nil
}

func (m *Manager) dbWorkflowToAPIDefinition(wf *models.Workflow) (*models.WorkflowDefinition, error) {
	apiDef := &models.WorkflowDefinition{
		WorkflowID:  wf.ID,
		Name:        wf.Name,
		Description: wf.Description,
		UserID:      wf.UserID,
		Nodes:       make([]models.NodeDefinition, 0, len(wf.Nodes)),
	}

	for _, node := range wf.Nodes {
		nextNodes, err := node.GetNextNodes()
		if err != nil {
			return nil, fmt.Errorf("failed to get next nodes for '%s': %w", node.NodeID, err)
		}

		// Convert connections JSON to map[string]string
		connections := make(map[string]string)
		for k, v := range node.Connections {
			if s, ok := v.(string); ok {
				connections[k] = s
			}
		}

		nodeDef := models.NodeDefinition{
			NodeID:       node.NodeID,
			NodeType:     node.NodeType,
			FunctionName: node.FunctionName,
			PythonCode:   node.PythonCode,
			Config:       node.Config,
			InputSchema:  node.InputSchema,
			OutputSchema: node.OutputSchema,
			Inputs:       node.Inputs,
			Connections:  connections,
			NextNodes:    nextNodes,
			PositionX:    node.PositionX,
			PositionY:    node.PositionY,
			ResourceTier: node.ResourceTier,
		}
		if len(node.Dependencies) > 0 {
			if err := json.Unmarshal(node.Dependencies, &nodeDef.Dependencies); err != nil {
				return nil, fmt.Errorf("failed to unmarshal dependencies for '%s': %w", node.NodeID, err)
			}
		}

		apiDef.Nodes = append(apiDef.Nodes, nodeDef)
	}

	return apiDef, nil
}
