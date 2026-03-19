import type { WorkflowDefinition } from '@/types/api';

// LLM Chat Types

export type LLMEventType =
  | 'thinking'
  | 'thinking_delta'
  | 'answer_delta'
  | 'tool_call'
  | 'tool_result'
  | 'code_gen_start'
  | 'code_gen_result'
  | 'code_gen_retry'
  | 'final_answer'
  | 'ask_user'
  | 'error'
  | 'done';

export interface LLMEvent {
  type: LLMEventType;
  content: unknown;
}

export interface AskUserPayload {
  question: string;
  options?: string[];
  context?: string;
  session_id?: string;
}

export type LLMThreadMode = 'orchestrator' | 'composer';
export type LLMThreadStatus = 'active' | 'archived';

export interface ThinkingEvent extends LLMEvent {
  type: 'thinking';
  content: string;
}

export interface ThinkingDeltaEvent extends LLMEvent {
  type: 'thinking_delta';
  content: string;
}

export interface AnswerDeltaEvent extends LLMEvent {
  type: 'answer_delta';
  content: string;
}

export interface ToolCallEvent extends LLMEvent {
  type: 'tool_call';
  content: {
    id: string;
    tool: string;
    arguments: Record<string, unknown>;
  };
}

export interface ToolResultEvent extends LLMEvent {
  type: 'tool_result';
  content: {
    tool_call_id: string;
    output: unknown;
    error?: string;
    metadata?: ToolResultMetadata;
  };
}

export interface ToolResultMetadata {
  tool: string;
  status: string;
  success: boolean;
  elapsed_ms?: number;
  node_type?: string;
  node_id?: string;
  instance_id?: string;
  workflow_id?: string;
  flow_kind?: string;
  attempt?: number;
  max_attempts?: number;
}

export type WorkflowDraftSourceType =
  | 'saved_workflow'
  | 'library_workflow'
  | 'library_node'
  | 'built_in'
  | 'generated_python';

export interface WorkflowDraftNodeProvenance {
  node_id: string;
  source_type: WorkflowDraftSourceType;
  source_id?: string;
  source_name?: string;
  notes?: string;
}

export interface WorkflowDraftValidation {
  valid: boolean;
  start_nodes?: string[];
  node_count: number;
  flow_edge_count: number;
  input_connection_count: number;
  errors?: string[];
}

export interface WorkflowDraftArtifact {
  artifact_type: 'workflow_draft';
  draft_id: string;
  title: string;
  description?: string;
  intent_summary?: string;
  definition: WorkflowDefinition;
  node_provenance: WorkflowDraftNodeProvenance[];
  validation: WorkflowDraftValidation;
}

export interface CodeGenStartEvent extends LLMEvent {
  type: 'code_gen_start';
  content: {
    tool_call_id: string;
    attempt: number;
    max_attempts: number;
    prior_error_summary?: string;
    retry_in_progress?: boolean;
  };
}

export interface CodeGenResultEvent extends LLMEvent {
  type: 'code_gen_result';
  content: {
    tool_call_id: string;
    attempt: number;
    max_attempts: number;
    success: boolean;
    error_summary?: string;
    validation_success?: boolean;
    execution_success?: boolean;
  };
}

export interface CodeGenRetryEvent extends LLMEvent {
  type: 'code_gen_retry';
  content: {
    tool_call_id: string;
    attempt: number;
    max_attempts: number;
    prior_error_summary: string;
  };
}

export interface FinalAnswerEvent extends LLMEvent {
  type: 'final_answer';
  content: string;
}

export interface AskUserEvent extends LLMEvent {
  type: 'ask_user';
  content: AskUserPayload;
}

export interface ErrorEvent extends LLMEvent {
  type: 'error';
  content: string;
}

// Chat message model for the UI
export type ChatMessageRole = 'user' | 'assistant';

export interface ReplayChatMessage {
  role: ChatMessageRole;
  content: string;
}

export interface ChatMessage {
  id: string;
  role: ChatMessageRole;
  content: string;
  timestamp: Date;
  events?: LLMEvent[];  // Raw events for assistant messages (tool calls, etc.)
  isStreaming?: boolean;
}

export interface PersistedThreadMessageMetadata {
  events?: LLMEvent[];
  memory_summary?: string;
}

export interface LLMThreadMessage {
  id: string;
  thread_id: string;
  role: ChatMessageRole;
  content: string;
  metadata?: PersistedThreadMessageMetadata | null;
  created_at: string;
}

export interface LLMThread {
  id: string;
  user_id: string;
  mode: LLMThreadMode;
  title: string;
  status: LLMThreadStatus;
  created_at: string;
  updated_at: string;
}

export interface LLMThreadDetail extends LLMThread {
  messages: LLMThreadMessage[];
}
