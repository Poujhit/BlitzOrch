import React, { useState } from 'react';
import { Outlet, useLocation, useNavigate, useMatch } from 'react-router-dom';
import { Menu, X, Loader2 } from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from 'react-query';
import toast from 'react-hot-toast';

import apiClient from '@/lib/api';
import type { LLMThreadMode } from '@/types/llm';
import { ThreadRail } from '@/components/chat-workspace/ThreadRail';

export function Layout() {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Thread Creation Modal State
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newThreadTitle, setNewThreadTitle] = useState('');
  const [newThreadMode, setNewThreadMode] = useState<LLMThreadMode>('orchestrator');

  // Thread Data
  const { data: threads = [], isLoading: threadsLoading } = useQuery(
    ['llmThreads'],
    () => apiClient.listLLMThreads()
  );

  const activeThreads = threads.filter((thread) => thread.status === 'active');
  const archivedThreads = threads.filter((thread) => thread.status === 'archived');

  // Determine active thread from URL
  const match = useMatch('/chat/:threadId');
  const selectedThreadId = match?.params.threadId;

  // Mutations
  const createThreadMutation = useMutation(
    (payload: { title: string; mode: LLMThreadMode }) => apiClient.createLLMThread(payload),
    {
      onSuccess: async (thread) => {
        await queryClient.invalidateQueries(['llmThreads']);
        setIsCreateOpen(false);
        setNewThreadTitle('');
        setNewThreadMode('orchestrator');
        navigate(`/chat/${thread.id}`);
        setSidebarOpen(false); // Close mobile sidebar on navigate
      },
      onError: (error: any) => {
        const msg = error.response?.data?.message || error.message || 'Failed to create thread';
        toast.error(msg);
      },
    }
  );

  const handleCreateThread = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newThreadTitle.trim();
    if (!title) {
      toast.error('Thread title is required');
      return;
    }

    createThreadMutation.mutate({
      title,
      mode: newThreadMode,
    });
  };

  return (
    <div className="h-screen flex overflow-hidden bg-background">
      {/* Sidebar Overlay for Mobile */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Global Sidebar (Unifies ThreadRail) */}
      <div
        className={`fixed inset-y-0 flex flex-col z-50 w-72 shrink-0 bg-gradient-to-b from-card/80 to-background/95 backdrop-blur-xl border-r border-border/30 transition-transform duration-500 ease-out lg:translate-x-0 lg:static lg:inset-0 shadow-2xl overflow-hidden ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Glow effect */}
        <div className="absolute top-0 left-0 w-full h-full pointer-events-none -z-10">
          <div className="absolute -top-[10%] -left-[20%] w-[140%] h-[40%] bg-primary/10 rounded-full blur-[80px]" />
        </div>

        {/* The ThreadRail Component handles everything inside the sidebar */}
        <div className="flex-1 w-full h-full relative z-10">
            <ThreadRail
              activeThreads={activeThreads}
              archivedThreads={archivedThreads}
              selectedThreadId={selectedThreadId}
              threadsLoading={threadsLoading}
              onSelectThread={(id) => {
                navigate(`/chat/${id}`);
                setSidebarOpen(false);
              }}
              onCreateOpen={() => setIsCreateOpen(true)}
            />
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex flex-col w-0 flex-1 overflow-hidden">
        {/* Mobile header */}
        <div className="lg:hidden sticky top-0 z-30">
          <div className="flex items-center justify-between h-16 px-4 bg-card/80 backdrop-blur-xl border-b border-border/30">
            <button
              onClick={() => setSidebarOpen(true)}
              className="p-2 text-muted-foreground hover:text-foreground transition-colors hover:bg-secondary/50 rounded-lg"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold tracking-tight text-foreground">BlitzOrch</h1>
            </div>
            <div className="w-9"></div> {/* Spacer for centering */}
          </div>
        </div>

        {/* Page content (Outlet) */}
        {/* Changed padding/overflow here to allow ChatPage 3-pane to handle its own layout or standard pages to scroll normally */}
        <main className="flex-1 min-h-0 relative flex flex-col focus:outline-none bg-background">
          {location.pathname.startsWith('/chat') ? (
            <Outlet />
          ) : (
            <div className="flex-1 overflow-y-auto w-full">
              <div className="max-w-7xl mx-auto w-full">
                <Outlet />
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Global Thread Creation Modal */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm transition-opacity">
          <div className="w-full max-w-lg rounded-[1.5rem] border border-border/40 bg-background p-6 shadow-2xl relative">
            <button 
              onClick={() => setIsCreateOpen(false)}
              className="absolute right-4 top-4 p-2 text-muted-foreground hover:bg-secondary/50 rounded-full"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="mb-5">
              <div className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">New thread</div>
              <h2 className="mt-2 text-2xl font-semibold text-foreground">Create a persistent chat thread</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Choose a title and fixed mode. Composer drafts reusable workflows from intent; orchestrator focuses on running work.
              </p>
            </div>

            <form onSubmit={handleCreateThread} className="space-y-5">
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground" htmlFor="thread-title">
                  Title
                </label>
                <input
                  id="thread-title"
                  value={newThreadTitle}
                  onChange={(e) => setNewThreadTitle(e.target.value)}
                  placeholder="Quarterly planning thread"
                  className="w-full rounded-2xl border border-border/50 bg-card/70 px-4 py-3 text-sm text-foreground outline-none transition-colors focus:border-primary/40"
                  autoFocus
                />
              </div>

              <div className="space-y-2">
                <div className="text-sm font-medium text-foreground">Mode</div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setNewThreadMode('orchestrator')}
                    className={`rounded-2xl border px-4 py-4 text-left transition-colors ${
                      newThreadMode === 'orchestrator'
                        ? 'border-primary/40 bg-primary/10'
                        : 'border-border/50 bg-card/60 hover:border-primary/25 hover:bg-card'
                    }`}
                  >
                    <div className="text-sm font-semibold text-foreground">Orchestrator</div>
                    <div className="mt-1 text-sm leading-relaxed text-muted-foreground">Uses the workflow-aware agent path, resumes with compact saved thread memory, prefers saved workflows/library assets first, and can do read-only web search/page reading when needed.</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewThreadMode('composer')}
                    className={`rounded-2xl border px-4 py-4 text-left transition-colors ${
                      newThreadMode === 'composer'
                        ? 'border-primary/40 bg-primary/10'
                        : 'border-border/50 bg-card/60 hover:border-primary/25 hover:bg-card'
                    }`}
                  >
                    <div className="text-sm font-semibold text-foreground">Composer</div>
                    <div className="mt-1 text-sm leading-relaxed text-muted-foreground">Inspects saved workflows, library assets, and built-ins first, then drafts a validated workflow artifact without saving or running it by default.</div>
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-border/20">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="rounded-2xl border border-border/50 px-5 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createThreadMutation.isLoading}
                  className="inline-flex items-center justify-center min-w-[120px] gap-2 rounded-2xl bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60"
                >
                  {createThreadMutation.isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Start Chat
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
