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
          <GitBranch className="h-4 w-4 text-amber-300" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-foreground">{handoff.title}</div>
          <div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Composer Handoff</div>
        </div>
      </button>

      {isOpen && (
        <div className="space-y-4 border-t border-amber-500/10 px-4 pb-4 pt-4">
          {handoff.intent_summary && (
            <div className="rounded-xl border border-border/30 bg-black/5 p-3 text-sm text-muted-foreground">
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
              <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Constraints</div>
              <div className="flex flex-wrap gap-2">
                {handoff.constraints.map((constraint) => (
                  <span
                    key={constraint}
                    className="rounded-full border border-border/40 bg-black/5 px-2.5 py-1 text-[11px] text-muted-foreground"
                  >
                    {constraint}
                  </span>
                ))}
              </div>
            </div>
          )}

          {handoff.suggested_workflow_outline && (
            <div className="rounded-xl border border-border/30 bg-black/5 p-3 text-sm text-foreground whitespace-pre-wrap">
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
              className="inline-flex items-center gap-2 rounded-xl bg-amber-500/15 px-3 py-2 text-sm font-medium text-amber-200 transition-colors hover:bg-amber-500/20"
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
    <div className="rounded-xl border border-border/30 bg-black/5 p-3">
      <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">{label}</div>
      <div className="mt-1 text-sm text-foreground">{value}</div>
    </div>
  );
}

function JsonPanel({ label, value }: { label: string; value: unknown }) {
  return (
    <div>
      <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">{label}</div>
      <pre className="custom-scrollbar max-h-72 overflow-auto rounded-xl border border-border/40 bg-black/40 p-3 font-mono text-xs leading-relaxed text-foreground">
        {JSON.stringify(value, null, 2)}
      </pre>
    </div>
  );
}
