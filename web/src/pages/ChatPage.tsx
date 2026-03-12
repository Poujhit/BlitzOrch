import React, { useState, useRef, useEffect, useCallback, memo } from 'react';
import { Send, Bot, Loader2, ChevronDown, ChevronRight, Sparkles, Copy, Edit2, Check } from 'lucide-react';
import apiClient from '@/lib/api';
import type { LLMEvent, ReplayChatMessage } from '@/types/llm';
import { ToolCallCard } from '@/components/chat/ToolCallCard';

interface ChatMsg {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
  events: LLMEvent[];
  isStreaming: boolean;
  thinkingContent: string;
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

export default function ChatPage() {
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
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

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const query = input.trim();
    if (!query || isLoading) return;
    const replayHistory = buildReplayHistory(messages);

    const userMsg: ChatMsg = {
      id: crypto.randomUUID(),
      role: 'user',
      content: query,
      timestamp: new Date(),
      events: [],
      isStreaming: false,
      thinkingContent: '',
    };

    const assistantMsg: ChatMsg = {
      id: crypto.randomUUID(),
      role: 'assistant',
      content: '',
      timestamp: new Date(),
      events: [],
      isStreaming: true,
      thinkingContent: '',
    };

    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setInput('');
    setIsLoading(true);

    const assistantId = assistantMsg.id;

    abortRef.current = apiClient.runLLMQuery(
      query,
      replayHistory,
      // onEvent
      (event: { type: string; content: unknown }) => {
        setMessages((prev) =>
          prev.map((msg) => {
            if (msg.id !== assistantId) return msg;

            const newEvents = [...msg.events, event as LLMEvent];
            let newContent = msg.content;
            let newThinking = msg.thinkingContent;

            if (event.type === 'thinking' || event.type === 'thinking_delta') {
              newThinking += String(event.content);
            } else if (event.type === 'answer_delta') {
              newContent += String(event.content);
            } else if (event.type === 'final_answer') {
              newContent = String(event.content);
            } else if (event.type === 'error') {
              newContent += (newContent ? '\n\n' : '') + '⚠ ' + String(event.content);
            }

            return { ...msg, content: newContent, thinkingContent: newThinking, events: newEvents };
          })
        );
      },
      // onError
      (error: Error) => {
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === assistantId
              ? { ...msg, content: `Error: ${error.message}`, isStreaming: false }
              : msg
          )
        );
        setIsLoading(false);
      },
      // onDone
      () => {
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === assistantId ? { ...msg, isStreaming: false } : msg
          )
        );
        setIsLoading(false);
      }
    );
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-7rem)]">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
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
      <div className="flex-1 overflow-y-auto space-y-6 pr-2 pb-4 scroll-smooth">
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full text-center">
            <div className="p-4 rounded-2xl bg-primary/10 border border-primary/10 mb-4">
              <Bot className="w-10 h-10 text-primary" />
            </div>
            <h2 className="text-lg font-semibold text-foreground mb-2">What would you like to do?</h2>
            <p className="text-muted-foreground max-w-md text-sm leading-relaxed">
              I can run your saved workflows, execute HTTP requests, process data with Python, and more.
              Try something like:
            </p>
            <div className="mt-4 space-y-2">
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
                  className="block w-full px-4 py-2.5 text-sm text-left rounded-xl border border-border/40 bg-card/50 hover:bg-card hover:border-primary/30 text-muted-foreground hover:text-foreground transition-all duration-200"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg) => (
          <MessageBubble key={msg.id} message={msg} onEdit={(content) => { setInput(content); textareaRef.current?.focus(); }} />
        ))}
        <div ref={messagesEndRef} />
      </div>

      {/* Input area */}
      <div className="mt-auto pt-4 border-t border-border/30">
        <form onSubmit={handleSubmit} className="relative">
          <div className="flex items-end gap-3 p-3 rounded-2xl bg-card/80 border border-border/30 backdrop-blur-sm shadow-lg focus-within:border-primary/40 transition-colors">
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Describe what you want to do..."
              rows={1}
              disabled={isLoading}
              className="flex-1 bg-transparent text-foreground placeholder-muted-foreground resize-none focus:outline-none text-sm leading-relaxed py-1.5 min-h-[36px] max-h-[200px]"
            />
            <button
              type="submit"
              disabled={!input.trim() || isLoading}
              className="flex-shrink-0 p-2.5 rounded-xl bg-primary text-primary-foreground disabled:opacity-40 disabled:cursor-not-allowed hover:shadow-lg hover:shadow-primary/25 transition-all duration-200"
            >
              {isLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function renderInlineMarkdown(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);

  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={index} className="font-semibold text-foreground">{part.slice(2, -2)}</strong>;
    }

    return <React.Fragment key={index}>{part}</React.Fragment>;
  });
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
        <div key={`text-${lastIndex}`} className="whitespace-pre-wrap">
          {renderInlineMarkdown(textBefore)}
        </div>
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
      <div key={`text-tail-${lastIndex}`} className="whitespace-pre-wrap">
        {renderInlineMarkdown(content.slice(lastIndex))}
      </div>
    );
  }

  if (segments.length === 0) {
    return <div className="whitespace-pre-wrap">{renderInlineMarkdown(content)}</div>;
  }

  return <div className="space-y-3">{segments}</div>;
}

// --- Message Bubble ---

const MessageBubble = memo(function MessageBubble({ message, onEdit }: { message: ChatMsg; onEdit: (content: string) => void }) {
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
    (e) => e.type === 'tool_call' || e.type === 'tool_result'
  );

  return (
    <div className="flex gap-4 items-start group">
      <div className="flex-shrink-0 p-2 rounded-xl bg-primary/10 mt-1 border border-primary/20 shadow-sm">
        <Bot className="w-4 h-4 text-primary" />
      </div>
      <div className="flex-1 min-w-0 space-y-3 pt-1">
        {/* Thinking block */}
        {message.thinkingContent && (
          <ThinkingBlock content={message.thinkingContent} isStreaming={message.isStreaming} />
        )}

        {/* Tool calls (collapsible cards) */}
        {toolEvents.length > 0 && (
          <ToolCallsSection events={toolEvents} />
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

  // Auto-collapse when done streaming if it was not manually toggled
  useEffect(() => {
    if (!isStreaming) {
      setIsOpen(false);
    } else {
      setIsOpen(true);
    }
  }, [isStreaming]);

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
        <div className="px-4 py-3 border-t border-border/40 text-xs text-muted-foreground whitespace-pre-wrap leading-relaxed max-h-64 overflow-y-auto font-mono bg-background/30 rounded-b-xl">
          {content}
        </div>
      )}
    </div>
  );
}

// --- Tool Calls Section ---

const ToolCallsSection = memo(function ToolCallsSection({ events }: { events: LLMEvent[] }) {
  // Pair tool_call and tool_result events by tool_call_id
  const pairs: { call: LLMEvent; result?: LLMEvent }[] = [];
  const resultMap = new Map<string, LLMEvent>();

  for (const e of events) {
    if (e.type === 'tool_result') {
      const content = e.content as { tool_call_id?: string };
      if (content?.tool_call_id) {
        resultMap.set(content.tool_call_id, e);
      }
    }
  }

  for (const e of events) {
    if (e.type === 'tool_call') {
      const content = e.content as { id?: string };
      const result = content?.id ? resultMap.get(content.id) : undefined;
      pairs.push({ call: e, result });
    }
  }

  return (
    <div className="space-y-1.5">
      {pairs.map((pair, idx) => (
        <ToolCallCard key={idx} call={pair.call} result={pair.result} />
      ))}
    </div>
  );
});
