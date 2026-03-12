import { useState, memo } from 'react';
import { Loader2, ChevronDown, ChevronRight, AlertCircle, Wrench, Globe, Filter, Clock3 } from 'lucide-react';
import type { LLMEvent, ToolResultMetadata } from '@/types/llm';
import { WorkflowResultCard } from './WorkflowResultCard';

interface Props {
  call: LLMEvent;
  result?: LLMEvent;
}

export const ToolCallCard = memo(function ToolCallCard({ call, result }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const callContent = call.content as { id?: string; tool?: string; arguments?: Record<string, unknown> };

  // Directly render WorkflowResultCard for run_workflow calls
  if (callContent?.tool === 'run_workflow') {
    return <WorkflowResultCard call={call} result={result} />;
  }

  const resultContent = result?.content as { output?: unknown; error?: string; metadata?: ToolResultMetadata } | undefined;
  const metadata = resultContent?.metadata;

  const hasError = !!resultContent?.error;
  const isDone = !!result;
  const toolName = callContent?.tool || 'unknown';
  const toolLabel = getToolLabel(toolName);
  const ToolIcon = getToolIcon(toolName);
  const statusLabel = getStatusLabel(metadata, hasError, isDone);
  const elapsedLabel = formatElapsed(metadata?.elapsed_ms);

  return (
    <div className="rounded-xl border border-border/30 bg-card/50 overflow-hidden my-1 shadow-sm">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center gap-2 px-3 py-2 text-xs hover:bg-secondary/30 transition-colors"
      >
        {isOpen ? (
          <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />
        )}
        <ToolIcon className="w-3.5 h-3.5 text-primary" />
        <span className="font-medium text-foreground">{toolLabel}</span>
        <span className="font-mono text-[10px] text-muted-foreground">{toolName}</span>
        {elapsedLabel && (
          <span className="text-[10px] text-muted-foreground">{elapsedLabel}</span>
        )}
        {!isDone && <Loader2 className="w-3 h-3 animate-spin text-muted-foreground ml-auto" />}
        {isDone && !hasError && (
          <span className="ml-auto text-[10px] font-medium text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded">{statusLabel}</span>
        )}
        {hasError && (
          <span className="ml-auto flex items-center gap-1 text-[10px] font-medium text-red-400 bg-red-500/10 px-1.5 py-0.5 rounded">
            <AlertCircle className="w-2.5 h-2.5" /> {statusLabel}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="px-3 pb-3 space-y-2 border-t border-border/20">
          {metadata && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">
              <span className="rounded bg-black/5 px-1.5 py-0.5">{metadata.status}</span>
              {metadata.node_id && <span className="rounded bg-black/5 px-1.5 py-0.5">{metadata.node_id}</span>}
              {elapsedLabel && <span className="rounded bg-black/5 px-1.5 py-0.5">{elapsedLabel}</span>}
            </div>
          )}

          {/* Arguments */}
          <div className="mt-2">
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Arguments</span>
            <pre className="custom-scrollbar mt-1 text-xs bg-black/5 rounded-lg p-2 overflow-x-auto text-muted-foreground font-mono max-h-32 overflow-y-auto border border-border/40">
              {JSON.stringify(callContent?.arguments, null, 2)}
            </pre>
          </div>

          {/* Result */}
          {resultContent && (
            <div>
              <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">
                {hasError ? 'Error' : 'Output'}
              </span>
              <pre className={`custom-scrollbar mt-1 text-xs font-mono rounded-lg p-2 overflow-x-auto border border-border/40 max-h-48 overflow-y-auto ${hasError ? 'bg-red-500/5 text-red-400 border-red-500/20' : 'bg-black/5 text-muted-foreground'}`}>
                {hasError
                  ? resultContent.error
                  : JSON.stringify(resultContent.output, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
});

function getToolIcon(toolName: string) {
  switch (toolName) {
    case 'execute_http':
      return Globe;
    case 'execute_transform':
      return Filter;
    case 'execute_delay':
      return Clock3;
    default:
      return Wrench;
  }
}

function getToolLabel(toolName: string) {
  switch (toolName) {
    case 'execute_http':
      return 'HTTP Request';
    case 'execute_transform':
      return 'Transform';
    case 'execute_delay':
      return 'Delay';
    case 'list_workflows':
      return 'List Workflows';
    case 'run_workflow':
      return 'Run Workflow';
    default:
      return toolName.replaceAll('_', ' ');
  }
}

function getStatusLabel(metadata: ToolResultMetadata | undefined, hasError: boolean, isDone: boolean) {
  if (metadata?.status === 'timeout') {
    return 'timeout';
  }

  if (hasError) {
    return 'error';
  }

  if (isDone) {
    return 'completed';
  }

  return 'running';
}

function formatElapsed(elapsedMs?: number) {
  if (elapsedMs == null) {
    return null;
  }

  if (elapsedMs < 1000) {
    return `${elapsedMs} ms`;
  }

  return `${(elapsedMs / 1000).toFixed(elapsedMs >= 10000 ? 0 : 1)} s`;
}
