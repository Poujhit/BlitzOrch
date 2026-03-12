// LLM Chat Types

export type LLMEventType =
  | 'thinking'
  | 'thinking_delta'
  | 'answer_delta'
  | 'tool_call'
  | 'tool_result'
  | 'final_answer'
  | 'ask_user'
  | 'error'
  | 'done';

export interface LLMEvent {
  type: LLMEventType;
  content: unknown;
}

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
}

export interface FinalAnswerEvent extends LLMEvent {
  type: 'final_answer';
  content: string;
}

export interface AskUserEvent extends LLMEvent {
  type: 'ask_user';
  content: {
    question: string;
    options?: string[];
    context?: string;
  };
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
