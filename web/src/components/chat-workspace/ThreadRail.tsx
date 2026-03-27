import React from 'react';
import { Link } from 'react-router-dom';
import { Plus, MessageSquare, Loader2, Workflow, Package, User, LogOut, Activity, Network, BookOpen } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import type { LLMThread } from '@/types/llm';

interface ThreadRailProps {
  activeThreads: LLMThread[];
  archivedThreads: LLMThread[];
  selectedThreadId?: string;
  threadsLoading: boolean;
  onSelectThread: (threadId: string) => void;
  onCreateOpen: () => void;
}

export function ThreadRail({
  activeThreads,
  archivedThreads,
  selectedThreadId,
  threadsLoading,
  onSelectThread,
  onCreateOpen,
}: ThreadRailProps) {
  const { user, logout } = useAuth();

  return (
    <div className="flex flex-col h-full bg-surface-container">
      <div className="px-5 py-5 border-b border-outline">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-8 h-8 bg-primary flex items-center justify-center border border-outline">
            <SparklesIcon className="w-4 h-4 text-on-primary" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-on-surface uppercase font-mono">
            BlitzOrch AI
          </h1>
        </div>
        
        <button
          type="button"
          onClick={onCreateOpen}
          className="w-full flex items-center justify-center gap-2 bg-primary px-4 py-2.5 label-md text-on-primary transition-all hover:bg-primary-dim border border-outline"
        >
          <Plus className="h-4 w-4" />
          New Thread
        </button>
      </div>

      <div className="flex-1 overflow-y-auto custom-scrollbar px-3 py-4 space-y-6">
        {threadsLoading ? (
          <div className="flex items-center justify-center py-8 text-sm text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Loading threads...
          </div>
        ) : (
          <>
            <ThreadListSection
              label="Active Threads"
              threads={activeThreads}
              selectedThreadId={selectedThreadId}
              onSelect={onSelectThread}
            />
            <ThreadListSection
              label="Archived"
              threads={archivedThreads}
              selectedThreadId={selectedThreadId}
              emptyLabel="No archived threads"
              onSelect={onSelectThread}
            />
          </>
        )}
      </div>

      {/* Navigation Links to old surfaces */}
      <div className="p-3 border-t border-outline bg-surface-container space-y-px">
        <NavItem to="/chat" icon={MessageSquare} label="Chat" />
        <NavItem to="/library" icon={BookOpen} label="Library" />
        <NavItem to="/dashboard" icon={Activity} label="System Hub" />
        <NavItem to="/workflows" icon={Workflow} label="Workflows" />
        <NavItem to="/nodes" icon={Package} label="Nodes" />
        <NavItem to="/dependencies" icon={Network} label="Dependencies" />
      </div>

      {/* User Section */}
      <div className="p-4 border-t border-outline bg-surface-container">
        <div className="flex items-center gap-3 p-2 hover:bg-secondary/20 transition-colors group border border-transparent hover:border-outline-variant">
          <div className="h-9 w-9 rounded-full bg-gradient-to-br from-card to-secondary flex items-center justify-center border border-white/10 shrink-0">
            <User className="h-4 w-4 text-foreground/80" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-foreground truncate">{user?.username || 'User'}</p>
            <p className="text-xs text-muted-foreground truncate">{user?.email || 'admin@blitz.orch'}</p>
          </div>
          <button
            onClick={logout}
            className="p-2 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg transition-colors"
            title="Logout"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

function NavItem({ to, icon: Icon, label }: { to: string; icon: React.ElementType; label: string }) {
  return (
    <Link
      to={to}
      className="flex items-center gap-3 px-3 py-2 label-sm text-on-surface-variant hover:bg-secondary/20 hover:text-on-surface transition-colors group border border-transparent hover:border-outline-variant"
    >
      <Icon className="h-4 w-4 transition-transform group-hover:scale-110" />
      <span>{label}</span>
    </Link>
  );
}

function ThreadListSection({
  label,
  threads,
  selectedThreadId,
  onSelect,
  emptyLabel = 'No threads yet',
}: {
  label: string;
  threads: LLMThread[];
  selectedThreadId?: string;
  onSelect: (threadId: string) => void;
  emptyLabel?: string;
}) {
  return (
    <section className="space-y-2.5">
      <div className="px-2 text-[11px] font-semibold uppercase tracking-[0.15em] text-muted-foreground/80">
        {label} <span className="ml-1 opacity-60">({threads.length})</span>
      </div>
      {threads.length === 0 ? (
        <div className="px-3 py-2 text-sm text-muted-foreground/60 italic">
          {emptyLabel}
        </div>
      ) : (
        <div className="space-y-px">
          {threads.map((thread) => {
            const isSelected = thread.id === selectedThreadId;
            return (
              <button
                key={thread.id}
                type="button"
                onClick={() => onSelect(thread.id)}
                className={`w-full flex flex-col items-start px-3 py-2.5 border-b border-outline-variant transition-all duration-200 ${
                  isSelected
                    ? 'bg-primary/10 text-primary border-l-2 border-l-primary'
                    : 'text-on-surface-variant hover:bg-secondary/20 hover:text-on-surface border-l-2 border-l-transparent'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2.5">
                  <span className={`truncate text-sm ${isSelected ? 'font-semibold text-on-surface' : 'font-medium'}`}>
                    {thread.title}
                  </span>
                  <div
                    className={`h-2 w-2 shrink-0 ${
                      thread.status === 'active' 
                        ? (isSelected ? 'bg-primary' : 'bg-primary/60') 
                        : 'bg-outline'
                    }`}
                  />
                </div>
                <div className="mt-1 flex items-center gap-1.5 label-sm opacity-70">
                  <MessageSquare className="h-3 w-3" />
                  <span className="uppercase tracking-wider">{thread.mode}</span>
                  <span className="mx-1">•</span>
                  <span>{new Date(thread.updated_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

function SparklesIcon(props: React.ComponentProps<'svg'>) {
  return (
    <svg 
      xmlns="http://www.w3.org/2000/svg" 
      width="24" 
      height="24" 
      viewBox="0 0 24 24" 
      fill="none" 
      stroke="currentColor" 
      strokeWidth="2" 
      strokeLinecap="round" 
      strokeLinejoin="round" 
      {...props}
    >
      <path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z" />
    </svg>
  );
}
