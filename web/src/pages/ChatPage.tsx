import React, { useState, useRef, useEffect, useCallback, memo } from 'react';
import { useMutation, useQuery, useQueryClient } from 'react-query';
import { useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  Send,
  Bot,
  Loader2,
  ChevronDown,
  ChevronRight,
  Copy,
  Edit2,
  Check,
  Plus,
  AlertTriangle,
} from 'lucide-react';

import apiClient from '@/lib/api';
import type {
  AskUserPayload,
  ComposerHandoff,
  LLMEvent,
  LLMThreadMode,
  LLMThreadMessage,
  WorkflowPreview,
  ToolResultMetadata,
} from '@/types/llm';
import { AskUserCard } from '@/components/chat/AskUserCard';
import { ComposerHandoffCard } from '@/components/chat/ComposerHandoffCard';
import { ToolCallCard } from '@/components/chat/ToolCallCard';
import { WorkflowPreviewCard } from '@/components/chat/WorkflowPreviewCard';
import { StepIndicator, type StepIndicatorItem } from '@/components/chat/StepIndicator';
import { ConversationPane } from '@/components/chat-workspace/ConversationPane';
import { ContextPane } from '@/components/chat-workspace/ContextPane';


interface ChatMsg {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
  preview?: WorkflowPreview | null;
  handoff?: ComposerHandoff | null;
  startedAtMs?: number;
  elapsedMs?: number;
  events: LLMEvent[];
  isStreaming: boolean;
  thinkingContent: string;
}

interface AskUserSessionState {
  isSubmitting: boolean;
  error?: string;
  submittedAnswer?: string;
}

function createChatMessage(role: 'user' | 'assistant', content = '', isStreaming = false): ChatMsg {
  return {
    id: crypto.randomUUID(),
    role,
    content,
    timestamp: new Date(),
    preview: null,
    handoff: null,
    startedAtMs: isStreaming ? Date.now() : undefined,
    events: [],
    isStreaming,
    thinkingContent: '',
  };
}

function hydrateThreadMessages(messages: LLMThreadMessage[]): ChatMsg[] {
  return messages.map((message) => ({
    id: message.id,
    role: message.role,
    content: getHydratedMessageContent(message),
    timestamp: new Date(message.created_at),
    preview: message.metadata?.preview ?? null,
    handoff: message.metadata?.handoff ?? null,
    events: message.metadata?.events ?? [],
    isStreaming: false,
    thinkingContent: '',
  }));
}

function getHydratedMessageContent(message: LLMThreadMessage): string {
  if (message.metadata?.preview || message.metadata?.handoff) {
    return '';
  }

  if (message.content) {
    return message.content;
  }

  if (message.role !== 'assistant') {
    return '';
  }

  const hasAskUserPrompt = (message.metadata?.events ?? []).some((event) => event.type === 'ask_user');
  if (hasAskUserPrompt) {
    return '';
  }

  return message.metadata?.memory_summary ?? '';
}

function applyLLMEvent(message: ChatMsg, event: LLMEvent): ChatMsg {
  const newEvents = [...message.events, event];
  let newContent = message.content;
  let newThinking = message.thinkingContent;

  if (event.type === 'thinking' || event.type === 'thinking_delta') {
    newThinking += String(event.content);
  } else if (event.type === 'answer_delta') {
    newContent += String(event.content);
  } else if (event.type === 'final_answer') {
    newContent = String(event.content);
  } else if (event.type === 'error') {
    newContent += (newContent ? '\n\n' : '') + '⚠ ' + String(event.content);
  }

  return { ...message, content: newContent, thinkingContent: newThinking, events: newEvents };
}

function getApiErrorMessage(error: unknown, fallback: string) {
  if (typeof error === 'object' && error !== null) {
    const maybeResponse = (error as { response?: { data?: unknown } }).response;
    const responseData = maybeResponse?.data;
    if (typeof responseData === 'string' && responseData.trim()) {
      return responseData;
    }
    if (
      typeof responseData === 'object' &&
      responseData !== null &&
      'message' in responseData &&
      typeof (responseData as { message?: unknown }).message === 'string'
    ) {
      return String((responseData as { message: string }).message);
    }
  }

  if (error instanceof Error && error.message) {
    return error.message;
  }

  return fallback;
}

function getModeAppearance(mode: LLMThreadMode | null | undefined) {
  if (mode === 'composer') {
    return {
      badgeClass: 'border-amber-400/30 bg-amber-500/10 text-amber-200',
      headerClass: 'bg-amber-500/5',
      inputShellClass: 'focus-within:border-amber-400/40',
      iconShellClass: 'border-amber-400/20 bg-amber-500/10 shadow-[0_18px_45px_-32px_rgba(245,158,11,0.55)]',
      iconColorClass: 'text-amber-300',
      assistantIconClass: 'border-amber-400/20 bg-amber-500/10',
      assistantIconColorClass: 'text-amber-300',
      emptyTitle: 'What workflow should I build?',
      emptyDescription: 'Composer reuses saved workflows, library assets, and built-in node types first, then assembles the workflow and shows the exact config in chat before saving.',
      suggestions: [
        'Build a workflow that reuses my Slack alert template for failed ETL jobs',
        'Create a webhook intake workflow using saved assets where possible',
        'Compose a CSV to Airtable workflow and only use Python if needed',
      ],
      inputPlaceholder: 'Describe the workflow you want to build...',
    };
  }

  return {
    badgeClass: 'border-primary/30 bg-primary/10 text-primary',
    headerClass: 'bg-background/50',
    inputShellClass: 'focus-within:border-primary/40',
    iconShellClass: 'border-primary/10 bg-primary/10 shadow-[0_18px_45px_-32px_rgba(34,211,238,0.55)]',
    iconColorClass: 'text-primary',
    assistantIconClass: 'border-primary/20 bg-primary/10',
    assistantIconColorClass: 'text-primary',
    emptyTitle: 'What would you like to do?',
    emptyDescription: 'This orchestrator thread solves tasks directly, reuses prior workflow context on follow-ups, and can hand off solved work to composer when you ask to turn it into a workflow.',
    suggestions: [
      'List all my workflows',
      'Fetch the top Hacker News posts',
      'Run my saved data pipeline workflow',
    ],
    inputPlaceholder: 'Message BlitzOrch...',
  };
}

export default function ChatPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { threadId } = useParams<{ threadId?: string }>();

  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [askUserStates, setAskUserStates] = useState<Record<string, AskUserSessionState>>({});
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const { data: threads = [] } = useQuery(
    ['llmThreads'],
    () => apiClient.listLLMThreads()
  );

  const {
    data: threadDetail,
    isLoading: threadLoading,
    isError: threadError,
  } = useQuery(
    ['llmThread', threadId],
    () => apiClient.getLLMThread(threadId as string),
    {
      enabled: Boolean(threadId),
      retry: false,
    }
  );

  const selectedThread = threadDetail ?? threads.find((thread) => thread.id === threadId) ?? null;
  const activeMode = selectedThread?.mode ?? threadDetail?.mode ?? null;
  const modeAppearance = getModeAppearance(activeMode);

  useEffect(() => {
    if (threadDetail) {
      setMessages(hydrateThreadMessages(threadDetail.messages ?? []));
      return;
    }

    if (!threadId) {
      setMessages([]);
    }
  }, [threadDetail, threadId]);

  useEffect(() => () => abortRef.current?.abort(), []);

  useEffect(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsLoading(false);
  }, [threadId]);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 200) + 'px';
    }
  }, [input]);

  const applyThreadDetailUpdate = useCallback(
    async (detail: Awaited<ReturnType<typeof apiClient.getLLMThread>>) => {
      queryClient.setQueryData(['llmThread', detail.id], detail);
      await queryClient.invalidateQueries(['llmThreads']);

      if (threadId === detail.id) {
        setMessages(hydrateThreadMessages(detail.messages ?? []));
      }
    },
    [queryClient, threadId]
  );

  const syncThread = useCallback(
    async (targetThreadId: string) => {
      const latest = await apiClient.getLLMThread(targetThreadId);
      applyThreadDetailUpdate(latest);
    },
    [applyThreadDetailUpdate]
  );

  const updateThreadMutation = useMutation(
    (payload: { threadId: string; title?: string; status?: 'active' | 'archived' }) =>
      apiClient.updateLLMThread(payload.threadId, {
        title: payload.title,
        status: payload.status,
      }),
    {
      onSuccess: async (thread) => {
        queryClient.setQueryData(['llmThread', thread.id], thread);
        await queryClient.invalidateQueries(['llmThreads']);
      },
      onError: (error) => {
        toast.error(getApiErrorMessage(error, 'Failed to update thread'));
      },
    }
  );

  const deleteThreadMutation = useMutation(
    (targetThreadId: string) => apiClient.deleteLLMThread(targetThreadId),
    {
      onSuccess: async (_response, deletedThreadId) => {
        await queryClient.invalidateQueries(['llmThreads']);
        queryClient.removeQueries(['llmThread', deletedThreadId]);
        if (threadId === deletedThreadId) {
          navigate('/chat');
        }
      },
      onError: (error) => {
        toast.error(getApiErrorMessage(error, 'Failed to delete thread'));
      },
    }
  );

  const startAssistantStream = useCallback(
    (
      assistantId: string,
      activeThreadId: string,
      startRequest: (
        onEvent: (event: { type: string; content: unknown }) => void,
        onError?: (error: Error) => void,
        onDone?: () => void
      ) => AbortController,
      options?: {
        onError?: (error: Error) => void;
        onDone?: () => void;
      }
    ) => {
      setIsLoading(true);
      abortRef.current = startRequest(
        (event: { type: string; content: unknown }) => {
          const typedEvent = event as LLMEvent;
          setMessages((prev) =>
            prev.map((msg) => (msg.id === assistantId ? applyLLMEvent(msg, typedEvent) : msg))
          );
        },
        (error: Error) => {
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === assistantId
                ? {
                    ...msg,
                    content: `Error: ${error.message}`,
                    isStreaming: false,
                    elapsedMs: msg.startedAtMs ? Date.now() - msg.startedAtMs : msg.elapsedMs,
                  }
                : msg
            )
          );
          setIsLoading(false);
          options?.onError?.(error);
        },
        async () => {
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === assistantId
                ? {
                    ...msg,
                    isStreaming: false,
                    elapsedMs: msg.startedAtMs ? Date.now() - msg.startedAtMs : msg.elapsedMs,
                  }
                : msg
            )
          );
          setIsLoading(false);

          try {
            await syncThread(activeThreadId);
          } catch (error) {
            toast.error(getApiErrorMessage(error, 'Failed to refresh thread history'));
          }

          options?.onDone?.();
        }
      );
    },
    [syncThread]
  );

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const query = input.trim();
    if (!query || isLoading || !threadId || !selectedThread || selectedThread.status !== 'active') {
      return;
    }

    const userMsg = createChatMessage('user', query);
    const assistantMsg = createChatMessage('assistant', '', true);

    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setInput('');

    startAssistantStream(assistantMsg.id, threadId, (onEvent, onError, onDone) =>
      apiClient.runLLMQuery(threadId, query, onEvent, onError, onDone)
    );
  };

  const handleAskUserSubmit = useCallback(
    (prompt: AskUserPayload, answer: string) => {
      const sessionId = prompt.session_id?.trim();
      const trimmedAnswer = answer.trim();
      if (!sessionId || !threadId || !selectedThread || selectedThread.status !== 'active') {
        return;
      }

      setAskUserStates((prev) => ({
        ...prev,
        [sessionId]: {
          ...prev[sessionId],
          isSubmitting: true,
          error: undefined,
        },
      }));

      const userMsg = createChatMessage('user', trimmedAnswer);
      const assistantMsg = createChatMessage('assistant', '', true);
      setMessages((prev) => [...prev, userMsg, assistantMsg]);

      startAssistantStream(
        assistantMsg.id,
        threadId,
        (onEvent, onError, onDone) =>
          apiClient.respondToLLMSession(sessionId, trimmedAnswer, onEvent, onError, onDone),
        {
          onError: (error) => {
            setAskUserStates((prev) => ({
              ...prev,
              [sessionId]: {
                ...prev[sessionId],
                isSubmitting: false,
                error: error.message,
                submittedAnswer: undefined,
              },
            }));
          },
          onDone: () => {
            setAskUserStates((prev) => ({
              ...prev,
              [sessionId]: {
                ...prev[sessionId],
                isSubmitting: false,
                error: undefined,
                submittedAnswer: trimmedAnswer,
              },
            }));
          },
        }
      );
    },
    [selectedThread, startAssistantStream, threadId]
  );

  const handleRenameThread = () => {
    if (!selectedThread) {
      return;
    }

    const nextTitle = window.prompt('Rename thread', selectedThread.title);
    if (nextTitle == null) {
      return;
    }

    const trimmed = nextTitle.trim();
    if (!trimmed || trimmed === selectedThread.title) {
      return;
    }

    updateThreadMutation.mutate({
      threadId: selectedThread.id,
      title: trimmed,
    });
  };

  const handleArchiveToggle = () => {
    if (!selectedThread) {
      return;
    }

    const nextStatus = selectedThread.status === 'active' ? 'archived' : 'active';
    const confirmed = window.confirm(
      nextStatus === 'archived'
        ? `Archive "${selectedThread.title}"?`
        : `Restore "${selectedThread.title}" to active threads?`
    );
    if (!confirmed) {
      return;
    }

    updateThreadMutation.mutate({
      threadId: selectedThread.id,
      status: nextStatus,
    });
  };

  const handleDeleteThread = () => {
    if (!selectedThread) {
      return;
    }

    const confirmed = window.confirm(`Delete "${selectedThread.title}" permanently?`);
    if (!confirmed) {
      return;
    }

    deleteThreadMutation.mutate(selectedThread.id);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const canChat = Boolean(threadId && selectedThread && selectedThread.status === 'active');

  return (
    <div className="flex w-full h-full overflow-hidden bg-background">
      {/* Center Chat Pane */}
      <div className="flex-1 flex flex-col min-w-0 h-full relative z-0">
        <ConversationPane>
            <div className="flex min-h-0 flex-1 flex-col relative z-0">
            {!threadId ? (
              <ChatEmptyState
                title="Pick a thread to continue"
                description="Your conversations now live on the server. Choose an existing thread or create a new orchestrator/composer thread to begin."
                actionLabel="Create thread"
                onAction={() => window.dispatchEvent(new Event('openCreateThread'))}
              />
            ) : threadLoading && !threadDetail ? (
              <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Loading thread...
              </div>
            ) : threadError || !threadDetail ? (
              <ChatEmptyState
                title="Thread unavailable"
                description="This thread could not be loaded. It may have been deleted or you may no longer have access to it."
              />
            ) : (
              <>
                <div className={`border-b border-border/30 px-4 py-3 lg:px-5 flex items-center gap-3 backdrop-blur-md sticky top-0 z-10 ${modeAppearance.headerClass}`}>
                  <h1 className="truncate text-xl font-bold tracking-tight text-foreground lg:text-2xl">{selectedThread?.title || threadDetail?.title}</h1>
                  <span className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] hidden sm:inline-block ${modeAppearance.badgeClass}`}>
                    {selectedThread?.mode || threadDetail?.mode}
                  </span>
                </div>

                <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto px-3 sm:px-4 lg:px-5">
                  <div className="flex min-h-full w-full flex-col">
                    {messages.length === 0 ? (
                      <div className="flex flex-1 flex-col items-center justify-center px-4 py-10 text-center">
                        <div className={`mb-4 rounded-2xl border p-4 ${modeAppearance.iconShellClass}`}>
                          <Bot className={`h-10 w-10 ${modeAppearance.iconColorClass}`} />
                        </div>
                        <h2 className="mb-2 text-2xl font-semibold text-foreground">{modeAppearance.emptyTitle}</h2>
                        <p className="max-w-xl text-sm leading-relaxed text-muted-foreground">
                          {modeAppearance.emptyDescription}
                        </p>
                        <div className="mt-5 grid w-full max-w-2xl gap-2 sm:grid-cols-3">
                          {modeAppearance.suggestions.map((suggestion) => (
                            <button
                              key={suggestion}
                              onClick={() => {
                                setInput(suggestion);
                                textareaRef.current?.focus();
                              }}
                              className="block w-full rounded-2xl border border-border/40 bg-card/50 px-4 py-3 text-left text-sm text-muted-foreground transition-all duration-200 hover:border-primary/30 hover:bg-card hover:text-foreground"
                            >
                              {suggestion}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-5 py-4">
                        {messages.map((msg) => (
                          <MessageBubble
                            key={msg.id}
                            message={msg}
                            mode={activeMode ?? undefined}
                            askUserStates={askUserStates}
                            onAskUserSubmit={handleAskUserSubmit}
                            onEdit={(content) => {
                              setInput(content);
                              textareaRef.current?.focus();
                            }}
                          />
                        ))}
                      </div>
                    )}
                    <div ref={messagesEndRef} />
                  </div>
                </div>

                <div className="border-t border-border/30 px-3 pb-3 pt-3 sm:px-4 lg:px-5 bg-background/80 backdrop-blur-md">
                  {threadDetail?.status === 'archived' && (
                    <div className="mb-3 w-full rounded-2xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
                      This thread is archived. Restore it to send new messages.
                    </div>
                  )}

                  <form onSubmit={handleSubmit} className="w-full">
                    <div className={`flex items-end gap-3 rounded-[1.4rem] border border-border/40 bg-card/90 p-3 shadow-[0_18px_48px_-32px_rgba(0,0,0,0.85)] backdrop-blur-sm transition-colors ${modeAppearance.inputShellClass}`}>
                      <textarea
                        ref={textareaRef}
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        onKeyDown={handleKeyDown}
                        placeholder={canChat ? modeAppearance.inputPlaceholder : 'Select or restore a thread to continue'}
                        rows={1}
                        disabled={!canChat || isLoading}
                        className="min-h-[40px] max-h-[200px] flex-1 resize-none bg-transparent py-2 text-sm leading-relaxed text-foreground placeholder-muted-foreground focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
                      />
                      <button
                        type="submit"
                        disabled={!input.trim() || !canChat || isLoading}
                        className="flex-shrink-0 rounded-2xl bg-primary p-2.5 text-primary-foreground transition-all duration-200 hover:shadow-lg hover:shadow-primary/25 focus-visible:ring-0 focus-visible:ring-offset-0 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {isLoading ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Send className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </form>
                </div>
              </>
            )}
            </div>
          </ConversationPane>
      </div>

      {/* Right Context Pane */}
      <div className="hidden lg:flex w-80 shrink-0 flex-col h-full border-l border-border/30 bg-card/10">
        <ContextPane
          selectedThread={selectedThread}
          threadDetail={threadDetail}
          onRenameThread={handleRenameThread}
          onArchiveToggle={handleArchiveToggle}
          onDeleteThread={handleDeleteThread}
        />
      </div>
    </div>
  );
}

function ChatEmptyState({ title, description, actionLabel, onAction }: { title: string; description: string; actionLabel?: string; onAction?: () => void; }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
      <div className="mb-6 border border-primary bg-surface-container-high p-4">
        <Bot className="h-10 w-10 text-primary" />
      </div>
      <h2 className="text-3xl font-bold tracking-tight text-on-surface uppercase font-mono">{title}</h2>
      <p className="mt-4 max-w-2xl text-base leading-relaxed text-on-surface-variant font-mono">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-8 inline-flex items-center gap-2 border border-primary bg-primary px-6 py-3 text-base font-bold uppercase tracking-widest text-on-primary transition-colors hover:bg-primary-dim"
        >
          <Plus className="h-4 w-4" />
          {actionLabel}
        </button>
      )}
    </div>
  );
}

function renderInlineMarkdown(text: string) {
  const parts: React.ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={`bold-${match.index}`} className="font-semibold text-foreground">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={`code-${match.index}`}
          className="bg-surface-container-high px-1.5 py-0.5 font-mono text-[0.92em] text-primary border border-outline-variant"
        >
          {token.slice(1, -1)}
        </code>
      );
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts.length > 0 ? parts : text;
}

function isMarkdownTableLine(line: string) {
  const trimmed = line.trim();
  return trimmed.startsWith('|') && trimmed.endsWith('|');
}

function isMarkdownTableDivider(line: string) {
  return /^\|(?:\s*:?-{3,}:?\s*\|)+$/.test(line.trim());
}

function renderMarkdownBlock(text: string, keyPrefix: string) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];
    const trimmed = line.trim();

    if (!trimmed) {
      index += 1;
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,6})\s+(.*)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = headingMatch[2];
      const className = getHeadingClassName(level);
      blocks.push(
        <div key={`${keyPrefix}-heading-${index}`} className={className}>
          {renderInlineMarkdown(content)}
        </div>
      );
      index += 1;
      continue;
    }

    if (
      index + 1 < lines.length &&
      isMarkdownTableLine(lines[index]) &&
      isMarkdownTableDivider(lines[index + 1])
    ) {
      const tableLines = [lines[index]];
      index += 2;
      while (index < lines.length && isMarkdownTableLine(lines[index])) {
        tableLines.push(lines[index]);
        index += 1;
      }
      blocks.push(renderMarkdownTable(tableLines, `${keyPrefix}-table-${index}`));
      continue;
    }

    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (index < lines.length && /^[-*]\s+/.test(lines[index].trim())) {
        items.push(lines[index].trim().replace(/^[-*]\s+/, ''));
        index += 1;
      }
      blocks.push(
        <ul
          key={`${keyPrefix}-list-${index}`}
          className="list-disc space-y-2 pl-5 text-base leading-[1.7] text-on-surface marker:text-on-surface-variant my-3"
        >
          {items.map((item, itemIndex) => (
            <li key={`${keyPrefix}-list-item-${itemIndex}`}>{renderInlineMarkdown(item)}</li>
          ))}
        </ul>
      );
      continue;
    }

    const paragraphLines: string[] = [];
    while (index < lines.length) {
      const current = lines[index];
      const currentTrimmed = current.trim();
      if (!currentTrimmed) {
        break;
      }
      if (currentTrimmed.match(/^(#{1,6})\s+/)) {
        break;
      }
      if (/^[-*]\s+/.test(currentTrimmed)) {
        break;
      }
      if (
        isMarkdownTableLine(current) &&
        index + 1 < lines.length &&
        isMarkdownTableDivider(lines[index + 1])
      ) {
        break;
      }
      paragraphLines.push(current);
      index += 1;
    }

    blocks.push(
      <div
        key={`${keyPrefix}-paragraph-${index}`}
        className="whitespace-pre-wrap break-words text-base leading-[1.7] text-on-surface my-3"
      >
        {paragraphLines.map((paragraphLine, paragraphIndex) => (
          <React.Fragment key={`${keyPrefix}-paragraph-line-${paragraphIndex}`}>
            {paragraphIndex > 0 && '\n'}
            {renderInlineMarkdown(paragraphLine)}
          </React.Fragment>
        ))}
      </div>
    );
  }

  if (blocks.length === 0) {
    return (
      <div className="whitespace-pre-wrap break-words text-base leading-[1.7] text-on-surface my-3">
        {renderInlineMarkdown(text)}
      </div>
    );
  }

  return <div className="space-y-4">{blocks}</div>;
}

function renderMarkdownTable(lines: string[], key: string) {
  const [headerLine, ...rowLines] = lines;
  const headers = parseMarkdownTableRow(headerLine);
  const rows = rowLines.map(parseMarkdownTableRow);

  return (
    <div key={key} className="overflow-x-auto border border-outline-variant bg-surface-container my-4">
      <table className="min-w-full border-collapse text-base text-on-surface">
        <thead className="bg-surface-container-high border-b border-outline">
          <tr>
            {headers.map((header, index) => (
              <th key={`${key}-header-${index}`} className="border-b border-outline-variant px-4 py-3 text-left font-semibold">
                {renderInlineMarkdown(header)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={`${key}-row-${rowIndex}`} className="border-t border-outline-variant hover:bg-surface-container-high/50 transition-colors">
              {row.map((cell, cellIndex) => (
                <td key={`${key}-cell-${rowIndex}-${cellIndex}`} className="px-4 py-3 align-top text-on-surface-variant">
                  {renderInlineMarkdown(cell)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function parseMarkdownTableRow(line: string) {
  return line
    .trim()
    .slice(1, -1)
    .split('|')
    .map((cell) => cell.trim());
}

function getHeadingClassName(level: number) {
  switch (level) {
    case 1:
      return 'text-3xl font-bold tracking-tight text-on-surface mt-8 mb-4';
    case 2:
      return 'text-2xl font-bold tracking-tight text-on-surface mt-6 mb-3 border-b border-outline-variant pb-2';
    case 3:
      return 'text-xl font-bold text-on-surface mt-5 mb-2';
    case 4:
      return 'text-lg font-bold text-on-surface mt-4 mb-2';
    default:
      return 'text-base font-bold uppercase tracking-wider text-on-surface mt-4 mb-2';
  }
}

function renderAssistantContent(content: string) {
  const segments: React.ReactNode[] = [];
  const codeBlockPattern = /```([\w-]+)?\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = codeBlockPattern.exec(content)) !== null) {
    const [fullMatch, language = '', code] = match;
    const textBefore = content.slice(lastIndex, match.index);

    if (textBefore) {
      segments.push(<div key={`text-${lastIndex}`}>{renderMarkdownBlock(textBefore, `text-${lastIndex}`)}</div>);
    }

    segments.push(
      <div key={`code-${match.index}`} className="overflow-x-auto border border-outline bg-surface-container my-4">
        {language && (
          <div className="border-b border-outline-variant bg-surface-container-high px-4 py-2 flex items-center justify-between">
            <span className="text-[11px] font-mono text-primary uppercase tracking-wider">{language}</span>
          </div>
        )}
        <pre className="whitespace-pre-wrap p-4 font-mono text-sm leading-[1.6] text-on-surface custom-scrollbar">
          <code>{code}</code>
        </pre>
      </div>
    );

    lastIndex = match.index + fullMatch.length;
  }

  if (lastIndex < content.length) {
    segments.push(
      <div key={`text-tail-${lastIndex}`}>{renderMarkdownBlock(content.slice(lastIndex), `text-tail-${lastIndex}`)}</div>
    );
  }

  if (segments.length === 0) {
    return <div>{renderMarkdownBlock(content, 'content')}</div>;
  }

  return <div className="space-y-4">{segments}</div>;
}

function getAskUserPrompt(events: LLMEvent[]): AskUserPayload | null {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index];
    if (event.type === 'ask_user' && event.content && typeof event.content === 'object') {
      return event.content as AskUserPayload;
    }
  }

  return null;
}

const MessageBubble = memo(function MessageBubble({
  message,
  mode,
  askUserStates,
  onAskUserSubmit,
  onEdit,
}: {
  message: ChatMsg;
  mode?: LLMThreadMode;
  askUserStates: Record<string, AskUserSessionState>;
  onAskUserSubmit: (prompt: AskUserPayload, answer: string) => void;
  onEdit: (content: string) => void;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(message.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (message.role === 'user') {
    return (
      <div className="group flex flex-col items-end gap-1 w-full">
        <div className="flex w-full items-center justify-end gap-2">
          <button
            onClick={() => onEdit(message.content)}
            className="shrink-0 rounded-md p-1.5 text-muted-foreground opacity-0 transition-opacity hover:bg-muted hover:text-foreground group-hover:opacity-100"
            title="Edit message"
          >
            <Edit2 className="h-3.5 w-3.5" />
          </button>
          <div className="max-w-[85%] border border-outline-variant bg-surface-container-highest px-5 py-4 text-on-surface">
            <p className="whitespace-pre-wrap break-all text-base leading-[1.6]">{message.content}</p>
          </div>
        </div>
      </div>
    );
  }

  const toolEvents = message.events.filter(
    (e) =>
      e.type === 'tool_call' ||
      e.type === 'tool_result' ||
      e.type === 'code_gen_start' ||
      e.type === 'code_gen_result' ||
      e.type === 'code_gen_retry'
  );
  const askUserPrompt = getAskUserPrompt(message.events);
  const askUserState = askUserPrompt?.session_id ? askUserStates[askUserPrompt.session_id] : undefined;
  const modeAppearance = getModeAppearance(mode);
  const preview = message.preview ?? null;
  const handoff = message.handoff ?? null;

  return (
    <div className="group flex items-start gap-4">
      <div className={`mt-1 flex-shrink-0 border p-2.5 ${modeAppearance.assistantIconClass}`}>
        <Bot className={`h-5 w-5 ${modeAppearance.assistantIconColorClass}`} />
      </div>
      <div className="min-w-0 flex-1 space-y-4 pt-1">
        {message.elapsedMs != null && !message.isStreaming && (
          <div className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
            Total time: {formatPromptElapsed(message.elapsedMs)}
          </div>
        )}

        {message.thinkingContent && <ThinkingBlock content={message.thinkingContent} isStreaming={message.isStreaming} />}

        {toolEvents.length > 0 && (
          <ToolCallsSection
            events={toolEvents}
          />
        )}

        {preview && (
          <WorkflowPreviewCard preview={preview} />
        )}

        {handoff && (
          <ComposerHandoffCard handoff={handoff} />
        )}

        {askUserPrompt && (
          <AskUserCard
            prompt={askUserPrompt}
            isSubmitting={askUserState?.isSubmitting}
            errorMessage={askUserState?.error}
            submittedAnswer={askUserState?.submittedAnswer}
            onSubmit={(answer) => onAskUserSubmit(askUserPrompt, answer)}
          />
        )}

        {message.content && (
          <div className="relative">
            {message.content.includes('LLM request failed') ? (
              <div className="flex items-start gap-3 border border-error bg-error-container/10 p-4 text-sm leading-[1.6] text-error overflow-hidden">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="whitespace-pre-wrap break-all min-w-0">{message.content.replace(/^⚠\s*/, '')}</div>
              </div>
            ) : (
              <div className="text-base leading-[1.7] text-on-surface">{renderAssistantContent(message.content)}</div>
            )}
          </div>
        )}

        {message.content && !message.isStreaming && (
          <div className="flex items-center gap-2 pt-2">
            <button
              onClick={handleCopy}
              className="flex items-center gap-1.5 border border-outline-variant bg-surface-container-high px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-on-surface-variant transition-colors hover:border-primary hover:text-primary active:scale-95"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-primary" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied!' : 'Copy'}
            </button>
          </div>
        )}

        {message.isStreaming && !message.content && !message.thinkingContent && toolEvents.length === 0 && (
          <div className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
            <span className="text-sm">Thinking...</span>
          </div>
        )}
      </div>
    </div>
  );
});

function ThinkingBlock({ content, isStreaming }: { content: string; isStreaming: boolean }) {
  const [isOpen, setIsOpen] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isStreaming) {
      setIsOpen(false);
    } else {
      setIsOpen(true);
    }
  }, [isStreaming]);

  useEffect(() => {
    if (!isOpen || !contentRef.current) {
      return;
    }

    const element = contentRef.current;
    const frame = requestAnimationFrame(() => {
      element.scrollTop = element.scrollHeight;
    });

    return () => cancelAnimationFrame(frame);
  }, [content, isOpen, isStreaming]);

  return (
    <div className="mb-4 overflow-hidden border border-outline-variant bg-surface-container">
      <button onClick={() => setIsOpen(!isOpen)} className="flex w-full items-center gap-2 px-3 py-2 text-xs transition-colors hover:bg-muted/50">
        {isOpen ? (
          <ChevronDown className="h-4 w-4 text-muted-foreground" />
        ) : (
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
        )}
        <span className="flex items-center gap-2 font-medium text-muted-foreground">
          Thinking Process
          {isStreaming && <Loader2 className="h-3 w-3 animate-spin" />}
        </span>
      </button>

      {isOpen && (
        <div
          ref={contentRef}
          className="custom-scrollbar max-h-64 overflow-y-auto border-t border-outline-variant bg-background px-5 py-4 font-mono text-sm leading-[1.6] text-on-surface-variant"
        >
          {content}
        </div>
      )}
    </div>
  );
}

const ToolCallsSection = memo(function ToolCallsSection({
  events,
}: {
  events: LLMEvent[];
}) {
  const pairs: { call: LLMEvent; result?: LLMEvent; lifecycleEvents: LLMEvent[] }[] = [];
  const resultMap = new Map<string, LLMEvent>();
  const codeGenEventMap = new Map<string, LLMEvent[]>();

  for (const e of events) {
    if (e.type === 'tool_result') {
      const content = e.content as { tool_call_id?: string };
      if (content?.tool_call_id) {
        resultMap.set(content.tool_call_id, e);
      }
    }

    if (e.type === 'code_gen_start' || e.type === 'code_gen_result' || e.type === 'code_gen_retry') {
      const content = e.content as { tool_call_id?: string };
      if (content?.tool_call_id) {
        const existing = codeGenEventMap.get(content.tool_call_id) ?? [];
        existing.push(e);
        codeGenEventMap.set(content.tool_call_id, existing);
      }
    }
  }

  for (const e of events) {
    if (e.type === 'tool_call') {
      const content = e.content as { id?: string };
      const result = content?.id ? resultMap.get(content.id) : undefined;
      const lifecycleEvents = content?.id ? codeGenEventMap.get(content.id) ?? [] : [];
      pairs.push({ call: e, result, lifecycleEvents });
    }
  }

  const groupedSteps = pairs.length > 1;
  const stepItems: StepIndicatorItem[] = pairs.map((pair, index) => {
    const callContent = pair.call.content as { id?: string; tool?: string };
    const resultContent = pair.result?.content as { metadata?: ToolResultMetadata; error?: string } | undefined;

    return {
      id: callContent.id || `step-${index}`,
      label: getStepLabel(callContent.tool),
      status: getStepStatus(resultContent?.metadata, Boolean(resultContent?.error), Boolean(pair.result)),
      elapsedMs: resultContent?.metadata?.elapsed_ms,
    };
  });

  return (
    <div className={groupedSteps ? 'space-y-3 border border-outline-variant bg-surface-container p-4' : 'space-y-2'}>
      {groupedSteps && (
        <div className="space-y-2">
          <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Step Flow</div>
          <StepIndicator steps={stepItems} />
        </div>
      )}
      {pairs.map((pair, idx) => (
        <ToolCallCard
          key={idx}
          call={pair.call}
          result={pair.result}
          lifecycleEvents={pair.lifecycleEvents}
        />
      ))}
    </div>
  );
});

function getStepLabel(toolName?: string) {
  switch (toolName) {
    case 'get_workflow_definition':
      return 'Workflow';
    case 'list_library_assets':
      return 'Library';
    case 'get_library_asset':
      return 'Asset';
    case 'list_node_types':
      return 'Built-ins';
    case 'preview_workflow':
      return 'Preview';
    case 'save_workflow':
      return 'Save';
    case 'update_workflow':
      return 'Update';
    case 'run_workflow':
      return 'Run';
    case 'handoff_to_composer':
      return 'Handoff';
    case 'web_search':
      return 'Search';
    case 'fetch_webpage':
    case 'read_webpage':
      return 'Read';
    case 'execute_http':
      return 'HTTP';
    case 'execute_python':
      return 'Python';
    case 'execute_transform':
      return 'Transform';
    case 'execute_conditional':
      return 'If';
    case 'generate_and_run_python_node':
      return 'Codegen';
    case 'execute_delay':
      return 'Delay';
    case 'list_workflows':
      return 'Workflows';
    default:
      return toolName ? toolName.replace('execute_', '').split('_').join(' ') : 'Tool';
  }
}

function getStepStatus(metadata: ToolResultMetadata | undefined, hasError: boolean, isDone: boolean): StepIndicatorItem['status'] {
  if (metadata?.status === 'completed') {
    return 'completed';
  }

  if (metadata?.status === 'timeout') {
    return 'timeout';
  }

  if (metadata?.status === 'running') {
    return 'running';
  }

  if (hasError) {
    return 'failed';
  }

  if (isDone) {
    return 'completed';
  }

  return 'running';
}

function formatPromptElapsed(elapsedMs: number) {
  if (elapsedMs < 1000) {
    return `${elapsedMs} ms`;
  }

  const seconds = elapsedMs / 1000;
  if (seconds < 60) {
    return `${seconds.toFixed(seconds >= 10 ? 0 : 1)} s`;
  }

  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = Math.round(seconds % 60);
  return `${minutes}m ${remainingSeconds}s`;
}
