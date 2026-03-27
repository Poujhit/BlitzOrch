import React, { useMemo } from 'react';
import { Archive, RotateCcw, Edit2, Trash2 } from 'lucide-react';
import type { LLMThread, LLMThreadDetail } from '@/types/llm';

interface ContextPaneProps {
  selectedThread: LLMThread | null;
  threadDetail?: LLMThreadDetail | null;
  onRenameThread: () => void;
  onArchiveToggle: () => void;
  onDeleteThread: () => void;
}

export function ContextPane({
  selectedThread,
  threadDetail,
  onRenameThread,
  onArchiveToggle,
  onDeleteThread,
}: ContextPaneProps) {
  const previewCount = useMemo(
    () =>
      (threadDetail?.messages ?? [])
        .map((message) => message.metadata?.preview)
        .filter((preview) => Boolean(preview)).length,
    [threadDetail?.messages]
  );

  return (
    <div className="flex h-full flex-col bg-surface-container">
      <div className="border-b border-outline bg-surface-container-high p-5">
        {selectedThread ? (
          <>
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-primary">
                  <span>Thread Context</span>
                  <span className={`px-1.5 py-0.5 text-[9px] border ${
                    selectedThread.mode === 'orchestrator' ? 'border-primary/50 text-primary bg-primary/10' : 'border-secondary/50 text-secondary bg-secondary/10'
                  }`}>
                    {selectedThread.mode}
                  </span>
                </div>
                <h2 className="break-words pr-2 text-base font-semibold leading-tight text-foreground">
                  {selectedThread.title}
                </h2>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 text-xs">
              <span className={`border px-2 py-1 uppercase font-mono text-[10px] tracking-wider ${
                selectedThread.status === 'active' ? 'border-primary bg-primary/10 text-primary' : 'border-outline bg-surface-container text-on-surface-variant'
              }`}>
                {selectedThread.status === 'active' ? 'Active' : 'Archived'}
              </span>
              <span className="flex items-center gap-1 border border-outline bg-surface-container px-2 py-1 text-on-surface-variant uppercase font-mono text-[10px] tracking-wider">
                <span className="opacity-70">Updated</span> {new Date(selectedThread.updated_at).toLocaleDateString()}
              </span>
              <span className="border border-outline bg-surface-container px-2 py-1 text-on-surface-variant uppercase font-mono text-[10px] tracking-wider">
                {previewCount} workflow previews
              </span>
            </div>

            <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
              {selectedThread.mode === 'composer'
                ? 'Composer threads build reusable workflows from direct requests or handoff context, show the exact workflow config in chat, and save only after explicit user confirmation.'
                : 'Orchestrator threads solve tasks directly, reuse prior workflow context on follow-ups, and only create composer handoffs when you explicitly ask to turn solved work into a workflow.'}
            </p>
          </>
        ) : (
          <div className="text-center">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-dashed border-border/50 bg-card/30">
              <span className="text-xl">✨</span>
            </div>
            <p className="text-sm font-medium text-foreground">Thread Context</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground/70">
              Select a thread to inspect its metadata and manage thread controls.
            </p>
          </div>
        )}
      </div>

      <div className="custom-scrollbar flex-1 space-y-4 overflow-y-auto p-4">
        {selectedThread ? (
          <div className="border border-outline bg-surface-container p-4">
            <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              Mode Behavior
            </div>
            <div className="mt-3 space-y-3 text-sm leading-relaxed text-muted-foreground">
              {selectedThread.mode === 'composer' ? (
                <>
                  <p>Reuse saved workflows, library assets, and built-in nodes before generating Python.</p>
                  <p>Show the workflow preview in chat, then save directly when the user explicitly says to save it.</p>
                </>
              ) : (
                <>
                  <p>Solve requests directly with available tools and reuse prior workflow context on follow-ups.</p>
                  <p>Run saved workflows directly when the user explicitly asks to execute them.</p>
                </>
              )}
            </div>
          </div>
        ) : null}
      </div>

      {selectedThread ? (
        <div className="relative z-10 space-y-2 border-t border-outline bg-surface-container-highest p-4">
          <button
            onClick={onRenameThread}
            className="group flex w-full items-center justify-between px-3 py-2 label-md transition-colors hover:bg-secondary/20 hover:text-on-surface border border-transparent hover:border-outline-variant"
          >
            <span className="flex items-center gap-2.5">
              <Edit2 className="h-4 w-4 text-muted-foreground transition-colors group-hover:text-foreground" />
              Rename Thread
            </span>
          </button>
          <button
            onClick={onArchiveToggle}
            className="group flex w-full items-center justify-between px-3 py-2 label-md transition-colors hover:bg-secondary/20 hover:text-on-surface border border-transparent hover:border-outline-variant"
          >
            <span className="flex items-center gap-2.5">
              {selectedThread.status === 'active' ? (
                <Archive className="h-4 w-4 text-muted-foreground transition-colors group-hover:text-amber-500" />
              ) : (
                <RotateCcw className="h-4 w-4 text-muted-foreground transition-colors group-hover:text-emerald-500" />
              )}
              {selectedThread.status === 'active' ? 'Archive Thread' : 'Restore Thread'}
            </span>
          </button>
          <button
            onClick={onDeleteThread}
            className="group flex w-full items-center justify-between px-3 py-2 label-md text-error transition-colors hover:bg-error-container/20 hover:text-error border border-transparent hover:border-error"
          >
            <span className="flex items-center gap-2.5">
              <Trash2 className="h-4 w-4" />
              Delete Permanently
            </span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
