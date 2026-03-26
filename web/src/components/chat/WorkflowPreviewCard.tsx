import { memo, useMemo, useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronRight, Save } from 'lucide-react';
import type { NodeDefinition } from '@/types/api';
import type { WorkflowPreview } from '@/types/llm';

interface Props {
  preview: WorkflowPreview;
}

export const WorkflowPreviewCard = memo(function WorkflowPreviewCard({ preview }: Props) {
  const [isOpen, setIsOpen] = useState(true);
  const definition = preview.workflow_definition;
  const nodeCount = definition?.nodes?.length ?? 0;
  const initialContext = preview.initial_context ?? {};
  const isSaved = Boolean(preview.saved_workflow_id);
  const summaryItems = useMemo(
    () => [
      { label: 'Workflow', value: definition?.name || definition?.workflow_id || 'workflow' },
      { label: 'Nodes', value: String(nodeCount) },
      { label: 'Inputs', value: String(Object.keys(initialContext).length) },
      { label: 'Status', value: isSaved ? 'saved' : 'ready to save' },
    ],
    [definition?.name, definition?.workflow_id, initialContext, isSaved, nodeCount]
  );

  return (
    <div className="my-2 overflow-hidden rounded-2xl border border-amber-500/20 bg-card/80 shadow-sm">
      <button
        onClick={() => setIsOpen((value) => !value)}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-amber-500/5"
      >
        {isOpen ? (
          <ChevronDown className="h-4 w-4 text-muted-foreground" />
        ) : (
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
        )}
        <div className="rounded-lg bg-amber-500/10 p-1.5">
          {isSaved ? <CheckCircle2 className="h-4 w-4 text-amber-200" /> : <Save className="h-4 w-4 text-amber-300" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-foreground">{definition.name}</div>
          <div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Workflow Preview</div>
        </div>
        <StatusBadge isSaved={isSaved} />
      </button>

      {isOpen && (
        <div className="space-y-4 border-t border-amber-500/10 px-4 pb-4 pt-4">
          {preview.intent_summary && (
            <div className="rounded-xl border border-border/30 bg-black/5 p-3 text-sm text-muted-foreground">
              {preview.intent_summary}
            </div>
          )}

          <div className="grid gap-3 md:grid-cols-2">
            {summaryItems.map((item) => (
              <div key={item.label} className="rounded-xl border border-border/30 bg-black/5 p-3">
                <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">{item.label}</div>
                <div className="mt-1 text-sm text-foreground">{item.value}</div>
              </div>
            ))}
          </div>

          {definition.description && (
            <div className="rounded-xl border border-border/30 bg-black/5 p-3 text-sm text-muted-foreground">
              {definition.description}
            </div>
          )}

          {preview.reuse_source_type && (
            <div className="flex flex-wrap gap-2 text-[11px]">
              <span className="rounded-full border border-cyan-500/20 bg-cyan-500/10 px-2.5 py-1 text-cyan-300">
                {formatReuseLabel(preview.reuse_source_type)}
              </span>
              {preview.reuse_source_name && (
                <span className="rounded-full border border-border/40 bg-black/5 px-2.5 py-1 text-muted-foreground">
                  {preview.reuse_source_name}
                </span>
              )}
            </div>
          )}

          {Object.keys(initialContext).length > 0 && (
            <JsonSection label="Initial Context" value={initialContext} />
          )}

          {definition && (
            <div className="space-y-3">
              <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Workflow Nodes</div>
              <div className="space-y-3">
                {definition.nodes.map((node) => (
                  <NodeCard key={node.node_id} node={node} />
                ))}
              </div>
            </div>
          )}

          {isSaved && (
            <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3 text-sm text-emerald-200">
              Saved as <code className="rounded bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[0.92em] text-emerald-100">{preview.saved_workflow_id}</code>
            </div>
          )}
        </div>
      )}
    </div>
  );
});

function StatusBadge({ isSaved }: { isSaved: boolean }) {
  if (isSaved) {
    return (
      <div className="ml-auto flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
        <CheckCircle2 className="h-3.5 w-3.5" />
        saved
      </div>
    );
  }

  return (
    <div className="ml-auto rounded-full bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-200">
      preview
    </div>
  );
}

function NodeCard({ node }: { node: NodeDefinition }) {
  return (
    <div className="rounded-xl border border-border/30 bg-black/5 p-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-sm font-semibold text-foreground">{node.node_id}</div>
          <div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">{node.node_type}</div>
        </div>
        <div className="text-[11px] text-muted-foreground">
          {node.next_nodes?.length ?? 0} next
        </div>
      </div>
      {node.config && Object.keys(node.config).length > 0 && (
        <div className="mt-3">
          <JsonSection label="Config" value={node.config} compact />
        </div>
      )}
      {node.python_code && (
        <div className="mt-3">
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Python Code</div>
          <pre className="custom-scrollbar max-h-64 overflow-auto rounded-xl border border-border/40 bg-black/40 p-3 font-mono text-xs leading-relaxed text-foreground">
            <code>{node.python_code}</code>
          </pre>
        </div>
      )}
    </div>
  );
}

function JsonSection({ label, value, compact = false }: { label: string; value: unknown; compact?: boolean }) {
  return (
    <div>
      <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">{label}</div>
      <pre className={`custom-scrollbar overflow-auto rounded-xl border border-border/40 bg-black/40 p-3 font-mono text-xs leading-relaxed text-foreground ${compact ? 'max-h-40' : 'max-h-72'}`}>
        {JSON.stringify(value, null, 2)}
      </pre>
    </div>
  );
}

function formatReuseLabel(sourceType: WorkflowPreview['reuse_source_type']) {
  switch (sourceType) {
    case 'saved_workflow':
      return 'reused saved workflow';
    case 'library_workflow':
      return 'reused workflow template';
    case 'library_node':
      return 'reused node template';
    case 'generated_python':
      return 'custom Python added';
    case 'built_in':
      return 'built from built-in nodes';
    default:
      return 'workflow preview';
  }
}
