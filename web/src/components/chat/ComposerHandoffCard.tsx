import { memo, useState } from 'react';
import { ChevronDown, ChevronRight, GitBranch, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ComposerHandoff } from '@/types/llm';

interface Props {
  handoff: ComposerHandoff;
}

export const ComposerHandoffCard = memo(function ComposerHandoffCard({ handoff }: Props) {
  const [isOpen, setIsOpen] = useState(true);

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
          <GitBranch className="h-4 w-4 text-primary" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-on-surface">{handoff.title}</div>
          <div className="label-sm text-on-surface-variant">Composer Handoff</div>
        </div>
      </button>

      {isOpen && (
        <div className="space-y-4 border-t border-outline px-4 pb-4 pt-4">
          {handoff.intent_summary && (
            <div className="border border-outline bg-surface-container-high p-3 text-sm text-on-surface-variant">
              {handoff.intent_summary}
            </div>
          )}

          <div className="grid gap-3 md:grid-cols-2">
            <InfoTile label="Workflow Goal" value={handoff.workflow_goal} />
            <InfoTile
              label="Composer Thread"
              value={handoff.destination_thread_id ? handoff.destination_thread_id : 'not created'}
            />
          </div>

          {handoff.constraints && handoff.constraints.length > 0 && (
            <div>
              <div className="mb-2 label-sm text-on-surface-variant">Constraints</div>
              <div className="flex flex-wrap gap-2">
                {handoff.constraints.map((constraint) => (
                  <span
                    key={constraint}
                    className="border border-outline bg-surface-container-high px-2.5 py-1 label-sm text-on-surface-variant"
                  >
                    {constraint}
                  </span>
                ))}
              </div>
            </div>
          )}

          {handoff.suggested_workflow_outline && (
            <div className="border border-outline bg-surface-container-high p-3 text-sm text-on-surface whitespace-pre-wrap">
              {handoff.suggested_workflow_outline}
            </div>
          )}

          {handoff.relevant_outputs && Object.keys(handoff.relevant_outputs).length > 0 && (
            <JsonPanel label="Relevant Outputs" value={handoff.relevant_outputs} />
          )}

          {handoff.initial_context && Object.keys(handoff.initial_context).length > 0 && (
            <JsonPanel label="Initial Context" value={handoff.initial_context} />
          )}

          {handoff.destination_thread_id && (
            <Link
              to={`/chat/${handoff.destination_thread_id}`}
              className="inline-flex items-center gap-2 border border-primary bg-primary/10 px-3 py-2 label-md text-primary transition-colors hover:bg-primary/20"
            >
              Open Composer Thread
              <ArrowRight className="h-4 w-4" />
            </Link>
          )}
        </div>
      )}
    </div>
  );
});

function InfoTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="border border-outline bg-surface-container-high p-3">
      <div className="label-sm text-on-surface-variant">{label}</div>
      <div className="mt-1 text-sm text-on-surface">{value}</div>
    </div>
  );
}

function JsonPanel({ label, value }: { label: string; value: unknown }) {
  return (
    <div>
      <div className="mb-1 label-sm text-on-surface-variant">{label}</div>
      <pre className="custom-scrollbar max-h-72 overflow-auto border border-outline bg-surface-container-high p-3 font-mono text-xs leading-relaxed text-on-surface">
        {JSON.stringify(value, null, 2)}
      </pre>
    </div>
  );
}
