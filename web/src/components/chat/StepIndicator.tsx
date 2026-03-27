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
    return <CheckCircle2 className="w-3.5 h-3.5 text-primary" />;
  }

  if (status === 'failed' || status === 'timeout') {
    return <AlertCircle className="w-3.5 h-3.5 text-error" />;
  }

  return <Loader2 className="w-3.5 h-3.5 animate-spin text-on-surface-variant" />;
}

export function StepIndicator({ steps }: Props) {
  return (
    <div className="border border-outline bg-surface-container px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        {steps.map((step, index) => (
          <div key={step.id} className="flex items-center gap-2 min-w-0">
            {index > 0 && <div className="h-px w-5 bg-outline-variant" aria-hidden="true" />}
            <div className="flex items-center gap-2 border border-outline-variant bg-surface-container-high px-2.5 py-1">
              <span className="flex h-5 w-5 items-center justify-center border border-primary bg-primary/10 label-sm text-primary">
                {index + 1}
              </span>
              <StepStatusIcon status={step.status} />
              <span className="max-w-[10rem] truncate text-xs font-medium text-on-surface">
                {step.label}
              </span>
              {formatElapsed(step.elapsedMs) && (
                <span className="text-[10px] text-on-surface-variant">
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
