// API Types based on the BlitzOrch orchestrator

// User and Auth Types
export interface User {
  id: number;
  username: string;
  email: string;
  created_at: string;
  updated_at: string;
}

export interface RegisterRequest {
  username: string;
  email: string;
  password: string;
}

export interface LoginRequest {
  username: string;
  password: string;
}

export interface AuthResponse {
  success: boolean;
  message: string;
  token?: string;
  user?: User;
}

// Package and Dependency Types
export interface PipPackage {
  name: string;
  version?: string;
  source?: string;
  username?: string;
  password?: string;
  install_status?: 'pending' | 'installed' | 'failed';
  install_error?: string;
}

// Workflow Types
export interface NodeDefinition {
  node_id: string;
  node_type: string;
  function_name?: string;
  python_code?: string;
  config?: Record<string, any>;
  input_schema?: Record<string, any>;
  output_schema?: Record<string, any>;
  inputs?: Record<string, any>;
  test_inputs?: Record<string, any>;
  connections?: Record<string, string>;
  next_nodes?: string[];
  resource_tier?: string;
  dependencies?: string[];
  position_x: number;
  position_y: number;
}

// Legacy alias for backwards compatibility with task-based workflows
export type TaskDefinition = NodeDefinition & {
  task_id?: string;
  type?: string;
  initial_inputs?: Record<string, any>;
  data_dependencies?: Record<string, string>;
  next_tasks?: string[];
};

export interface WorkflowDefinition {
  workflow_id: string;
  name: string;
  description: string;
  global_pip_packages?: PipPackage[];
  nodes: NodeDefinition[];
  // Legacy alias for backwards compatibility
  tasks?: TaskDefinition[];
  user_id?: string;
  created_at?: string;
  updated_at?: string;
}

export interface CreateWorkflowRequest {
  definition: WorkflowDefinition;
}

export interface CreateWorkflowResponse {
  workflow_id: string;
  success: boolean;
  message: string;
}

// Workflow Execution Types
export interface TriggerWorkflowRequest {
  initial_context?: Record<string, any>;
  invocation_mode?: 'sync' | 'async';
  callback_url?: string;
}

// Phase 1.8: Async trigger response
export interface AsyncTriggerResponse {
  instance_id: string;
  workflow_id: string;
  status: string;
  message: string;
}

// Phase 1.8: SSE event from /instances/{id}/stream
export interface SSENodeEvent {
  type: 'node_status' | 'workflow_complete' | 'workflow_failed';
  instance_id: string;
  workflow_id?: string;
  node_id?: string;
  status: string;
  output?: Record<string, any>;
  error?: string;
  duration_ms?: number;
  timestamp: string;
}

export interface TaskStatus {
  status: string;
  message: string;
  outputs: Record<string, string>;
  start_time_unix: number;
  end_time_unix: number;
}

export interface ExecuteWorkflowResponse {
  instance_id: string;
  workflow_id: string;
  success: boolean;
  status: string;
  node_outputs: Record<string, any>;
  node_statuses: Record<string, TaskStatus>;
  error_message?: string;
  execution_time_ms: number;
}

export interface GetWorkflowStatusResponse {
  instance_id: string;
  workflow_id: string;
  current_status: string;
  task_statuses: Record<string, TaskStatus>;
  historical_log: string;
}

// Workflow Run (Execution History)
export interface WorkflowRun {
  id: number;
  instance_id: string;
  workflow_id: string;
  workflow_name: string;
  user_id: string;
  status: string;
  node_outputs?: Record<string, any>;
  node_statuses?: Record<string, any>;
  error_message?: string;
  duration_ms: number;
  started_at: string;
  completed_at: string;
}

// Reusable Library Asset Types
export type LibraryAssetType = 'node_template' | 'workflow_template';
export type LibraryAssetStatus = 'active' | 'archived';

export interface LibraryNodeTemplatePayload {
  node_type: string;
  function_name?: string;
  python_code?: string;
  config?: Record<string, unknown>;
  input_schema?: Record<string, unknown>;
  output_schema?: Record<string, unknown>;
  dependencies?: string[];
  resource_tier?: string;
  metadata?: Record<string, unknown>;
}

export interface LibraryWorkflowTemplatePayload {
  definition: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

export interface LibraryAssetSummary {
  id: string;
  user_id: string;
  name: string;
  description: string;
  asset_type: LibraryAssetType;
  status: LibraryAssetStatus;
  node_type?: string;
  workflow_node_count?: number;
  created_at: string;
  updated_at: string;
}

export interface LibraryAssetDetail extends LibraryAssetSummary {
  node_template?: LibraryNodeTemplatePayload;
  workflow_template?: LibraryWorkflowTemplatePayload;
}

export interface ListLibraryAssetsResponse {
  assets: LibraryAssetSummary[];
  count: number;
}

export interface CreateLibraryAssetRequest {
  asset_type: LibraryAssetType;
  name: string;
  description: string;
  status?: LibraryAssetStatus;
  node_template?: LibraryNodeTemplatePayload;
  workflow_template?: LibraryWorkflowTemplatePayload;
}

export interface UpdateLibraryAssetRequest {
  name?: string;
  description?: string;
  status?: LibraryAssetStatus;
  node_template?: LibraryNodeTemplatePayload;
  workflow_template?: LibraryWorkflowTemplatePayload;
}

export interface SaveWorkflowNodeToLibraryRequest {
  name: string;
  description: string;
  workflow_id?: string;
  workflow_name?: string;
  workflow_node: NodeDefinition;
}

// Dependency Management Types
export interface UpsertDependenciesRequest {
  dependencies: PipPackage[];
}

export interface UpsertDependenciesResponse {
  success: boolean;
  message: string;
  dependency_count: number;
  install_triggered: boolean;
}

export interface GetDependenciesResponse {
  dependencies: PipPackage[];
  count: number;
}

export interface RetriggerInstallResponse {
  success: boolean;
  message: string;
  triggered_packages?: string[];
  install_triggered: boolean;
}

// Health Check
export interface HealthResponse {
  status: string;
}

// Node Types API
export interface ConfigField {
  type: 'string' | 'number' | 'boolean' | 'select' | 'json';
  label: string;
  description?: string;
  required: boolean;
  default?: unknown;
  options?: string[];  // For "select" type
  // Legacy field name (some backends use 'title' instead of 'label')
  title?: string;
}

export interface NodeTypeInfo {
  type: string;
  name: string;
  description: string;
  category: string;
  icon: string;
  color: string;
  config_spec?: Record<string, ConfigField>;
  input_schema?: Record<string, unknown>;
  output_schema?: Record<string, unknown>;
}

export interface GetNodeTypesResponse {
  node_types: NodeTypeInfo[];
  count: number;
}

// Speedrun / Schema Discovery API
export interface SpeedrunRequest {
  node_type: string;
  python_code?: string;
  dependencies?: string[];
  config?: Record<string, unknown>;
  test_inputs: Record<string, unknown>;
}

export interface SpeedrunResponse {
  success: boolean;
  output?: unknown;
  inferred_schema?: Record<string, unknown>;
  execution_time_ms: number;
  error_message?: string;
}
