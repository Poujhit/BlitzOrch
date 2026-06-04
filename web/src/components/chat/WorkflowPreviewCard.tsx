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
    <div className="my-2 border border-outline bg-surface-container">
      <button
        onClick={() => setIsOpen((value) => !value)}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-container-high"
      >
        {isOpen ? (
          <ChevronDown className="h-4 w-4 text-on-surface-variant" />
        ) : (
          <ChevronRight className="h-4 w-4 text-on-surface-variant" />
        )}
        <div className="border border-primary bg-primary/10 p-1.5 flex items-center justify-center">
          {isSaved ? <CheckCircle2 className="h-4 w-4 text-primary" /> : <Save className="h-4 w-4 text-primary" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-on-surface">{definition.name}</div>
          <div className="label-sm text-on-surface-variant">Workflow Preview</div>
        </div>
        <StatusBadge isSaved={isSaved} />
      </button>

      {isOpen && (
        <div className="space-y-4 border-t border-outline px-4 pb-4 pt-4">
          {preview.intent_summary && (
            <div className="border border-outline bg-surface-container-high p-3 text-sm text-on-surface-variant">
              {preview.intent_summary}
            </div>
          )}

          <div className="grid gap-3 md:grid-cols-2">
            {summaryItems.map((item) => (
              <div key={item.label} className="border border-outline bg-surface-container-high p-3">
                <div className="label-sm text-on-surface-variant">{item.label}</div>
                <div className="mt-1 text-sm text-on-surface">{item.value}</div>
              </div>
            ))}
          </div>

          {definition.description && (
            <div className="border border-outline bg-surface-container-high p-3 text-sm text-on-surface-variant">
              {definition.description}
            </div>
          )}

          {preview.reuse_source_type && (
            <div className="flex flex-wrap gap-2 text-[11px]">
              <span className="border border-primary bg-primary/10 px-2.5 py-1 text-primary label-sm">
                {formatReuseLabel(preview.reuse_source_type)}
              </span>
              {preview.reuse_source_name && (
                <span className="border border-outline bg-surface-container px-2.5 py-1 text-on-surface-variant label-sm">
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
              <div className="label-sm text-on-surface-variant">Workflow Nodes</div>
              <div className="space-y-3">
                {definition.nodes.map((node) => (
                  <NodeCard key={node.node_id} node={node} />
                ))}
              </div>
            </div>
          )}

          {isSaved && (
            <div className="border border-primary bg-primary/10 p-3 text-sm text-primary">
              Saved as <code className="border border-primary bg-primary/20 px-1.5 py-0.5 font-mono text-[0.92em] text-primary">{preview.saved_workflow_id}</code>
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
      <div className="ml-auto flex items-center gap-1.5 border border-primary bg-primary/10 px-2.5 py-1 label-sm text-primary">
        <CheckCircle2 className="h-3.5 w-3.5" />
        saved
      </div>
    );
  }

  return (
    <div className="ml-auto border border-outline bg-surface-container px-2.5 py-1 label-sm text-on-surface">
      preview
    </div>
  );
}

function NodeCard({ node }: { node: NodeDefinition }) {
  return (
    <div className="border border-outline bg-surface-container p-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-sm font-semibold text-on-surface">{node.node_id}</div>
          <div className="label-sm text-on-surface-variant">{node.node_type}</div>
        </div>
        <div className="text-[11px] text-on-surface-variant">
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
          <div className="mb-1 label-sm text-on-surface-variant">Python Code</div>
          <pre className="custom-scrollbar max-h-64 overflow-auto border border-outline bg-surface-container-high p-3 font-mono text-xs leading-relaxed text-on-surface">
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
      <div className="mb-1 label-sm text-on-surface-variant">{label}</div>
      <pre className={`custom-scrollbar overflow-auto border border-outline bg-surface-container-high p-3 font-mono text-xs leading-relaxed text-on-surface ${compact ? 'max-h-40' : 'max-h-72'}`}>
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
