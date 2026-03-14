import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, FlaskConical, Loader2, RotateCcw, Save, XCircle } from 'lucide-react';
import { memo, useMemo, useState, type ReactNode } from 'react';
import type { LLMEvent, ToolResultMetadata } from '@/types/llm';

interface Props {
  call: LLMEvent;
  result?: LLMEvent;
  lifecycleEvents?: LLMEvent[];
}

type ToolCallContent = {
  id?: string;
  arguments?: Record<string, unknown>;
};

type ToolResultContent = {
  output?: unknown;
  error?: string;
  metadata?: ToolResultMetadata;
};

type GeneratedCodeOutput = {
  tool_kind?: string;
  attempt?: number;
  max_attempts?: number;
  code?: string;
  generated_code?: string;
  function_name?: string;
  description?: string;
  inputs?: Record<string, unknown>;
  dependencies?: string[];
  dry_run?: boolean;
  validation?: Record<string, unknown>;
  execution?: Record<string, unknown>;
  save_to_library?: unknown;
};

export const CodeCard = memo(function CodeCard({ call, result, lifecycleEvents = [] }: Props) {
  const [isOpen, setIsOpen] = useState(true);
  const callContent = call.content as ToolCallContent;
  const resultContent = result?.content as ToolResultContent | undefined;
  const metadata = resultContent?.metadata;
  const args = (callContent.arguments ?? {}) as GeneratedCodeOutput;
  const output = (resultContent?.output ?? {}) as GeneratedCodeOutput;
  const attempt = output.attempt ?? metadata?.attempt ?? 1;
  const maxAttempts = output.max_attempts ?? metadata?.max_attempts ?? 3;
  const code = String(output.generated_code ?? args.code ?? '');
  const validation = toRecord(output.validation);
  const execution = toRecord(output.execution);
  const saveState = toRecord(output.save_to_library);
  const isDone = !!result;
  const errorText = resultContent?.error;

  const lifecycle = useMemo(() => {
    const retryEvent = lifecycleEvents.find((event) => event.type === 'code_gen_retry');
    const resultEvent = lifecycleEvents.find((event) => event.type === 'code_gen_result');
    const startEvent = lifecycleEvents.find((event) => event.type === 'code_gen_start');

    return {
      retry: toRecord(retryEvent?.content),
      result: toRecord(resultEvent?.content),
      start: toRecord(startEvent?.content),
    };
  }, [lifecycleEvents]);

  const validationSuccess = validation?.success === true;
  const validationFailed = validation?.success === false;
  const executionSuccess = execution?.success === true;
  const executionAttempted = execution?.attempted === true;
  const executionSkipped = execution?.skipped === true || execution?.attempted === false;

  return (
    <div className="my-1 overflow-hidden rounded-2xl border border-sky-500/20 bg-card/70 shadow-sm">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-sky-500/5"
      >
        {isOpen ? (
          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
        )}
        <FlaskConical className="h-3.5 w-3.5 text-sky-400" />
        <span className="font-medium text-foreground">Generated Python</span>
        <span className="rounded bg-sky-500/10 px-1.5 py-0.5 font-mono text-[10px] text-sky-300">
          attempt {attempt}/{maxAttempts}
        </span>
        {metadata?.elapsed_ms != null && (
          <span className="text-[10px] text-muted-foreground">{formatElapsed(metadata.elapsed_ms)}</span>
        )}
        {!isDone && <Loader2 className="ml-auto h-3 w-3 animate-spin text-muted-foreground" />}
        {isDone && (
          <StatusPill
            validationFailed={validationFailed}
            executionSuccess={executionSuccess}
            executionAttempted={executionAttempted}
            errorText={errorText}
          />
        )}
      </button>

      {isOpen && (
        <div className="space-y-3 border-t border-sky-500/10 px-3 pb-3 pt-3">
          <div className="flex flex-wrap gap-2 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            <span className="rounded bg-black/5 px-1.5 py-0.5">{metadata?.status ?? 'running'}</span>
            <span className="rounded bg-black/5 px-1.5 py-0.5">codegen flow</span>
            {output.dry_run === true && <span className="rounded bg-black/5 px-1.5 py-0.5">dry run</span>}
            {output.function_name && <span className="rounded bg-black/5 px-1.5 py-0.5">{String(output.function_name)}</span>}
          </div>

          {String(output.description ?? args.description ?? '').trim() && (
            <div className="rounded-xl border border-border/30 bg-black/5 p-3 text-sm text-muted-foreground">
              {String(output.description ?? args.description)}
            </div>
          )}

          {code && (
            <Section label="Generated Code">
              <pre className="custom-scrollbar max-h-72 overflow-auto rounded-xl border border-border/40 bg-black/40 p-3 font-mono text-xs leading-relaxed text-foreground">
                <code>{code}</code>
              </pre>
            </Section>
          )}

          <Section label="Validation">
            <StageBanner
              success={validationSuccess}
              pending={!validation && !errorText}
              failure={validationFailed}
              label={validationSuccess ? 'Validated' : validationFailed ? 'Validation failed' : 'Validation pending'}
            />
            {validation && (
              <div className="space-y-2">
                {validation.error && <Message tone="error">{String(validation.error)}</Message>}
                {validation.execution_time_ms != null && (
                  <div className="text-xs text-muted-foreground">
                    Speedrun: {formatElapsed(Number(validation.execution_time_ms))}
                  </div>
                )}
                {validation.inferred_schema && (
                  <JsonPanel label="Inferred Schema" value={validation.inferred_schema} />
                )}
                {validation.output !== undefined && (
                  <JsonPanel label="Validation Output" value={validation.output} />
                )}
              </div>
            )}
          </Section>

          <Section label="Execution">
            <StageBanner
              success={executionSuccess}
              pending={!execution && !errorText}
              failure={executionAttempted && !executionSuccess && !executionSkipped}
              label={executionSuccess ? 'Executed' : executionSkipped ? 'Execution skipped' : executionAttempted ? 'Execution failed' : 'Execution pending'}
            />
            {execution && (
              <div className="space-y-2">
                {execution.reason && <Message tone="info">{String(execution.reason)}</Message>}
                {execution.error && <Message tone="error">{String(execution.error)}</Message>}
                {execution.result !== undefined && (
                  <JsonPanel label="Execution Result" value={execution.result} />
                )}
                {execution.details && (
                  <JsonPanel label="Execution Details" value={execution.details} />
                )}
              </div>
            )}
          </Section>

          <Section label="Retry State">
            <div className="space-y-2">
              {lifecycle.start?.prior_error_summary && (
                <Message tone="warning">
                  Correcting prior attempt: {String(lifecycle.start.prior_error_summary)}
                </Message>
              )}
              {lifecycle.result?.error_summary && !lifecycle.retry && (
                <Message tone="error">{String(lifecycle.result.error_summary)}</Message>
              )}
              {lifecycle.retry && (
                <Message tone="warning">
                  Retry {Number(lifecycle.retry.attempt)}/{maxAttempts} prepared after error: {String(lifecycle.retry.prior_error_summary)}
                </Message>
              )}
              {!lifecycle.start?.prior_error_summary && !lifecycle.result?.error_summary && !lifecycle.retry && (
                <div className="text-xs text-muted-foreground">No retry needed.</div>
              )}
            </div>
          </Section>

          <Section label="Inputs">
            <JsonPanel value={output.inputs ?? args.inputs ?? {}} />
          </Section>

          {Array.isArray(output.dependencies ?? args.dependencies) && (output.dependencies ?? args.dependencies)?.length ? (
            <Section label="Dependencies">
              <div className="flex flex-wrap gap-2">
                {(output.dependencies ?? args.dependencies ?? []).map((dependency) => (
                  <span
                    key={String(dependency)}
                    className="rounded-full border border-border/40 bg-black/5 px-2 py-1 font-mono text-[11px] text-muted-foreground"
                  >
                    {String(dependency)}
                  </span>
                ))}
              </div>
            </Section>
          ) : null}

          <Section label="Save To Library">
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-500/20 bg-amber-500/5 p-3">
              <button
                type="button"
                disabled
                className="inline-flex cursor-not-allowed items-center gap-2 rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-200 opacity-70"
              >
                <Save className="h-3.5 w-3.5" />
                Save to Library (Deferred)
              </button>
              <div className="text-xs text-muted-foreground">
                {String(saveState?.message ?? 'Save to Library is deferred in this feature.')}
              </div>
            </div>
          </Section>
        </div>
      )}
    </div>
  );
});

function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</div>
      {children}
    </div>
  );
}

function StatusPill({
  validationFailed,
  executionSuccess,
  executionAttempted,
  errorText,
}: {
  validationFailed: boolean;
  executionSuccess: boolean;
  executionAttempted: boolean;
  errorText?: string;
}) {
  if (executionSuccess) {
    return <Pill className="ml-auto bg-emerald-500/10 text-emerald-300">completed</Pill>;
  }

  if (validationFailed || errorText || executionAttempted) {
    return <Pill className="ml-auto bg-red-500/10 text-red-300">needs retry</Pill>;
  }

  return <Pill className="ml-auto bg-sky-500/10 text-sky-300">validating</Pill>;
}

function StageBanner({
  success,
  failure,
  pending,
  label,
}: {
  success: boolean;
  failure: boolean;
  pending: boolean;
  label: string;
}) {
  const className = success
    ? 'border-emerald-500/20 bg-emerald-500/5 text-emerald-300'
    : failure
      ? 'border-red-500/20 bg-red-500/5 text-red-300'
      : 'border-border/30 bg-black/5 text-muted-foreground';

  return (
    <div className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${className}`}>
      {success ? <CheckCircle2 className="h-3.5 w-3.5" /> : failure ? <XCircle className="h-3.5 w-3.5" /> : pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
      {label}
    </div>
  );
}

function Message({ tone, children }: { tone: 'error' | 'warning' | 'info'; children: ReactNode }) {
  const styles = {
    error: 'border-red-500/20 bg-red-500/5 text-red-300',
    warning: 'border-amber-500/20 bg-amber-500/5 text-amber-200',
    info: 'border-border/30 bg-black/5 text-muted-foreground',
  } as const;

  return (
    <div className={`flex items-start gap-2 rounded-xl border p-3 text-xs ${styles[tone]}`}>
      {tone === 'error' || tone === 'warning' ? <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" /> : <FlaskConical className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />}
      <div className="whitespace-pre-wrap leading-relaxed">{children}</div>
    </div>
  );
}

function JsonPanel({ label, value }: { label?: string; value: unknown }) {
  return (
    <div>
      {label && <div className="mb-1 text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>}
      <pre className="custom-scrollbar max-h-56 overflow-auto rounded-xl border border-border/40 bg-black/5 p-3 font-mono text-xs text-muted-foreground">
        {JSON.stringify(value, null, 2)}
      </pre>
    </div>
  );
}

function Pill({ className, children }: { className: string; children: ReactNode }) {
  return <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${className}`}>{children}</span>;
}

function toRecord(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }
  return value as Record<string, unknown>;
}

function formatElapsed(elapsedMs: number) {
  if (elapsedMs < 1000) {
    return `${elapsedMs} ms`;
  }

  return `${(elapsedMs / 1000).toFixed(elapsedMs >= 10000 ? 0 : 1)} s`;
}
