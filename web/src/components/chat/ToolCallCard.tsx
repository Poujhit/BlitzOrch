import { useState, memo } from 'react';
import { Loader2, ChevronDown, ChevronRight, AlertCircle, AlertTriangle, Wrench, Globe, Filter, Clock3, Code2, GitBranch, Search, PlayCircle, Save } from 'lucide-react';
import type { LLMEvent, ToolResultMetadata } from '@/types/llm';
import { CodeCard } from './CodeCard';

interface Props {
  call: LLMEvent;
  result?: LLMEvent;
  lifecycleEvents?: LLMEvent[];
}

export const ToolCallCard = memo(function ToolCallCard({
  call,
  result,
  lifecycleEvents,
}: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const callContent = call.content as { id?: string; tool?: string; arguments?: Record<string, unknown> };

  if (callContent?.tool === 'generate_and_run_python_node') {
    return <CodeCard call={call} result={result} lifecycleEvents={lifecycleEvents} />;
  }

  const resultContent = result?.content as { output?: unknown; error?: string; metadata?: ToolResultMetadata } | undefined;
  const metadata = resultContent?.metadata;

  const hasError = !!resultContent?.error;
  const hasPartialOutput = hasError && resultContent?.output != null;
  const isDone = !!result;
  const toolName = callContent?.tool || 'unknown';
  const toolLabel = getToolLabel(toolName);
  const ToolIcon = getToolIcon(toolName);
  const statusLabel = getStatusLabel(metadata, resultContent?.error, hasError, isDone);
  const statusTone = getStatusTone(resultContent?.error);
  const elapsedLabel = formatElapsed(metadata?.elapsed_ms);
  const customOutput = !hasError ? renderToolOutput(toolName, resultContent?.output) : null;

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
          <span className={`ml-auto flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded ${statusTone.className}`}>
            {statusTone.icon === 'warning' ? <AlertTriangle className="w-2.5 h-2.5" /> : <AlertCircle className="w-2.5 h-2.5" />} {statusLabel}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="px-3 pb-3 space-y-2 border-t border-border/20">
          {metadata && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">
              <span className="rounded bg-black/5 px-1.5 py-0.5">{metadata.status}</span>
              {metadata.node_id && <span className="rounded bg-black/5 px-1.5 py-0.5">{metadata.node_id}</span>}
              {metadata.reuse_source_type && (
                <span className="rounded bg-cyan-500/10 px-1.5 py-0.5 text-cyan-300">
                  {formatReuseLabel(metadata.reuse_source_type)}
                  {metadata.reuse_source_name ? ` · ${metadata.reuse_source_name}` : ''}
                </span>
              )}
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
              {hasError ? (
                <pre className="custom-scrollbar mt-1 max-h-48 overflow-y-auto overflow-x-auto rounded-lg border border-red-500/20 bg-red-500/5 p-2 font-mono text-xs text-red-400">
                  {resultContent.error}
                </pre>
              ) : customOutput ? (
                <div className="mt-1">{customOutput}</div>
              ) : (
                <pre className="custom-scrollbar mt-1 max-h-48 overflow-y-auto overflow-x-auto rounded-lg border border-border/40 bg-black/5 p-2 font-mono text-xs text-muted-foreground">
                  {JSON.stringify(resultContent.output, null, 2)}
                </pre>
              )}
            </div>
          )}

          {hasPartialOutput && (
            <div>
              <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Partial Output</span>
              <pre className="custom-scrollbar mt-1 text-xs bg-black/5 rounded-lg p-2 overflow-x-auto text-muted-foreground font-mono max-h-48 overflow-y-auto border border-border/40">
                {JSON.stringify(resultContent.output, null, 2)}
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
    case 'web_search':
      return Search;
    case 'list_library_assets':
    case 'get_library_asset':
      return Wrench;
    case 'get_workflow_definition':
      return GitBranch;
    case 'list_node_types':
      return Filter;
    case 'preview_workflow':
      return GitBranch;
    case 'run_workflow':
      return PlayCircle;
    case 'save_workflow':
    case 'update_workflow':
      return Save;
    case 'handoff_to_composer':
      return GitBranch;
    case 'fetch_webpage':
    case 'read_webpage':
      return Globe;
    case 'execute_python':
      return Code2;
    case 'execute_transform':
      return Filter;
    case 'execute_conditional':
      return GitBranch;
    case 'generate_and_run_python_node':
      return Code2;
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
    case 'web_search':
      return 'Web Search';
    case 'list_library_assets':
      return 'List Library Assets';
    case 'get_library_asset':
      return 'Get Library Asset';
    case 'get_workflow_definition':
      return 'Inspect Workflow';
    case 'list_node_types':
      return 'Built-in Node Types';
    case 'preview_workflow':
      return 'Workflow Preview';
    case 'save_workflow':
      return 'Save Workflow';
    case 'update_workflow':
      return 'Update Workflow';
    case 'run_workflow':
      return 'Run Workflow';
    case 'handoff_to_composer':
      return 'Composer Handoff';
    case 'fetch_webpage':
      return 'Fetch Webpage';
    case 'read_webpage':
      return 'Read Webpage';
    case 'execute_python':
      return 'Python';
    case 'execute_transform':
      return 'Transform';
    case 'execute_conditional':
      return 'Conditional';
    case 'generate_and_run_python_node':
      return 'Generated Python';
    case 'execute_delay':
      return 'Delay';
    case 'list_workflows':
      return 'List Workflows';
    default:
      return toolName.replaceAll('_', ' ');
  }
}

function getStatusLabel(metadata: ToolResultMetadata | undefined, error: string | undefined, hasError: boolean, isDone: boolean) {
  if (isWorkerUnavailableError(metadata, error, hasError)) {
    return 'worker unavailable';
  }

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

function getStatusTone(error?: string) {
  if (isWorkerUnavailableMessage(error)) {
    return {
      className: 'text-amber-500 bg-amber-500/10',
      icon: 'warning' as const,
    };
  }

  return {
    className: 'text-red-400 bg-red-500/10',
    icon: 'error' as const,
  };
}

function isWorkerUnavailableError(metadata: ToolResultMetadata | undefined, error: string | undefined, hasError: boolean) {
  if (!hasError) {
    return false;
  }

  return (metadata?.node_type === 'python' || metadata?.node_type === 'conditional') && isWorkerUnavailableMessage(error);
}

function formatReuseLabel(sourceType: ToolResultMetadata['reuse_source_type']) {
  switch (sourceType) {
    case 'saved_workflow':
      return 'reused workflow';
    case 'library_node':
      return 'reused library node template';
    case 'library_workflow':
      return 'reused library workflow template';
    default:
      return sourceType ?? 'reused asset';
  }
}

function isWorkerUnavailableMessage(error?: string) {
  if (!error) {
    return false;
  }

  const normalized = error.toLowerCase();
  return normalized.includes('no connected nats worker');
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

function renderToolOutput(toolName: string, output: unknown) {
  if (!output || typeof output !== 'object') {
    return null;
  }

  if (toolName === 'web_search') {
    return renderWebSearchOutput(output as Record<string, unknown>);
  }

  if (toolName === 'fetch_webpage' || toolName === 'read_webpage') {
    return renderWebpageOutput(output as Record<string, unknown>);
  }

  if (toolName === 'save_workflow' || toolName === 'update_workflow') {
    return renderSaveWorkflowOutput(output as Record<string, unknown>);
  }

  if (toolName === 'run_workflow') {
    return renderRunWorkflowOutput(output as Record<string, unknown>);
  }

  return null;
}

function renderSaveWorkflowOutput(output: Record<string, unknown>) {
  const workflowName = typeof output.workflow_name === 'string' ? output.workflow_name : '';
  const workflowId = typeof output.workflow_id === 'string' ? output.workflow_id : '';
  const action = typeof output.action === 'string' ? output.action : 'saved';
  const headlineAction = action === 'updated' ? 'updated' : 'saved';

  return (
    <div className="space-y-2 rounded-lg border border-border/40 bg-black/5 p-3">
      <div className="text-sm font-medium text-foreground">
        {workflowName || workflowId || 'Workflow'} {headlineAction}
      </div>
      <div className="flex flex-wrap gap-2 text-[11px]">
        <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-emerald-300">
          {action}
        </span>
        {workflowId ? (
          <span className="rounded-full border border-border/40 bg-background/80 px-2.5 py-1 text-muted-foreground">
            {workflowId}
          </span>
        ) : null}
      </div>
    </div>
  );
}

function renderRunWorkflowOutput(output: Record<string, unknown>) {
  const workflowId = typeof output.workflow_id === 'string' ? output.workflow_id : '';
  const instanceId = typeof output.instance_id === 'string' ? output.instance_id : '';
  const status = typeof output.status === 'string' ? output.status : '';
  const nodeOutputs = output.node_outputs && typeof output.node_outputs === 'object' ? output.node_outputs : null;

  return (
    <div className="space-y-3 rounded-lg border border-border/40 bg-black/5 p-3">
      <div className="flex flex-wrap gap-2 text-[11px]">
        {workflowId ? (
          <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 text-cyan-300">
            {workflowId}
          </span>
        ) : null}
        {instanceId ? (
          <span className="rounded-full border border-border/40 bg-background/80 px-2.5 py-1 text-muted-foreground">
            run {instanceId}
          </span>
        ) : null}
        {status ? (
          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-emerald-300">
            {status}
          </span>
        ) : null}
      </div>

      {nodeOutputs ? (
        <div>
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Node Outputs</div>
          <pre className="custom-scrollbar max-h-48 overflow-y-auto overflow-x-auto rounded-lg border border-border/40 bg-background/70 p-2 font-mono text-xs text-muted-foreground">
            {JSON.stringify(nodeOutputs, null, 2)}
          </pre>
        </div>
      ) : null}
    </div>
  );
}

function renderWebSearchOutput(output: Record<string, unknown>) {
  const query = typeof output.query === 'string' ? output.query : '';
  const provider = typeof output.provider === 'string' ? output.provider : '';
  const results = Array.isArray(output.results) ? output.results : [];

  return (
    <div className="space-y-2 rounded-lg border border-border/40 bg-black/5 p-3">
      <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
        {query ? <span className="font-medium text-foreground">Query: {query}</span> : null}
        {provider ? <span className="rounded bg-background/80 px-1.5 py-0.5 uppercase">{provider}</span> : null}
      </div>
      {results.length > 0 ? (
        <div className="space-y-2">
          {results.map((item, index) => {
            const result = item as Record<string, unknown>;
            const title = typeof result.title === 'string' ? result.title : `Result ${index + 1}`;
            const href = typeof result.url === 'string' ? result.url : '';
            const snippet = typeof result.snippet === 'string' ? result.snippet : '';
            return (
              <div key={`${href}-${index}`} className="rounded-lg border border-border/30 bg-background/60 p-2">
                {href ? (
                  <a href={href} target="_blank" rel="noreferrer" className="text-sm font-medium text-primary hover:underline break-words">
                    {title}
                  </a>
                ) : (
                  <div className="text-sm font-medium text-foreground">{title}</div>
                )}
                {href ? <div className="mt-1 break-all font-mono text-[11px] text-muted-foreground">{href}</div> : null}
                {snippet ? <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{snippet}</p> : null}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="text-xs text-muted-foreground">No search results returned.</div>
      )}
    </div>
  );
}

function renderWebpageOutput(output: Record<string, unknown>) {
  const title = typeof output.title === 'string' ? output.title : '';
  const href = typeof output.url === 'string' ? output.url : '';
  const summary = typeof output.summary === 'string' ? output.summary : '';
  const content = typeof output.content === 'string' ? output.content : '';
  const truncated = Boolean(output.truncated);

  return (
    <div className="space-y-2 rounded-lg border border-border/40 bg-black/5 p-3">
      {title ? <div className="text-sm font-medium text-foreground">{title}</div> : null}
      {href ? (
        <a href={href} target="_blank" rel="noreferrer" className="block break-all font-mono text-[11px] text-primary hover:underline">
          {href}
        </a>
      ) : null}
      {summary ? <p className="text-xs leading-relaxed text-muted-foreground">{summary}</p> : null}
      {content ? (
        <div className="rounded-lg border border-border/30 bg-background/70 p-2">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Extracted Content{truncated ? ' (trimmed)' : ''}
          </div>
          <pre className="custom-scrollbar mt-2 max-h-40 overflow-y-auto whitespace-pre-wrap font-mono text-xs leading-relaxed text-muted-foreground">
            {content}
          </pre>
        </div>
      ) : null}
    </div>
  );
}
