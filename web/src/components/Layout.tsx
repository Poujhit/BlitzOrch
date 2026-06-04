import React, { useState, useEffect } from 'react';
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

  useEffect(() => {
    const handleOpenCreateThread = () => setIsCreateOpen(true);
    window.addEventListener('openCreateThread', handleOpenCreateThread);
    return () => window.removeEventListener('openCreateThread', handleOpenCreateThread);
  }, []);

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

      <div
        className={`fixed inset-y-0 flex flex-col z-50 w-72 shrink-0 bg-surface-container border-r border-outline transition-transform duration-500 ease-out lg:translate-x-0 lg:static lg:inset-0 overflow-hidden ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >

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
          <div className="flex items-center justify-between h-16 px-4 bg-surface-container border-b border-outline">
            <button
              onClick={() => setSidebarOpen(true)}
              className="p-2 text-on-surface-variant hover:text-on-surface transition-colors hover:bg-secondary/50"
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
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4 transition-opacity">
          <div className="w-full max-w-lg border border-outline bg-surface-container p-6 relative">
            <button 
              onClick={() => setIsCreateOpen(false)}
              className="absolute right-4 top-4 p-2 text-on-surface-variant hover:bg-secondary/20 hover:text-on-surface transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="mb-5">
              <div className="text-sm font-bold uppercase font-mono tracking-widest text-primary mb-2">New thread</div>
              <h2 className="text-3xl font-bold text-on-surface uppercase tracking-tight">Initiate Sequence</h2>
              <p className="mt-2 text-base text-on-surface-variant font-mono">
                Define the operational parameters for your new thread.
              </p>
            </div>

            <form onSubmit={handleCreateThread} className="space-y-5">
              <div className="space-y-2">
                <label className="text-sm font-bold text-on-surface uppercase tracking-widest" htmlFor="thread-title">
                  Title
                </label>
                <input
                  id="thread-title"
                  value={newThreadTitle}
                  onChange={(e) => setNewThreadTitle(e.target.value)}
                  placeholder="CLASSIFIED OPERATION"
                  className="w-full border border-outline-variant bg-surface-container-high px-4 py-3 text-base font-mono text-on-surface outline-none transition-colors focus:border-primary placeholder:text-on-surface-variant/50"
                  autoFocus
                />
              </div>

              <div className="space-y-3">
                <div className="text-sm font-bold text-on-surface uppercase tracking-widest">Mode</div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setNewThreadMode('orchestrator')}
                    className={`border px-4 py-4 text-left transition-all ${
                      newThreadMode === 'orchestrator'
                        ? 'border-primary bg-primary/10 shadow-[inset_2px_0_0_0_hsl(var(--primary))]'
                        : 'border-outline-variant bg-surface-container-high hover:border-outline hover:bg-surface-container-highest'
                    }`}
                  >
                    <div className="text-base font-bold font-mono uppercase tracking-wider text-on-surface">Orchestrator</div>
                    <div className="mt-2 text-sm font-mono leading-relaxed text-on-surface-variant">Solves tasks with direct tools & raw Python execution.</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewThreadMode('composer')}
                    className={`border px-4 py-4 text-left transition-all ${
                      newThreadMode === 'composer'
                        ? 'border-primary bg-primary/10 shadow-[inset_2px_0_0_0_hsl(var(--primary))]'
                        : 'border-outline-variant bg-surface-container-high hover:border-outline hover:bg-surface-container-highest'
                    }`}
                  >
                    <div className="text-base font-bold font-mono uppercase tracking-wider text-on-surface">Composer</div>
                    <div className="mt-2 text-sm font-mono leading-relaxed text-on-surface-variant">Designs logical DAG workflows from intent.</div>
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-6 mt-6">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="border border-outline px-5 py-2.5 text-base font-bold font-mono text-on-surface-variant transition-colors hover:bg-surface-container-high hover:text-on-surface uppercase tracking-wider"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createThreadMutation.isLoading}
                  className="inline-flex items-center justify-center min-w-[120px] gap-2 border border-primary bg-primary px-5 py-2.5 text-base font-bold text-on-primary transition-colors hover:bg-primary-dim disabled:opacity-60 uppercase font-mono tracking-wider"
                >
                  {createThreadMutation.isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Initiate
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
