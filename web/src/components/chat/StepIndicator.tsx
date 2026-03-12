import { CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';

export interface StepIndicatorItem {
  id: string;
  label: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'timeout';
  elapsedMs?: number;
}

interface Props {
  steps: StepIndicatorItem[];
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

function StepStatusIcon({ status }: { status: StepIndicatorItem['status'] }) {
  if (status === 'completed') {
    return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />;
  }

  if (status === 'failed' || status === 'timeout') {
    return <AlertCircle className="w-3.5 h-3.5 text-red-400" />;
  }

  return <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />;
}

export function StepIndicator({ steps }: Props) {
  return (
    <div className="rounded-xl border border-border/40 bg-muted/20 px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        {steps.map((step, index) => (
          <div key={step.id} className="flex items-center gap-2 min-w-0">
            {index > 0 && <div className="h-px w-5 bg-border/60" aria-hidden="true" />}
            <div className="flex items-center gap-2 rounded-full border border-border/50 bg-background/80 px-2.5 py-1">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/10 text-[10px] font-semibold text-primary">
                {index + 1}
              </span>
              <StepStatusIcon status={step.status} />
              <span className="max-w-[10rem] truncate text-xs font-medium text-foreground">
                {step.label}
              </span>
              {formatElapsed(step.elapsedMs) && (
                <span className="text-[10px] text-muted-foreground">
                  {formatElapsed(step.elapsedMs)}
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
