import React from 'react';
import { Archive, RotateCcw, Edit2, Trash2 } from 'lucide-react';
import type { LLMThread } from '@/types/llm';

interface ContextPaneProps {
  selectedThread: LLMThread | null;
  onRenameThread: () => void;
  onArchiveToggle: () => void;
  onDeleteThread: () => void;
}

export function ContextPane({
  selectedThread,
  onRenameThread,
  onArchiveToggle,
  onDeleteThread,
}: ContextPaneProps) {
  return (
    <div className="flex flex-col h-full bg-card/10">
      {/* Header Info */}
      <div className="p-5 border-b border-border/20 backdrop-blur-md bg-background/40">
        {selectedThread ? (
          <>
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-primary mb-1.5 flex items-center gap-1.5">
                  <span>Thread Context</span>
                  <span className={`px-1.5 py-0.5 rounded shadow-sm text-[9px] ${
                    selectedThread.mode === 'orchestrator' ? 'bg-indigo-500/20 text-indigo-400' : 'bg-amber-500/20 text-amber-400'
                  }`}>
                    {selectedThread.mode}
                  </span>
                </div>
                <h2 className="text-base font-semibold text-foreground leading-tight break-words pr-2">
                  {selectedThread.title}
                </h2>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 text-xs">
              <span className={`px-2 py-1 rounded-md border ${
                selectedThread.status === 'active' ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-500' : 'bg-muted border-border/50 text-muted-foreground'
              }`}>
                {selectedThread.status === 'active' ? 'Active' : 'Archived'}
              </span>
              <span className="px-2 py-1 rounded-md border border-border/40 bg-card/50 text-muted-foreground flex items-center gap-1">
                <span className="opacity-70">Updated</span> {new Date(selectedThread.updated_at).toLocaleDateString()}
              </span>
            </div>

            <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
              {selectedThread.mode === 'composer'
                ? 'Composer threads stay draft-first: inspect reusable assets, ask for missing inputs only when needed, and return workflow drafts without silently saving or running them.'
                : 'Orchestrator threads stay action-first: prefer saved workflows and reusable assets, then execute the simplest tool path needed to complete the task.'}
            </p>
          </>
        ) : (
          <div className="text-center">
            <div className="w-12 h-12 rounded-full border border-dashed border-border/50 bg-card/30 flex items-center justify-center mb-4 mx-auto">
              <span className="text-xl">✨</span>
            </div>
            <p className="text-sm font-medium text-foreground">Thread Context</p>
            <p className="text-xs mt-1 leading-relaxed text-muted-foreground/70">
              Select a thread to inspect its metadata and manage its lifecycle.
            </p>
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-6">
        {/* Placeholder: Approvals */}
        <div className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground/80 flex items-center gap-2">
            <div className="w-2 h-2 rounded bg-orange-400/50" />
            Approvals
          </h3>
          <div className="rounded-xl border border-dashed border-border/40 bg-card/20 p-4 text-center">
            <p className="text-xs text-muted-foreground/60 italic">No pending human approvals</p>
          </div>
        </div>

        {/* Placeholder: Recent Runs */}
        <div className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground/80 flex items-center gap-2">
            <div className="w-2 h-2 rounded bg-emerald-400/50" />
            Recent Activity
          </h3>
          <div className="rounded-xl border border-dashed border-border/40 bg-card/20 p-4 text-center">
            <p className="text-xs text-muted-foreground/60 italic">Workflow run history will appear here</p>
          </div>
        </div>
      </div>

      {/* Actions Footer */}
      {selectedThread ? (
        <div className="p-4 border-t border-border/20 bg-card/30 space-y-2 relative z-10 shadow-[0_-10px_30px_-15px_rgba(0,0,0,0.3)]">
          <button
            onClick={onRenameThread}
            className="w-full flex items-center justify-between px-3 py-2 text-sm text-foreground hover:bg-secondary/60 rounded-lg transition-colors group"
          >
            <span className="flex items-center gap-2.5">
              <Edit2 className="w-4 h-4 text-muted-foreground group-hover:text-foreground transition-colors" />
              Rename Thread
            </span>
          </button>
          <button
            onClick={onArchiveToggle}
            className="w-full flex items-center justify-between px-3 py-2 text-sm text-foreground hover:bg-secondary/60 rounded-lg transition-colors group"
          >
            <span className="flex items-center gap-2.5">
              {selectedThread.status === 'active' ? (
                <Archive className="w-4 h-4 text-muted-foreground group-hover:text-amber-500 transition-colors" />
              ) : (
                <RotateCcw className="w-4 h-4 text-muted-foreground group-hover:text-emerald-500 transition-colors" />
              )}
              {selectedThread.status === 'active' ? 'Archive Thread' : 'Restore Thread'}
            </span>
          </button>
          <button
            onClick={onDeleteThread}
            className="w-full flex items-center justify-between px-3 py-2 text-sm text-destructive/80 hover:text-destructive hover:bg-destructive/10 rounded-lg transition-colors group"
          >
            <span className="flex items-center gap-2.5">
              <Trash2 className="w-4 h-4" />
              Delete Permanently
            </span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
