import { useState, memo } from 'react';
import { Loader2, ChevronDown, ChevronRight, AlertCircle, Play, CheckCircle2, Clock } from 'lucide-react';
import type { LLMEvent, ToolResultMetadata } from '@/types/llm';
import type { ExecuteWorkflowResponse } from '@/types/api';

interface Props {
  call: LLMEvent;
  result?: LLMEvent;
}

export const WorkflowResultCard = memo(function WorkflowResultCard({ call, result }: Props) {
  const [isOpen, setIsOpen] = useState(true); // Open by default for runs
  const [showArgs, setShowArgs] = useState(false);

  const callContent = call.content as { id?: string; tool?: string; arguments?: Record<string, unknown> };
  const resultContent = result?.content as { output?: ExecuteWorkflowResponse; error?: string; metadata?: ToolResultMetadata } | undefined;

  const hasError = !!resultContent?.error || resultContent?.output?.success === false;
  const isDone = !!result;
  const elapsedMs = resultContent?.metadata?.elapsed_ms ?? resultContent?.output?.execution_time_ms;

  // Extract inputs to display
  const inputs = callContent?.arguments?.inputs as Record<string, unknown> | undefined;
  const workflowName = callContent?.arguments?.workflow_id as string || 'Workflow';

  return (
    <div className="rounded-xl border border-primary/20 bg-card overflow-hidden my-2 shadow-sm">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center gap-2 px-3 py-2.5 hover:bg-muted/30 transition-colors"
      >
        {isOpen ? (
          <ChevronDown className="w-4 h-4 text-muted-foreground" />
        ) : (
          <ChevronRight className="w-4 h-4 text-muted-foreground" />
        )}

        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-md bg-primary/10">
            <Play className="w-3.5 h-3.5 text-primary" />
          </div>
          <span className="font-semibold text-sm">Ran "{workflowName}"</span>
        </div>

        {!isDone && (
          <div className="ml-auto flex items-center gap-2 text-xs font-medium text-amber-500 bg-amber-500/10 px-2 py-1 rounded-md">
            <Loader2 className="w-3 h-3 animate-spin" /> Running
          </div>
        )}

        {isDone && !hasError && (
          <div className="ml-auto flex items-center gap-1.5 text-xs font-medium text-emerald-500 bg-emerald-500/10 px-2 py-1 rounded-md">
            <CheckCircle2 className="w-3.5 h-3.5" /> Success
            {elapsedMs != null && (
              <span className="ml-1 opacity-80 font-normal">({formatElapsed(elapsedMs)})</span>
            )}
          </div>
        )}

        {hasError && (
          <div className="ml-auto flex items-center gap-1.5 text-xs font-medium text-red-500 bg-red-500/10 px-2 py-1 rounded-md">
            <AlertCircle className="w-3.5 h-3.5" /> Failed
          </div>
        )}
      </button>

      {isOpen && (
        <div className="border-t border-border/40 bg-muted/10">
          {/* Inputs Section */}
          {(inputs && Object.keys(inputs).length > 0) && (
            <div className="px-4 py-3 border-b border-border/40">
              <div className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground mb-2 flex items-center gap-2">
                <span>Inputs</span>
                <button
                  onClick={() => setShowArgs(!showArgs)}
                  className="px-1.5 py-0.5 rounded border border-border/50 hover:bg-muted/50 transition-colors"
                >
                  {showArgs ? 'Hide JSON' : 'Show JSON'}
                </button>
              </div>

              {showArgs ? (
                <pre className="custom-scrollbar text-xs font-mono text-muted-foreground bg-black/5 p-2 rounded-md overflow-x-auto">
                  {JSON.stringify(inputs, null, 2)}
                </pre>
              ) : (
                <div className="flex flex-wrap gap-2 mt-1.5">
                  {Object.entries(inputs).map(([k, v]) => (
                    <div key={k} className="flex items-center text-xs bg-background border border-border/60 rounded-md px-2 py-1 shadow-sm">
                      <span className="font-medium text-muted-foreground mr-1.5">{k}:</span>
                      <span className="font-mono">{typeof v === 'object' ? JSON.stringify(v) : String(v)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Results Section */}
          {resultContent && (
            <div className="px-4 py-3">
              <div className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground mb-2">
                {hasError ? 'Error Output' : 'Final Outputs'}
              </div>

              {hasError ? (
                <div className="custom-scrollbar text-xs bg-red-500/5 text-red-500 border border-red-500/20 p-3 rounded-md flex items-start gap-2 max-h-48 overflow-y-auto">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <div className="whitespace-pre-wrap font-mono">
                    {resultContent.output?.error_message || resultContent.error}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Node Outputs */}
                  {resultContent.output?.node_outputs && Object.keys(resultContent.output.node_outputs).length > 0 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {Object.entries(resultContent.output.node_outputs).map(([nodeId, out]) => (
                        <div key={nodeId} className="bg-background border border-border/50 rounded-lg overflow-hidden shadow-sm">
                          <div className="bg-muted/30 px-3 py-1.5 text-xs font-medium border-b border-border/50 text-foreground flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
                            {nodeId}
                          </div>
                          <div className="custom-scrollbar p-3 text-xs font-mono text-muted-foreground bg-black/5 overflow-x-auto max-h-48 overflow-y-auto">
                            {typeof out === 'object' ? JSON.stringify(out, null, 2) : String(out)}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs text-muted-foreground italic p-2">
                      Workflow completed successfully but generated no outputs.
                    </div>
                  )}

                  {/* Node Status Summary */}
                  {resultContent.output?.node_statuses && (
                    <div className="mt-3 pt-3 border-t border-border/30">
                      <div className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground mb-2">Execution Trace</div>
                      <div className="flex flex-wrap gap-2 text-[10px] font-medium font-mono text-muted-foreground">
                        {Object.entries(resultContent.output.node_statuses).map(([nodeId, nodeStat]) => {
                          const duration = (nodeStat.end_time_unix && nodeStat.start_time_unix)
                            ? (nodeStat.end_time_unix - nodeStat.start_time_unix)
                            : '?';
                          return (
                            <div key={nodeId} className="flex items-center gap-1.5 bg-background border border-border/40 px-2 py-1 rounded">
                              {nodeStat.status === 'COMPLETED' ? (
                                <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                              ) : nodeStat.status === 'FAILED' ? (
                                <AlertCircle className="w-3 h-3 text-red-500" />
                              ) : (
                                <Clock className="w-3 h-3 text-amber-500" />
                              )}
                              <span>{nodeId}</span>
                              <span className="opacity-60">{duration}ms</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
});

function formatElapsed(elapsedMs: number) {
  if (elapsedMs < 1000) {
    return `${elapsedMs} ms`;
  }

  return `${(elapsedMs / 1000).toFixed(elapsedMs >= 10000 ? 0 : 1)} s`;
}
