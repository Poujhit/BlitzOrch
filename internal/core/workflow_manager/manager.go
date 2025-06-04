package workflow_manager

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"BlitzOrch/internal/core/types"
	"BlitzOrch/internal/logging"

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
	if err := m.db.WithContext(ctx).AutoMigrate(&types.WorkflowMetadataDB{}, &types.TaskDB{}, &types.UserDB{}); err != nil {
		return nil, fmt.Errorf("failed to auto-migrate tables: %w", err)
	}
	logging.LogInfo("SQLite tables (workflow_metadata, tasks, users) initialized or already exist at ./workflows.db.")

	return m, nil
}

func (m *Manager) convertApiDefinitionToModels(apiDef *types.WorkflowDefinition) (*types.WorkflowMetadataDB, []types.TaskDB, error) {
	var err error
	workflowMetaDB := &types.WorkflowMetadataDB{
		ID:          apiDef.WorkflowID,
		Name:        apiDef.Name,
		Description: apiDef.Description,
		UserID:      apiDef.UserID,
	}
	if apiDef.GlobalPipPackages != nil {
		workflowMetaDB.GlobalPipPackagesByteArray, err = json.Marshal(apiDef.GlobalPipPackages)
		if err != nil {
			return nil, nil, fmt.Errorf("failed to marshal GlobalPipPackages: %w", err)
		}
	}
	tasksDB := make([]types.TaskDB, 0, len(apiDef.Tasks))
	for _, taskDef := range apiDef.Tasks {
		taskDB := types.TaskDB{
			TaskID:       taskDef.TaskID,
			WorkflowID:   apiDef.WorkflowID,
			Type:         taskDef.Type,
			FunctionName: taskDef.FunctionName,
		}
		if taskDef.Type == "python" && taskDef.PythonCode != "" {
			cs, compErr := types.NewCompressedString(taskDef.PythonCode)
			if compErr != nil {
				return nil, nil, fmt.Errorf("failed to compress python_code for task '%s': %w", taskDef.TaskID, compErr)
			}
			taskDB.PythonCode = *cs
		} else {
			taskDB.PythonCode = types.CompressedString{} // Ensure it's not nil for DB if no code
		}
		if taskDef.InitialInputs != nil {
			taskDB.InitialInputs, err = json.Marshal(taskDef.InitialInputs)
			if err != nil {
				return nil, nil, fmt.Errorf("failed to marshal InitialInputs for task '%s': %w", taskDef.TaskID, err)
			}
		}
		if taskDef.DataDependencies != nil {
			taskDB.DataDependencies, err = json.Marshal(taskDef.DataDependencies)
			if err != nil {
				return nil, nil, fmt.Errorf("failed to marshal DataDependencies for task '%s': %w", taskDef.TaskID, err)
			}
		}
		if taskDef.NextTasks != nil {
			taskDB.NextTasks, err = json.Marshal(taskDef.NextTasks)
			if err != nil {
				return nil, nil, fmt.Errorf("failed to marshal NextTasks for task '%s': %w", taskDef.TaskID, err)
			}
		}
		tasksDB = append(tasksDB, taskDB)
	}
	return workflowMetaDB, tasksDB, nil
}

func (m *Manager) convertModelsToInternalWorkflow(workflowMetaDB *types.WorkflowMetadataDB, tasksDB []types.TaskDB) (*types.Workflow, error) {
	internalWorkflow := &types.Workflow{
		ID:          workflowMetaDB.ID,
		Name:        workflowMetaDB.Name,
		Description: workflowMetaDB.Description,
		UserID:      workflowMetaDB.UserID,
		Tasks:       make(map[string]*types.Task),
		StartTasks:  []string{},
	}
	if len(workflowMetaDB.GlobalPipPackagesByteArray) > 0 {
		if err := json.Unmarshal(workflowMetaDB.GlobalPipPackagesByteArray, &internalWorkflow.GlobalPipPackages); err != nil {
			return nil, fmt.Errorf("failed to unmarshal GlobalPipPackages for workflow '%s': %w", workflowMetaDB.ID, err)
		}
	}
	incomingDependencies := make(map[string]int)
	for _, taskDB := range tasksDB {
		internalTask := &types.Task{
			ID:           taskDB.TaskID,
			Type:         taskDB.Type,
			FunctionName: taskDB.FunctionName,
			PythonCode:   taskDB.PythonCode,
			PrevTasks:    []string{},
		}
		if len(taskDB.InitialInputs) > 0 {
			if err := json.Unmarshal(taskDB.InitialInputs, &internalTask.InitialInputs); err != nil {
				return nil, fmt.Errorf("failed to unmarshal InitialInputs for task '%s': %w", taskDB.TaskID, err)
			}
		}
		if len(taskDB.DataDependencies) > 0 {
			if err := json.Unmarshal(taskDB.DataDependencies, &internalTask.DataDependencies); err != nil {
				return nil, fmt.Errorf("failed to unmarshal DataDependencies for task '%s': %w", taskDB.TaskID, err)
			}
		}
		if len(taskDB.NextTasks) > 0 {
			if err := json.Unmarshal(taskDB.NextTasks, &internalTask.NextTasks); err != nil {
				return nil, fmt.Errorf("failed to unmarshal NextTasks for task '%s': %w", taskDB.TaskID, err)
			}
		}
		internalWorkflow.Tasks[internalTask.ID] = internalTask
		incomingDependencies[internalTask.ID] = 0 // Initialize for StartTasks calculation
	}

	// Populate PrevTasks and calculate StartTasks
	for _, task := range internalWorkflow.Tasks {
		for _, nextTaskID := range task.NextTasks {
			if nextTask, ok := internalWorkflow.Tasks[nextTaskID]; ok {
				nextTask.PrevTasks = append(nextTask.PrevTasks, task.ID)
				incomingDependencies[nextTaskID]++
			} else {
				return nil, fmt.Errorf("task '%s' in workflow '%s' references non-existent next_task '%s' during internal conversion", task.ID, internalWorkflow.ID, nextTaskID)
			}
		}
	}
	for taskID, count := range incomingDependencies {
		if count == 0 {
			internalWorkflow.StartTasks = append(internalWorkflow.StartTasks, taskID)
		}
	}
	return internalWorkflow, nil
}

func (m *Manager) convertInternalToAPIDefinition(internalWF *types.Workflow) (*types.WorkflowDefinition, error) {
	apiDef := &types.WorkflowDefinition{
		WorkflowID:        internalWF.ID,
		Name:              internalWF.Name,
		Description:       internalWF.Description,
		UserID:            internalWF.UserID,
		GlobalPipPackages: internalWF.GlobalPipPackages,
		Tasks:             make([]types.TaskDefinition, 0, len(internalWF.Tasks)),
	}

	// Iterate over the map of tasks in a consistent order if possible (e.g., by TaskID)
	// though map iteration order is not guaranteed in Go. For API stability, sorting might be good.
	// For now, direct iteration is used.
	for _, internalTask := range internalWF.Tasks {
		apiTask := types.TaskDefinition{
			TaskID:           internalTask.ID,
			Type:             internalTask.Type,
			FunctionName:     internalTask.FunctionName,
			InitialInputs:    internalTask.InitialInputs,
			DataDependencies: internalTask.DataDependencies,
			NextTasks:        internalTask.NextTasks,
		}
		if internalTask.Type == "python" && !internalTask.PythonCode.IsEmpty() {
			pyCode, err := internalTask.PythonCode.String()
			if err != nil {
				return nil, fmt.Errorf("failed to decompress python_code for task '%s' in workflow '%s': %w", internalTask.ID, internalWF.ID, err)
			}
			apiTask.PythonCode = pyCode
		} else {
			apiTask.PythonCode = ""
		}
		apiDef.Tasks = append(apiDef.Tasks, apiTask)
	}
	return apiDef, nil
}

// CreateWorkflow takes an API WorkflowDefinition, validates it,
// converts it to internal types, and stores it persistently across new tables.
func (m *Manager) CreateWorkflow(ctx context.Context, apiDef *types.WorkflowDefinition) (*types.Workflow, error) {
	for _, taskDef := range apiDef.Tasks {
		if taskDef.Type == "python" && taskDef.PythonCode == "" {
			return nil, fmt.Errorf("task '%s' of type 'python' is missing 'python_code' in the definition", taskDef.TaskID)
		}
		if taskDef.FunctionName == "" {
			return nil, fmt.Errorf("task '%s' is missing a 'function_name'", taskDef.TaskID)
		}
	}

	// 2. Check for existing workflow metadata
	var existingMeta types.WorkflowMetadataDB
	if err := m.db.WithContext(ctx).First(&existingMeta, "id = ?", apiDef.WorkflowID).Error; err == nil {
		return nil, fmt.Errorf("workflow with ID '%s' already exists", apiDef.WorkflowID)
	} else if !errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, fmt.Errorf("failed to check for existing workflow '%s': %w", apiDef.WorkflowID, err)
	}

	// 3. Convert API definition to DB models
	workflowMetaDB, tasksDB, err := m.convertApiDefinitionToModels(apiDef)
	if err != nil {
		return nil, fmt.Errorf("failed to convert API definition to DB models for workflow '%s': %w", apiDef.WorkflowID, err)
	}

	// 4. Convert DB models to in-memory Workflow for validation
	// This step is crucial as ValidateDAG operates on the fully connected in-memory Workflow struct.
	internalWorkflow, err := m.convertModelsToInternalWorkflow(workflowMetaDB, tasksDB)
	if err != nil {
		return nil, fmt.Errorf("failed to convert DB models to internal workflow for validation '%s': %w", apiDef.WorkflowID, err)
	}

	// 5. Validate the internal workflow (DAG, dependencies, etc.)
	if err := internalWorkflow.ValidateDAG(); err != nil {
		return nil, fmt.Errorf("workflow definition validation failed for '%s': %w", apiDef.WorkflowID, err)
	}

	// 6. Store in database within a transaction
	err = m.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(workflowMetaDB).Error; err != nil {
			return fmt.Errorf("failed to save workflow metadata for '%s': %w", workflowMetaDB.ID, err)
		}
		if len(tasksDB) > 0 {
			if err := tx.Create(&tasksDB).Error; err != nil {
				return fmt.Errorf("failed to save tasks for workflow '%s': %w", workflowMetaDB.ID, err)
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	logging.LogInfo("Workflow '%s' and its tasks created and stored persistently.", internalWorkflow.ID)
	return internalWorkflow, nil // Return the validated in-memory representation
}

// GetWorkflow retrieves a workflow definition by its ID from the database
// and returns it as an API-ready WorkflowDefinition.
func (m *Manager) GetWorkflow(ctx context.Context, workflowID string) (*types.WorkflowDefinition, error) {
	var workflowMetaDB types.WorkflowMetadataDB
	if err := m.db.WithContext(ctx).Preload("Tasks").First(&workflowMetaDB, "id = ?", workflowID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, fmt.Errorf("workflow with ID '%s' not found in database", workflowID)
		}
		return nil, fmt.Errorf("failed to retrieve workflow metadata for '%s' from database: %w", workflowID, err)
	}

	// First, convert DB models to the internal, fully-structured Workflow type
	internalWorkflow, err := m.convertModelsToInternalWorkflow(&workflowMetaDB, workflowMetaDB.Tasks)
	if err != nil {
		return nil, fmt.Errorf("failed to convert DB models to internal workflow for '%s': %w", workflowID, err)
	}

	// Then, convert the internal Workflow to the API-facing WorkflowDefinition
	apiDefinition, err := m.convertInternalToAPIDefinition(internalWorkflow)
	if err != nil {
		return nil, fmt.Errorf("failed to convert internal workflow to API definition for '%s': %w", workflowID, err)
	}

	logging.LogInfo("Workflow '%s' retrieved and prepared for API response.", workflowID)
	return apiDefinition, nil
}

// ListWorkflows retrieves all workflow definitions for a specific user from the database
// and returns them as API-ready WorkflowDefinitions.
func (m *Manager) ListWorkflows(ctx context.Context, userID string) ([]*types.WorkflowDefinition, error) {
	var workflowsMetaDB []types.WorkflowMetadataDB
	if err := m.db.WithContext(ctx).Preload("Tasks").Where("user_id = ?", userID).Find(&workflowsMetaDB).Error; err != nil {
		return nil, fmt.Errorf("failed to retrieve workflows for user '%s' from database: %w", userID, err)
	}

	apiDefinitions := make([]*types.WorkflowDefinition, 0, len(workflowsMetaDB))

	for _, workflowMetaDB := range workflowsMetaDB {
		// First, convert DB models to the internal, fully-structured Workflow type
		internalWorkflow, err := m.convertModelsToInternalWorkflow(&workflowMetaDB, workflowMetaDB.Tasks)
		if err != nil {
			logging.LogError("Failed to convert DB models to internal workflow for '%s': %v", workflowMetaDB.ID, err)
			continue // Skip this workflow and continue with others
		}

		// Then, convert the internal Workflow to the API-facing WorkflowDefinition
		apiDefinition, err := m.convertInternalToAPIDefinition(internalWorkflow)
		if err != nil {
			logging.LogError("Failed to convert internal workflow to API definition for '%s': %v", workflowMetaDB.ID, err)
			continue // Skip this workflow and continue with others
		}

		apiDefinitions = append(apiDefinitions, apiDefinition)
	}

	logging.LogInfo("Retrieved %d workflows for user '%s'.", len(apiDefinitions), userID)
	return apiDefinitions, nil
}

// GetInternalWorkflowWithCompressedCode retrieves a workflow from the database
// and returns it as an internal Workflow struct with compressed Python code (direct output of convertModelsToInternalWorkflow).
func (m *Manager) GetInternalWorkflowWithCompressedCode(ctx context.Context, workflowID string) (*types.Workflow, error) {
	var workflowMetaDB types.WorkflowMetadataDB
	if err := m.db.WithContext(ctx).Preload("Tasks").First(&workflowMetaDB, "id = ?", workflowID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, fmt.Errorf("workflow with ID '%s' not found in database", workflowID)
		}
		return nil, fmt.Errorf("failed to retrieve workflow metadata for '%s' from database: %w", workflowID, err)
	}

	// Convert DB models to the internal, fully-structured Workflow type with compressed code
	internalWorkflow, err := m.convertModelsToInternalWorkflow(&workflowMetaDB, workflowMetaDB.Tasks)
	if err != nil {
		return nil, fmt.Errorf("failed to convert DB models to internal workflow for '%s': %w", workflowID, err)
	}

	logging.LogInfo("Internal workflow '%s' with compressed code retrieved from database.", workflowID)
	return internalWorkflow, nil
}

// GetTaskCode retrieves the Python code for a specific task within a workflow.
func (m *Manager) GetTaskCode(ctx context.Context, workflowID, taskIDInWorkflow string) (string, error) {
	var taskDB types.TaskDB
	if err := m.db.WithContext(ctx).Where("workflow_id = ? AND task_id = ?", workflowID, taskIDInWorkflow).First(&taskDB).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return "", fmt.Errorf("task '%s' not found in workflow '%s'", taskIDInWorkflow, workflowID)
		}
		return "", fmt.Errorf("failed to retrieve task '%s' for workflow '%s': %w", taskIDInWorkflow, workflowID, err)
	}

	if taskDB.Type != "python" {
		return "", fmt.Errorf("task '%s' in workflow '%s' is of type '%s', not 'python'", taskIDInWorkflow, workflowID, taskDB.Type)
	}

	if taskDB.PythonCode.IsEmpty() {
		return "", fmt.Errorf("task '%s' in workflow '%s' has no python_code content", taskIDInWorkflow, workflowID)
	}

	code, err := taskDB.PythonCode.String()
	if err != nil {
		return "", fmt.Errorf("failed to decompress python_code for task '%s' in workflow '%s': %w", taskIDInWorkflow, workflowID, err)
	}
	return code, nil
}

// Close closes the GORM database connection.
func (m *Manager) Close() error {
	sqlDB, err := m.db.DB()
	if err != nil {
		return fmt.Errorf("failed to get underlying sql.DB from GORM: %w", err)
	}
	return sqlDB.Close()
}

// UpdateWorkflow updates an existing workflow definition in the database
func (m *Manager) UpdateWorkflow(ctx context.Context, workflowDef *types.WorkflowDefinition) (*types.Workflow, error) {
	if workflowDef.WorkflowID == "" {
		return nil, fmt.Errorf("workflow ID cannot be empty")
	}

	// First, check if the workflow exists
	var existingWorkflowMetaDB types.WorkflowMetadataDB
	if err := m.db.WithContext(ctx).First(&existingWorkflowMetaDB, "id = ?", workflowDef.WorkflowID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, fmt.Errorf("workflow with ID '%s' not found", workflowDef.WorkflowID)
		}
		return nil, fmt.Errorf("failed to check if workflow '%s' exists: %w", workflowDef.WorkflowID, err)
	}

	// Validate that python tasks have code
	for _, taskDef := range workflowDef.Tasks {
		if taskDef.Type == "python" && taskDef.PythonCode == "" {
			return nil, fmt.Errorf("task '%s' of type 'python' is missing 'python_code' in the definition", taskDef.TaskID)
		}
		if taskDef.FunctionName == "" {
			return nil, fmt.Errorf("task '%s' is missing a 'function_name'", taskDef.TaskID)
		}
	}

	// Convert API definition to database models
	workflowMetaDB, tasksDB, err := m.convertApiDefinitionToModels(workflowDef)
	if err != nil {
		return nil, fmt.Errorf("failed to convert API definition to DB models for '%s': %w", workflowDef.WorkflowID, err)
	}

	// Convert DB models to internal workflow for validation
	internalWorkflow, err := m.convertModelsToInternalWorkflow(workflowMetaDB, tasksDB)
	if err != nil {
		return nil, fmt.Errorf("failed to convert DB models to internal workflow for validation '%s': %w", workflowDef.WorkflowID, err)
	}

	// Validate the workflow structure
	if err := internalWorkflow.ValidateDAG(); err != nil {
		return nil, fmt.Errorf("workflow validation failed for '%s': %w", workflowDef.WorkflowID, err)
	}

	// Update in database transaction
	err = m.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		// Update workflow metadata
		if err := tx.Model(&existingWorkflowMetaDB).Updates(workflowMetaDB).Error; err != nil {
			return fmt.Errorf("failed to update workflow metadata for '%s': %w", workflowMetaDB.ID, err)
		}

		// Delete existing tasks
		if err := tx.Where("workflow_id = ?", workflowDef.WorkflowID).Delete(&types.TaskDB{}).Error; err != nil {
			return fmt.Errorf("failed to delete existing tasks for workflow '%s': %w", workflowDef.WorkflowID, err)
		}

		// Create new tasks
		if len(tasksDB) > 0 {
			if err := tx.Create(&tasksDB).Error; err != nil {
				return fmt.Errorf("failed to create updated tasks for workflow '%s': %w", workflowMetaDB.ID, err)
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	logging.LogInfo("Workflow '%s' and its tasks updated successfully.", internalWorkflow.ID)
	return internalWorkflow, nil
}

// DeleteWorkflow removes a workflow definition from the database
func (m *Manager) DeleteWorkflow(ctx context.Context, workflowID string) error {
	if workflowID == "" {
		return fmt.Errorf("workflow ID cannot be empty")
	}

	// Check if the workflow exists
	var workflowMetaDB types.WorkflowMetadataDB
	if err := m.db.WithContext(ctx).First(&workflowMetaDB, "id = ?", workflowID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return fmt.Errorf("workflow with ID '%s' not found", workflowID)
		}
		return fmt.Errorf("failed to check if workflow '%s' exists: %w", workflowID, err)
	}

	// Delete in transaction (tasks first due to foreign key constraint)
	err := m.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		// Delete all tasks for this workflow
		if err := tx.Where("workflow_id = ?", workflowID).Delete(&types.TaskDB{}).Error; err != nil {
			return fmt.Errorf("failed to delete tasks for workflow '%s': %w", workflowID, err)
		}

		// Delete the workflow metadata
		if err := tx.Delete(&workflowMetaDB).Error; err != nil {
			return fmt.Errorf("failed to delete workflow metadata for '%s': %w", workflowID, err)
		}
		return nil
	})
	if err != nil {
		return err
	}

	logging.LogInfo("Workflow '%s' and all its tasks deleted successfully.", workflowID)
	return nil
}
