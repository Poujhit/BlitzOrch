import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, FlaskConical, Loader2, RotateCcw, XCircle } from 'lucide-react';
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
};

export const CodeCard = memo(function CodeCard({
  call,
  result,
  lifecycleEvents = [],
}: Props) {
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
    <div className="my-1 border border-outline bg-surface-container">
        <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm transition-colors hover:bg-surface-container-high"
      >
        {isOpen ? (
          <ChevronDown className="h-4 w-4 text-on-surface-variant" />
        ) : (
          <ChevronRight className="h-4 w-4 text-on-surface-variant" />
        )}
        <FlaskConical className="h-4 w-4 text-primary" />
        <span className="font-medium text-on-surface">Generated Python</span>
        <span className="border border-outline bg-surface-container-high px-1.5 py-0.5 label-sm text-on-surface-variant">
          attempt {attempt}/{maxAttempts}
        </span>
        {metadata?.elapsed_ms != null && (
          <span className="text-[10px] text-on-surface-variant">{formatElapsed(metadata.elapsed_ms)}</span>
        )}
        {!isDone && <Loader2 className="ml-auto h-3 w-3 animate-spin text-on-surface-variant" />}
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
        <div className="space-y-4 border-t border-outline px-4 pb-4 pt-4">
          <div className="flex flex-wrap gap-2 label-sm text-on-surface-variant">
            <span className="border border-outline bg-surface-container-high px-1.5 py-0.5">{metadata?.status ?? 'running'}</span>
            <span className="border border-outline bg-surface-container-high px-1.5 py-0.5">codegen flow</span>
            {output.dry_run === true && <span className="border border-outline bg-surface-container-high px-1.5 py-0.5">dry run</span>}
            {output.function_name && <span className="border border-outline bg-surface-container-high px-1.5 py-0.5">{String(output.function_name)}</span>}
          </div>

          {String(output.description ?? args.description ?? '').trim() && (
            <div className="border border-outline bg-surface-container-high p-4 text-sm leading-[1.6] text-on-surface-variant">
              {String(output.description ?? args.description)}
            </div>
          )}

          {code && (
            <Section label="Generated Code">
              <pre className="custom-scrollbar max-h-96 overflow-auto border border-outline bg-surface-container p-4 font-mono text-sm leading-[1.6] text-on-surface">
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
                {Boolean(validation.error) && <Message tone="error">{String(validation.error)}</Message>}
                {validation.execution_time_ms != null && (
                  <div className="text-xs text-on-surface-variant">
                    Speedrun: {formatElapsed(Number(validation.execution_time_ms))}
                  </div>
                )}
                {Boolean(validation.inferred_schema) && (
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
                {Boolean(execution.reason) && <Message tone="info">{String(execution.reason)}</Message>}
                {Boolean(execution.error) && <Message tone="error">{String(execution.error)}</Message>}
                {execution.result !== undefined && (
                  <JsonPanel label="Execution Result" value={execution.result} />
                )}
                {Boolean(execution.details) && (
                  <JsonPanel label="Execution Details" value={execution.details} />
                )}
              </div>
            )}
          </Section>

          <Section label="Retry State">
            <div className="space-y-2">
              {Boolean(lifecycle.start?.prior_error_summary) && (
                <Message tone="warning">
                  Correcting prior attempt: {String(lifecycle.start?.prior_error_summary)}
                </Message>
              )}
              {Boolean(lifecycle.result?.error_summary) && !lifecycle.retry && (
                <Message tone="error">{String(lifecycle.result?.error_summary)}</Message>
              )}
              {lifecycle.retry && (
                <Message tone="warning">
                  Retry {Number(lifecycle.retry.attempt)}/{maxAttempts} prepared after error: {String(lifecycle.retry.prior_error_summary)}
                </Message>
              )}
              {!lifecycle.start?.prior_error_summary && !lifecycle.result?.error_summary && !lifecycle.retry && (
                <div className="text-xs text-on-surface-variant">No retry needed.</div>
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
                    className="border border-outline bg-surface-container-high px-2 py-1 font-mono text-[11px] text-on-surface-variant"
                  >
                    {String(dependency)}
                  </span>
                ))}
              </div>
            </Section>
          ) : null}
        </div>
      )}
    </div>
  );
});

function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <div className="mb-1 label-sm text-on-surface-variant">{label}</div>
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
    return <Pill className="ml-auto border border-primary text-primary bg-primary/10">completed</Pill>;
  }

  if (validationFailed || errorText || executionAttempted) {
    return <Pill className="ml-auto border border-error text-error bg-error-container/10">needs retry</Pill>;
  }

  return <Pill className="ml-auto border border-outline text-on-surface-variant bg-surface-container-high">validating</Pill>;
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
    ? 'border-primary bg-primary/10 text-primary'
    : failure
      ? 'border-error bg-error-container/10 text-error'
      : 'border-outline bg-surface-container-high text-on-surface-variant';

  return (
    <div className={`inline-flex items-center gap-2 border px-3 py-2 text-sm ${className}`}>
      {success ? <CheckCircle2 className="h-4 w-4" /> : failure ? <XCircle className="h-4 w-4" /> : pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
      {label}
    </div>
  );
}

function Message({ tone, children }: { tone: 'error' | 'warning' | 'info'; children: ReactNode }) {
  const styles = {
    error: 'border-error bg-error-container/10 text-error',
    warning: 'border-primary bg-primary/10 text-primary',
    info: 'border-outline bg-surface-container-high text-on-surface-variant',
  } as const;

  return (
    <div className={`flex items-start gap-2 border p-4 text-sm ${styles[tone]}`}>
      {tone === 'error' || tone === 'warning' ? <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" /> : <FlaskConical className="mt-0.5 h-4 w-4 flex-shrink-0" />}
      <div className="whitespace-pre-wrap leading-[1.6]">{children}</div>
    </div>
  );
}

function JsonPanel({ label, value }: { label?: string; value: unknown }) {
  return (
    <div>
      {label && <div className="mb-2 label-sm text-on-surface-variant">{label}</div>}
      <pre className="custom-scrollbar max-h-72 overflow-auto border border-outline bg-surface-container-high p-4 font-mono text-sm leading-[1.6] text-on-surface-variant">
        {JSON.stringify(value, null, 2)}
      </pre>
    </div>
  );
}

function Pill({ className, children }: { className: string; children: ReactNode }) {
  return <span className={`px-1.5 py-0.5 label-sm ${className}`}>{children}</span>;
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
