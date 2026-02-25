import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from 'react-query';
import {
  ArrowLeft,
  CheckCircle,
  XCircle,
  Clock,
  Activity,
  FileJson,
  ChevronDown,
  ChevronRight,
  Loader2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import apiClient from '@/lib/api';
import type { WorkflowRun } from '@/types/api';

function StatusBadge({ status }: { status: string }) {
  const isSuccess = status === 'COMPLETED';
  const isFailed = status === 'FAILED';
  const isRunning = status === 'RUNNING';

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold tracking-wide',
        isSuccess && 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20',
        isFailed && 'bg-red-500/15 text-red-400 border border-red-500/20',
        isRunning && 'bg-blue-500/15 text-blue-400 border border-blue-500/20',
        !isSuccess && !isFailed && !isRunning && 'bg-white/5 text-white/50 border border-white/10'
      )}
    >
      {isSuccess && <CheckCircle className="w-3 h-3" />}
      {isFailed && <XCircle className="w-3 h-3" />}
      {isRunning && <Loader2 className="w-3 h-3 animate-spin" />}
      {status}
    </span>
  );
}

function JsonView({ data }: { data: unknown }) {
  return (
    <pre className="p-4 text-sm font-mono text-[#d4d4d4] whitespace-pre-wrap break-words leading-relaxed bg-[#1e1e1e] rounded-xl border border-white/5">
      {JSON.stringify(data, null, 2)}
    </pre>
  );
}

function RunDetailPanel({ run }: { run: WorkflowRun }) {
  const [activeTab, setActiveTab] = useState<'outputs' | 'statuses' | 'raw'>('outputs');

  const tabs = [
    { id: 'outputs' as const, label: 'Outputs', icon: FileJson },
    { id: 'statuses' as const, label: 'Node Statuses', icon: Activity },
    { id: 'raw' as const, label: 'Raw', icon: FileJson },
  ];

  return (
    <div className="mt-4 rounded-xl border border-white/5 overflow-hidden bg-[#161616] animate-in slide-in-from-top-2 duration-200">
      {/* Error Banner */}
      {run.status === 'FAILED' && run.error_message && (
        <div className="p-3 bg-red-500/10 border-b border-red-500/20 text-red-400 text-sm font-medium px-4">
          Error: {run.error_message}
        </div>
      )}

      {/* Tabs */}
      <div className="flex border-b border-white/5">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors',
                activeTab === tab.id
                  ? 'border-cyan-500 text-white bg-cyan-500/5'
                  : 'border-transparent text-white/40 hover:text-white/70 hover:bg-white/5'
              )}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Content */}
      <div className="p-4 max-h-[400px] overflow-auto">
        {activeTab === 'outputs' && <JsonView data={run.node_outputs || {}} />}
        {activeTab === 'statuses' && <JsonView data={run.node_statuses || {}} />}
        {activeTab === 'raw' && <JsonView data={run} />}
      </div>
    </div>
  );
}

function RunRow({ run }: { run: WorkflowRun }) {
  const [expanded, setExpanded] = useState(false);

  const startedAt = new Date(run.started_at);
  const formattedDate = startedAt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const formattedTime = startedAt.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const durationStr =
    run.duration_ms < 1000
      ? `${run.duration_ms}ms`
      : `${(run.duration_ms / 1000).toFixed(2)}s`;

  return (
    <div className="border border-white/5 rounded-2xl overflow-hidden bg-[#1c1c1f] hover:border-white/10 transition-all duration-200">
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center justify-between p-4 text-left group"
      >
        <div className="flex items-center gap-4 flex-1 min-w-0">
          <div className="text-white/30 transition-transform duration-200">
            {expanded ? (
              <ChevronDown className="w-4 h-4" />
            ) : (
              <ChevronRight className="w-4 h-4" />
            )}
          </div>
          <StatusBadge status={run.status} />
          <div className="flex flex-col min-w-0">
            <span className="text-sm font-mono text-white/60 truncate">
              {run.instance_id}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-6 text-sm text-white/40 flex-shrink-0">
          <span className="flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            {durationStr}
          </span>
          <span className="text-white/30">
            {formattedDate} {formattedTime}
          </span>
        </div>
      </button>

      {expanded && (
        <div className="px-4 pb-4">
          <RunDetailPanel run={run} />
        </div>
      )}
    </div>
  );
}

export default function WorkflowRunsPage() {
  const { workflowId } = useParams<{ workflowId: string }>();
  const navigate = useNavigate();

  const { data: runs, isLoading, error } = useQuery(
    ['workflowRuns', workflowId],
    () => apiClient.listWorkflowRuns(workflowId!),
    { enabled: !!workflowId, refetchInterval: 10000 }
  );

  const workflowName = runs?.[0]?.workflow_name || workflowId || 'Workflow';

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex items-center gap-4">
        <button
          onClick={() => navigate(-1)}
          className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-white/60 hover:text-white transition-all border border-white/5"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            Run History
          </h1>
          <p className="text-sm text-white/40 mt-0.5">
            {workflowName} — {runs?.length ?? 0} run{(runs?.length ?? 0) !== 1 ? 's' : ''}
          </p>
        </div>
      </div>

      {/* Loading */}
      {isLoading && (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-8 h-8 text-cyan-500 animate-spin" />
        </div>
      )}

      {/* Error */}
      {!!error && (
        <div className="p-4 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 text-sm">
          Failed to load runs. Please try again.
        </div>
      )}

      {/* Empty State */}
      {!isLoading && !error && runs?.length === 0 && (
        <div className="flex flex-col items-center justify-center py-20 gap-4">
          <div className="p-4 rounded-full bg-white/5">
            <Activity className="w-8 h-8 text-white/20" />
          </div>
          <div className="text-center">
            <p className="text-white/60 font-medium">No runs yet</p>
            <p className="text-sm text-white/30 mt-1">
              Run this workflow to see execution history here.
            </p>
          </div>
        </div>
      )}

      {/* Runs List */}
      {runs && runs.length > 0 && (
        <div className="space-y-3">
          {runs.map((run) => (
            <RunRow key={run.instance_id} run={run} />
          ))}
        </div>
      )}
    </div>
  );
}
