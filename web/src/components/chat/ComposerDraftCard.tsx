import { memo, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, ChevronDown, ChevronRight, Code2, GitBranch, Wrench } from 'lucide-react';
import type { NodeDefinition } from '@/types/api';
import type { LLMEvent, ToolResultMetadata, WorkflowDraftArtifact, WorkflowDraftNodeProvenance, WorkflowDraftSourceType } from '@/types/llm';

interface Props {
  call: LLMEvent;
  result?: LLMEvent;
}

type ToolCallContent = {
  arguments?: Record<string, unknown>;
};

type ToolResultContent = {
  output?: unknown;
  error?: string;
  metadata?: ToolResultMetadata;
};

type DraftEdge = {
  from: string;
  to: string;
};

type DraftBinding = {
  nodeId: string;
  inputKey: string;
  source: string;
};

export const ComposerDraftCard = memo(function ComposerDraftCard({ call, result }: Props) {
  const [isOpen, setIsOpen] = useState(true);
  const callContent = call.content as ToolCallContent;
  const resultContent = result?.content as ToolResultContent | undefined;
  const draft = toWorkflowDraftArtifact(resultContent?.output);
  const metadata = resultContent?.metadata;
  const errorText = resultContent?.error;
  const isDone = Boolean(result);

  const sourceSummary = useMemo(() => {
    const summary = new Map<WorkflowDraftSourceType, number>();
    for (const entry of draft?.node_provenance ?? []) {
      summary.set(entry.source_type, (summary.get(entry.source_type) ?? 0) + 1);
    }
    return Array.from(summary.entries());
  }, [draft]);

  const edges = useMemo(() => {
    const items: DraftEdge[] = [];
    for (const node of draft?.definition.nodes ?? []) {
      for (const nextNodeId of node.next_nodes ?? []) {
        items.push({ from: node.node_id, to: nextNodeId });
      }
    }
    return items;
  }, [draft]);

  const bindings = useMemo(() => {
    const items: DraftBinding[] = [];
    for (const node of draft?.definition.nodes ?? []) {
      for (const [inputKey, source] of Object.entries(node.connections ?? {})) {
        items.push({ nodeId: node.node_id, inputKey, source });
      }
    }
    return items;
  }, [draft]);

  const provenanceByNode = useMemo(() => {
    const map = new Map<string, WorkflowDraftNodeProvenance>();
    for (const entry of draft?.node_provenance ?? []) {
      map.set(entry.node_id, entry);
    }
    return map;
  }, [draft]);

  const requestedName = typeof callContent.arguments?.draft_name === 'string' ? callContent.arguments.draft_name : '';
  const title = draft?.title || requestedName || 'Workflow draft';
  const isValid = draft?.validation.valid === true && !errorText;

  return (
    <div className="my-2 overflow-hidden rounded-2xl border border-amber-400/20 bg-card/80 shadow-sm">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex w-full items-center gap-2 px-4 py-3 text-left transition-colors hover:bg-amber-500/5"
      >
        {isOpen ? (
          <ChevronDown className="h-4 w-4 text-muted-foreground" />
        ) : (
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
        )}
        <div className="flex items-center gap-2">
          <div className="rounded-lg bg-amber-500/10 p-1.5">
            <GitBranch className="h-4 w-4 text-amber-300" />
          </div>
          <div>
            <div className="text-sm font-semibold text-foreground">{title}</div>
            <div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Composer Draft</div>
          </div>
        </div>

        {metadata?.elapsed_ms != null && (
          <div className="text-[11px] text-muted-foreground">{formatElapsed(metadata.elapsed_ms)}</div>
        )}

        {!isDone ? (
          <div className="ml-auto rounded-full bg-amber-500/10 px-2 py-1 text-[11px] font-medium text-amber-200">
            drafting
          </div>
        ) : isValid ? (
          <div className="ml-auto flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" />
            valid draft
          </div>
        ) : (
          <div className="ml-auto flex items-center gap-1.5 rounded-full bg-red-500/10 px-2.5 py-1 text-[11px] font-medium text-red-300">
            <AlertCircle className="h-3.5 w-3.5" />
            needs fixes
          </div>
        )}
      </button>

      {isOpen && (
        <div className="space-y-4 border-t border-amber-500/10 px-4 pb-4 pt-4">
          {draft?.description && (
            <div className="rounded-xl border border-border/30 bg-black/5 p-3 text-sm text-muted-foreground">
              {draft.description}
            </div>
          )}

          {draft?.intent_summary && (
            <div className="space-y-1">
              <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Intent Summary</div>
              <div className="text-sm text-foreground">{draft.intent_summary}</div>
            </div>
          )}

          {draft && (
            <div className="flex flex-wrap gap-2 text-[11px]">
              <span className="rounded-full border border-border/40 bg-black/5 px-2.5 py-1 text-muted-foreground">
                {draft.validation.node_count} nodes
              </span>
              <span className="rounded-full border border-border/40 bg-black/5 px-2.5 py-1 text-muted-foreground">
                {draft.validation.flow_edge_count} flow edges
              </span>
              <span className="rounded-full border border-border/40 bg-black/5 px-2.5 py-1 text-muted-foreground">
                {draft.validation.input_connection_count} input bindings
              </span>
              {(draft.validation.start_nodes ?? []).length > 0 && (
                <span className="rounded-full border border-border/40 bg-black/5 px-2.5 py-1 text-muted-foreground">
                  starts: {(draft.validation.start_nodes ?? []).join(', ')}
                </span>
              )}
            </div>
          )}

          {sourceSummary.length > 0 && (
            <div className="space-y-2">
              <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Provenance</div>
              <div className="flex flex-wrap gap-2">
                {sourceSummary.map(([sourceType, count]) => (
                  <span key={sourceType} className={`rounded-full border px-2.5 py-1 text-[11px] ${getSourceTone(sourceType)}`}>
                    {count} {getSourceLabel(sourceType)}
                  </span>
                ))}
              </div>
            </div>
          )}

          {draft?.validation.errors && draft.validation.errors.length > 0 && (
            <div className="space-y-2">
              <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Validation Errors</div>
              <div className="rounded-xl border border-red-500/20 bg-red-500/5 p-3 text-sm text-red-300">
                {draft.validation.errors.map((error) => (
                  <div key={error}>{error}</div>
                ))}
              </div>
            </div>
          )}

          {errorText && (!draft?.validation.errors || draft.validation.errors.length === 0) && (
            <div className="rounded-xl border border-red-500/20 bg-red-500/5 p-3 text-sm text-red-300">
              {errorText}
            </div>
          )}

          {draft && (
            <div className="space-y-3">
              <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Nodes Used</div>
              <div className="space-y-3">
                {draft.definition.nodes.map((node) => (
                  <NodeCard
                    key={node.node_id}
                    node={node}
                    provenance={provenanceByNode.get(node.node_id)}
                  />
                ))}
              </div>
            </div>
          )}

          {draft && (
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-2">
                <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Flow Connections</div>
                <div className="rounded-xl border border-border/30 bg-black/5 p-3">
                  {edges.length > 0 ? (
                    <div className="space-y-2 text-sm text-foreground">
                      {edges.map((edge, index) => (
                        <div key={`${edge.from}-${edge.to}-${index}`} className="flex items-center gap-2">
                          <span className="rounded-md bg-background/80 px-2 py-1 font-mono text-xs text-foreground">{edge.from}</span>
                          <span className="text-muted-foreground">-&gt;</span>
                          <span className="rounded-md bg-background/80 px-2 py-1 font-mono text-xs text-foreground">{edge.to}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-sm text-muted-foreground">No `next_nodes` edges recorded.</div>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Input Bindings</div>
                <div className="rounded-xl border border-border/30 bg-black/5 p-3">
                  {bindings.length > 0 ? (
                    <div className="space-y-2 text-sm text-foreground">
                      {bindings.map((binding, index) => (
                        <div key={`${binding.nodeId}-${binding.inputKey}-${index}`} className="space-y-1 rounded-lg border border-border/30 bg-background/60 p-2">
                          <div className="font-mono text-xs text-foreground">{binding.nodeId}.{binding.inputKey}</div>
                          <div className="font-mono text-xs text-muted-foreground">{binding.source}</div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-sm text-muted-foreground">No explicit input connections recorded.</div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
});

function NodeCard({ node, provenance }: { node: NodeDefinition; provenance?: WorkflowDraftNodeProvenance }) {
  const isPython = node.node_type === 'python';

  return (
    <div className="rounded-xl border border-border/30 bg-black/5 p-3">
      <div className="flex flex-wrap items-start gap-3">
        <div className={`rounded-lg p-2 ${isPython ? 'bg-sky-500/10' : 'bg-amber-500/10'}`}>
          {isPython ? (
            <Code2 className={`h-4 w-4 ${isPython ? 'text-sky-300' : 'text-amber-300'}`} />
          ) : (
            <Wrench className="h-4 w-4 text-amber-300" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <div className="font-mono text-sm text-foreground">{node.node_id}</div>
            <span className="rounded-full border border-border/40 bg-background/70 px-2 py-0.5 text-[11px] text-muted-foreground">
              {node.node_type}
            </span>
            {provenance && (
              <span className={`rounded-full border px-2 py-0.5 text-[11px] ${getSourceTone(provenance.source_type)}`}>
                {getSourceLabel(provenance.source_type)}
              </span>
            )}
          </div>

          <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-muted-foreground">
            {provenance?.source_name && (
              <span className="rounded-full border border-border/40 bg-background/70 px-2 py-0.5">
                {provenance.source_name}
              </span>
            )}
            {node.function_name && (
              <span className="rounded-full border border-border/40 bg-background/70 px-2 py-0.5">
                fn {node.function_name}
              </span>
            )}
            {node.dependencies && node.dependencies.length > 0 && (
              <span className="rounded-full border border-border/40 bg-background/70 px-2 py-0.5">
                {node.dependencies.length} deps
              </span>
            )}
            {node.next_nodes && node.next_nodes.length > 0 && (
              <span className="rounded-full border border-border/40 bg-background/70 px-2 py-0.5">
                routes to {node.next_nodes.join(', ')}
              </span>
            )}
          </div>

          {provenance?.notes && (
            <div className="mt-2 text-sm text-muted-foreground">{provenance.notes}</div>
          )}
        </div>
      </div>
    </div>
  );
}

function toWorkflowDraftArtifact(value: unknown): WorkflowDraftArtifact | null {
  if (!value || typeof value !== 'object') {
    return null;
  }

  const draft = value as Partial<WorkflowDraftArtifact>;
  if (draft.artifact_type !== 'workflow_draft' || !draft.definition || !Array.isArray(draft.definition.nodes)) {
    return null;
  }

  return draft as WorkflowDraftArtifact;
}

function getSourceLabel(sourceType: WorkflowDraftSourceType) {
  switch (sourceType) {
    case 'saved_workflow':
      return 'saved workflow';
    case 'library_workflow':
      return 'library workflow';
    case 'library_node':
      return 'library node';
    case 'built_in':
      return 'built-in';
    case 'generated_python':
      return 'generated code';
    default:
      return sourceType;
  }
}

function getSourceTone(sourceType: WorkflowDraftSourceType) {
  switch (sourceType) {
    case 'saved_workflow':
      return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300';
    case 'library_workflow':
    case 'library_node':
      return 'border-cyan-500/30 bg-cyan-500/10 text-cyan-300';
    case 'built_in':
      return 'border-amber-500/30 bg-amber-500/10 text-amber-200';
    case 'generated_python':
      return 'border-sky-500/30 bg-sky-500/10 text-sky-300';
    default:
      return 'border-border/40 bg-black/5 text-muted-foreground';
  }
}

function formatElapsed(elapsedMs: number) {
  if (elapsedMs < 1000) {
    return `${elapsedMs} ms`;
  }

  return `${(elapsedMs / 1000).toFixed(elapsedMs >= 10000 ? 0 : 1)} s`;
}
