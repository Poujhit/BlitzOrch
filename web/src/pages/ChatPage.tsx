import React, { useState, useRef, useEffect, useCallback, memo } from 'react';
import { Send, Bot, Loader2, ChevronDown, ChevronRight, Sparkles, Copy, Edit2, Check } from 'lucide-react';
import apiClient from '@/lib/api';
import type { AskUserPayload, LLMEvent, ReplayChatMessage, ToolResultMetadata } from '@/types/llm';
import { AskUserCard } from '@/components/chat/AskUserCard';
import { ToolCallCard } from '@/components/chat/ToolCallCard';
import { StepIndicator, type StepIndicatorItem } from '@/components/chat/StepIndicator';

interface ChatMsg {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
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

const MAX_REPLAY_MESSAGES = 6;

function buildReplayHistory(messages: ChatMsg[]): ReplayChatMessage[] {
  return messages
    .filter((msg) => {
      const content = msg.content.trim();
      if (!content) {
        return false;
      }

      if (msg.role === 'assistant' && msg.isStreaming) {
        return false;
      }

      return true;
    })
    .slice(-MAX_REPLAY_MESSAGES)
    .map((msg) => ({
      role: msg.role,
      content: msg.content.trim(),
    }));
}

function createChatMessage(role: 'user' | 'assistant', content = '', isStreaming = false): ChatMsg {
  return {
    id: crypto.randomUUID(),
    role,
    content,
    timestamp: new Date(),
    startedAtMs: isStreaming ? Date.now() : undefined,
    events: [],
    isStreaming,
    thinkingContent: '',
  };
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

export default function ChatPage() {
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [askUserStates, setAskUserStates] = useState<Record<string, AskUserSessionState>>({});
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  // Auto-resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 200) + 'px';
    }
  }, [input]);

  const startAssistantStream = useCallback(
    (
      assistantId: string,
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
        () => {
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
          options?.onDone?.();
        }
      );
    },
    []
  );

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const query = input.trim();
    if (!query || isLoading) return;
    const replayHistory = buildReplayHistory(messages);

    const userMsg = createChatMessage('user', query);
    const assistantMsg = createChatMessage('assistant', '', true);

    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setInput('');
    startAssistantStream(assistantMsg.id, (onEvent, onError, onDone) =>
      apiClient.runLLMQuery(query, replayHistory, onEvent, onError, onDone)
    );
  };

  const handleAskUserSubmit = useCallback(
    (prompt: AskUserPayload, answer: string) => {
      const sessionId = prompt.session_id?.trim();
      const trimmedAnswer = answer.trim();
      if (!sessionId) {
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
    [startAssistantStream]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  return (
    <div className="flex h-[calc(100vh-7rem)] min-h-0 flex-col">
      <div className="mx-auto flex min-h-0 w-full max-w-5xl flex-1 flex-col px-4 sm:px-6">
        {/* Header */}
        <div className="flex shrink-0 items-center gap-3 py-3">
          <div className="p-2 rounded-xl bg-primary/10 border border-primary/20">
            <Sparkles className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-foreground tracking-tight">AI Chat</h1>
            <p className="text-sm text-muted-foreground">
              Describe a task — BlitzOrch will orchestrate it using your workflows and nodes
            </p>
          </div>
        </div>

        {/* Messages area */}
        <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto scroll-smooth">
          <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col">
            {messages.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center px-4 pb-14 pt-8 text-center">
                <div className="mb-4 rounded-2xl border border-primary/10 bg-primary/10 p-4 shadow-[0_18px_45px_-32px_rgba(34,211,238,0.55)]">
                  <Bot className="h-10 w-10 text-primary" />
                </div>
                <h2 className="mb-2 text-2xl font-semibold text-foreground">What would you like to do?</h2>
                <p className="max-w-xl text-sm leading-relaxed text-muted-foreground">
                  I can run your saved workflows, execute HTTP requests, process data with Python, and more.
                  Try something like:
                </p>
                <div className="mt-6 grid w-full max-w-xl gap-2">
                  {[
                    'List all my workflows',
                    'Fetch the top Hacker News posts',
                    'Run my data pipeline workflow',
                  ].map((suggestion) => (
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
              <div className="space-y-6 py-4">
                {messages.map((msg) => (
                  <MessageBubble
                    key={msg.id}
                    message={msg}
                    askUserStates={askUserStates}
                    onAskUserSubmit={handleAskUserSubmit}
                    onEdit={(content) => { setInput(content); textareaRef.current?.focus(); }}
                  />
                ))}
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Input area */}
        <div className="shrink-0 pb-4 pt-3">
          <form onSubmit={handleSubmit} className="mx-auto w-full max-w-3xl">
            <div className="flex items-end gap-3 rounded-[1.75rem] border border-border/40 bg-card/85 p-3 shadow-[0_18px_48px_-32px_rgba(0,0,0,0.85)] backdrop-blur-sm transition-colors focus-within:border-primary/40">
              <textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Message BlitzOrch..."
                rows={1}
                disabled={isLoading}
                className="flex-1 min-h-[40px] max-h-[200px] resize-none bg-transparent py-2 text-sm leading-relaxed text-foreground placeholder-muted-foreground focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
              />
              <button
                type="submit"
                disabled={!input.trim() || isLoading}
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
      </div>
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
          className="rounded bg-black/10 px-1.5 py-0.5 font-mono text-[0.92em] text-foreground"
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
        <ul key={`${keyPrefix}-list-${index}`} className="list-disc space-y-1 pl-5 text-sm leading-relaxed text-foreground marker:text-muted-foreground">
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
        className="whitespace-pre-wrap text-sm leading-relaxed text-foreground"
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
    return <div className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">{renderInlineMarkdown(text)}</div>;
  }

  return <div className="space-y-3">{blocks}</div>;
}

function renderMarkdownTable(lines: string[], key: string) {
  const [headerLine, ...rowLines] = lines;
  const headers = parseMarkdownTableRow(headerLine);
  const rows = rowLines.map(parseMarkdownTableRow);

  return (
    <div key={key} className="overflow-x-auto rounded-xl border border-border/40 bg-black/5">
      <table className="min-w-full border-collapse text-sm text-foreground">
        <thead className="bg-black/10">
          <tr>
            {headers.map((header, index) => (
              <th key={`${key}-header-${index}`} className="border-b border-border/40 px-3 py-2 text-left font-semibold">
                {renderInlineMarkdown(header)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={`${key}-row-${rowIndex}`} className="border-t border-border/30">
              {row.map((cell, cellIndex) => (
                <td key={`${key}-cell-${rowIndex}-${cellIndex}`} className="px-3 py-2 align-top text-muted-foreground">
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
      return 'text-2xl font-semibold tracking-tight text-foreground';
    case 2:
      return 'text-xl font-semibold tracking-tight text-foreground';
    case 3:
      return 'text-lg font-semibold text-foreground';
    case 4:
      return 'text-base font-semibold text-foreground';
    default:
      return 'text-sm font-semibold uppercase tracking-[0.16em] text-foreground';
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
      segments.push(
        <div key={`text-${lastIndex}`}>{renderMarkdownBlock(textBefore, `text-${lastIndex}`)}</div>
      );
    }

    segments.push(
      <div
        key={`code-${match.index}`}
        className="overflow-x-auto rounded-xl border border-border/50 bg-black/40"
      >
        {language && (
          <div className="border-b border-border/40 px-3 py-2 text-[11px] uppercase tracking-wider text-muted-foreground">
            {language}
          </div>
        )}
        <pre className="p-3 text-xs text-foreground whitespace-pre-wrap font-mono leading-relaxed">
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

  return <div className="space-y-3">{segments}</div>;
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

// --- Message Bubble ---

const MessageBubble = memo(function MessageBubble({
  message,
  askUserStates,
  onAskUserSubmit,
  onEdit,
}: {
  message: ChatMsg;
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
      <div className="flex flex-col items-end gap-1 group">
        <div className="flex items-center gap-2">
          <button
            onClick={() => onEdit(message.content)}
            className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted rounded-md opacity-0 group-hover:opacity-100 transition-opacity"
            title="Edit message"
          >
            <Edit2 className="w-3.5 h-3.5" />
          </button>
          <div className="max-w-[75%] px-4 py-3 rounded-2xl rounded-br-md bg-secondary text-secondary-foreground shadow-sm">
            <p className="text-sm whitespace-pre-wrap">{message.content}</p>
          </div>
        </div>
      </div>
    );
  }

  // Assistant message
  const toolEvents = message.events.filter(
    (e) => e.type === 'tool_call' || e.type === 'tool_result' || e.type === 'code_gen_start' || e.type === 'code_gen_result' || e.type === 'code_gen_retry'
  );
  const askUserPrompt = getAskUserPrompt(message.events);
  const askUserState = askUserPrompt?.session_id ? askUserStates[askUserPrompt.session_id] : undefined;

  return (
    <div className="flex gap-4 items-start group">
      <div className="flex-shrink-0 p-2 rounded-xl bg-primary/10 mt-1 border border-primary/20 shadow-sm">
        <Bot className="w-4 h-4 text-primary" />
      </div>
      <div className="flex-1 min-w-0 space-y-3 pt-1">
        {message.elapsedMs != null && !message.isStreaming && (
          <div className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
            Total time: {formatPromptElapsed(message.elapsedMs)}
          </div>
        )}

        {/* Thinking block */}
        {message.thinkingContent && (
          <ThinkingBlock content={message.thinkingContent} isStreaming={message.isStreaming} />
        )}

        {/* Tool calls (collapsible cards) */}
        {toolEvents.length > 0 && (
          <ToolCallsSection events={toolEvents} />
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

        {/* Main text content */}
        {message.content && (
          <div className="relative">
            <div className="text-sm text-foreground leading-relaxed">
              {renderAssistantContent(message.content)}
            </div>
          </div>
        )}

        {/* Action buttons (Copy) */}
        {message.content && !message.isStreaming && (
          <div className="flex items-center gap-2 pt-1 opacity-0 group-hover:opacity-100 transition-opacity">
            <button
              onClick={handleCopy}
              className="flex items-center gap-1.5 px-2 py-1 text-xs text-muted-foreground hover:text-foreground hover:bg-muted rounded-md transition-colors"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied!' : 'Copy'}
            </button>
          </div>
        )}

        {/* Streaming indicator */}
        {message.isStreaming && !message.content && !message.thinkingContent && toolEvents.length === 0 && (
          <div className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin text-primary" />
            <span className="text-sm">Thinking...</span>
          </div>
        )}
      </div>
    </div>
  );
});

// --- Thinking Block ---

function ThinkingBlock({ content, isStreaming }: { content: string; isStreaming: boolean }) {
  const [isOpen, setIsOpen] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);

  // Auto-collapse when done streaming if it was not manually toggled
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
    <div className="rounded-xl border border-border/40 bg-muted/30 overflow-hidden mb-2">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center gap-2 px-3 py-2 text-xs hover:bg-muted/50 transition-colors"
      >
        {isOpen ? (
          <ChevronDown className="w-4 h-4 text-muted-foreground" />
        ) : (
          <ChevronRight className="w-4 h-4 text-muted-foreground" />
        )}
        <span className="font-medium text-muted-foreground flex items-center gap-2">
          Thinking Process
          {isStreaming && <Loader2 className="w-3 h-3 animate-spin" />}
        </span>
      </button>

      {isOpen && (
        <div
          ref={contentRef}
          className="custom-scrollbar px-4 py-3 border-t border-border/40 text-xs text-muted-foreground whitespace-pre-wrap leading-relaxed max-h-64 overflow-y-auto font-mono bg-background/30 rounded-b-xl"
        >
          {content}
        </div>
      )}
    </div>
  );
}

// --- Tool Calls Section ---

const ToolCallsSection = memo(function ToolCallsSection({ events }: { events: LLMEvent[] }) {
  // Pair tool_call and tool_result events by tool_call_id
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
      status: getStepStatus(resultContent?.metadata, !!resultContent?.error, !!pair.result),
      elapsedMs: resultContent?.metadata?.elapsed_ms,
    };
  });

  return (
    <div className={groupedSteps ? 'space-y-3 rounded-2xl border border-border/30 bg-card/40 p-3' : 'space-y-1.5'}>
      {groupedSteps && (
        <div className="space-y-2">
          <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Step Flow
          </div>
          <StepIndicator steps={stepItems} />
        </div>
      )}
      {pairs.map((pair, idx) => (
        <ToolCallCard key={idx} call={pair.call} result={pair.result} lifecycleEvents={pair.lifecycleEvents} />
      ))}
    </div>
  );
});

function getStepLabel(toolName?: string) {
  switch (toolName) {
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
    case 'run_workflow':
      return 'Workflow';
    case 'list_workflows':
      return 'Discovery';
    default:
      return toolName
        ? toolName.replace('execute_', '').split('_').join(' ')
        : 'Tool';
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
