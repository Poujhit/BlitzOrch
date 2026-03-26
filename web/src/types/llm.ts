import type { WorkflowDefinition } from '@/types/api';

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
export type ChatMessageRole = 'user' | 'assistant';

export type WorkflowReuseSourceType =
  | 'saved_workflow'
  | 'library_workflow'
  | 'library_node'
  | 'built_in'
  | 'generated_python';

export interface ToolCallEvent extends LLMEvent {
  type: 'tool_call';
  content: {
    id: string;
    tool: string;
    arguments: Record<string, unknown>;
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
  reuse_source_type?: WorkflowReuseSourceType;
  reuse_source_id?: string;
  reuse_source_name?: string;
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

export interface WorkflowPreview {
  workflow_definition: WorkflowDefinition;
  intent_summary?: string;
  initial_context?: Record<string, unknown>;
  reuse_source_type?: WorkflowReuseSourceType;
  reuse_source_id?: string;
  reuse_source_name?: string;
  saved_workflow_id?: string;
  saved_at?: string;
  created_at: string;
}

export interface ComposerHandoff {
  source_thread_id: string;
  destination_thread_id?: string;
  title: string;
  intent_summary?: string;
  workflow_goal: string;
  constraints?: string[];
  relevant_outputs?: Record<string, unknown>;
  initial_context?: Record<string, unknown>;
  suggested_workflow_outline?: string;
  created_at: string;
}

export interface PersistedThreadMessageMetadata {
  events?: LLMEvent[];
  memory_summary?: string;
  preview?: WorkflowPreview | null;
  handoff?: ComposerHandoff | null;
}

export interface ReplayChatMessage {
  role: ChatMessageRole;
  content: string;
}

export interface ChatMessage {
  id: string;
  role: ChatMessageRole;
  content: string;
  timestamp: Date;
  events?: LLMEvent[];
  isStreaming?: boolean;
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
