import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from 'react-query';
import {
  History,
  X,
  CheckCircle,
  XCircle,
  Clock,
  Loader2,
  ExternalLink,
  ChevronRight,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import apiClient from '@/lib/api';
import type { WorkflowRun, ExecuteWorkflowResponse } from '@/types/api';

interface RunsDrawerProps {
  workflowId: string | null;
  onViewRun: (run: ExecuteWorkflowResponse) => void;
}

function StatusIcon({ status }: { status: string }) {
  if (status === 'COMPLETED') return <CheckCircle className="w-4 h-4 text-primary" />;
  if (status === 'FAILED') return <XCircle className="w-4 h-4 text-error" />;
  if (status === 'RUNNING') return <Loader2 className="w-4 h-4 text-primary animate-spin" />;
  return <Clock className="w-4 h-4 text-on-surface-variant" />;
}

function toExecuteResponse(run: WorkflowRun): ExecuteWorkflowResponse {
  return {
    instance_id: run.instance_id,
    workflow_id: run.workflow_id,
    success: run.status === 'COMPLETED',
    status: run.status,
    node_outputs: run.node_outputs || {},
    node_statuses: run.node_statuses || {},
    error_message: run.error_message,
    execution_time_ms: run.duration_ms,
  };
}

export function RunsDrawer({ workflowId, onViewRun }: RunsDrawerProps) {
  const [isOpen, setIsOpen] = useState(false);

  const { data: runs, isLoading } = useQuery(
    ['canvasRuns', workflowId],
    () => apiClient.listWorkflowRuns(workflowId!),
    {
      enabled: !!workflowId && isOpen,
      refetchInterval: isOpen ? 8000 : false,
    }
  );

  const recentRuns = runs?.slice(0, 15) || [];

  return (
    <>
      {/* Toggle Button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={cn(
          'flex items-center gap-2 px-4 py-2.5 label-md transition-all',
          isOpen
            ? 'bg-primary/10 text-primary border border-primary'
            : 'bg-surface-container text-on-surface-variant hover:text-on-surface border border-outline-variant hover:border-outline'
        )}
        title="View Run History"
      >
        <History className="w-4 h-4" />
        Runs
        {recentRuns.length > 0 && (
          <span className="ml-1 px-1.5 py-0.5 bg-surface-container-high border border-outline text-xs text-on-surface">
            {recentRuns.length}
          </span>
        )}
      </button>

      {/* Drawer Panel via Portal to escape ReactFlow stacking context */}
      {isOpen && typeof document !== 'undefined' && createPortal(
        <div className="fixed top-0 right-0 h-full w-[380px] bg-surface-container border-l border-outline z-[1000] flex flex-col animate-in slide-in-from-right duration-300">
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-4 border-b border-outline">
            <div className="flex items-center gap-2.5">
              <History className="w-4.5 h-4.5 text-primary" />
              <h3 className="font-semibold text-on-surface text-sm tracking-wide">
                Run History
              </h3>
            </div>
            <button
              onClick={() => setIsOpen(false)}
              className="p-1.5 hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface transition-colors border border-transparent"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto">
            {isLoading && (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="w-6 h-6 text-primary animate-spin" />
              </div>
            )}

            {!isLoading && recentRuns.length === 0 && (
              <div className="flex flex-col items-center justify-center py-16 gap-3 px-6">
                <div className="p-3 bg-surface-container-high border border-outline">
                  <History className="w-6 h-6 text-on-surface-variant" />
                </div>
                <p className="text-on-surface-variant text-sm text-center">
                  No runs yet. Click <strong className="text-on-surface">Run Workflow</strong> to execute.
                </p>
              </div>
            )}

            {recentRuns.length > 0 && (
              <div className="divide-y divide-outline-variant border-y border-outline-variant">
                {recentRuns.map((run) => {
                  const startedAt = new Date(run.started_at);
                  const timeStr = startedAt.toLocaleTimeString('en-US', {
                    hour: '2-digit',
                    minute: '2-digit',
                  });
                  const dateStr = startedAt.toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                  });
                  const durationStr =
                    run.duration_ms < 1000
                      ? `${run.duration_ms}ms`
                      : `${(run.duration_ms / 1000).toFixed(1)}s`;

                  return (
                    <button
                      key={run.instance_id}
                      onClick={() => onViewRun(toExecuteResponse(run))}
                      className="w-full flex items-center gap-3 p-3 hover:bg-surface-container-high transition-all text-left group"
                    >
                      <StatusIcon status={run.status} />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <span
                            className={cn(
                              'text-xs font-semibold',
                              run.status === 'COMPLETED'
                                ? 'text-primary'
                                : run.status === 'FAILED'
                                  ? 'text-error'
                                  : 'text-on-surface-variant'
                            )}
                          >
                            {run.status}
                          </span>
                          <span className="text-[10px] text-on-surface-variant flex items-center gap-1">
                            <Clock className="w-2.5 h-2.5" />
                            {durationStr}
                          </span>
                        </div>
                        <p className="text-[11px] text-on-surface-variant mt-0.5">
                          {dateStr} at {timeStr}
                        </p>
                      </div>
                      <ChevronRight className="w-3.5 h-3.5 text-on-surface-variant group-hover:text-on-surface transition-colors" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Footer - View All */}
          {workflowId && recentRuns.length > 0 && (
            <div className="px-4 py-3 border-t border-outline">
              <a
                href={`/workflows/${workflowId}/runs`}
                className="flex items-center justify-center gap-2 w-full py-2.5 border border-primary text-primary hover:bg-primary/10 label-md transition-all"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                View All Runs
              </a>
            </div>
          )}
        </div>,
        document.body
      )}
    </>
  );
}
