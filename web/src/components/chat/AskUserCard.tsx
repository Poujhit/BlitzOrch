import { useEffect, useState } from 'react';
import { Loader2, MessageSquareMore } from 'lucide-react';
import type { AskUserPayload } from '@/types/llm';

interface AskUserCardProps {
  prompt: AskUserPayload;
  isSubmitting?: boolean;
  errorMessage?: string;
  submittedAnswer?: string;
  onSubmit: (answer: string) => void;
}

export function AskUserCard({
  prompt,
  isSubmitting = false,
  errorMessage,
  submittedAnswer,
  onSubmit,
}: AskUserCardProps) {
  const [answer, setAnswer] = useState(submittedAnswer ?? prompt.options?.[0] ?? '');
  const isResolved = Boolean(submittedAnswer);
  const canSubmit = Boolean(prompt.session_id);

  useEffect(() => {
    if (submittedAnswer) {
      setAnswer(submittedAnswer);
    }
  }, [submittedAnswer]);

  return (
    <div className="rounded-2xl border border-amber-300/30 bg-amber-500/5 p-4 shadow-sm">
      <div className="flex items-start gap-3">
        <div className="rounded-xl border border-amber-300/30 bg-amber-500/10 p-2 text-amber-700 dark:text-amber-300">
          <MessageSquareMore className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1 space-y-3">
          <div className="space-y-1">
            <div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
              Clarification needed
            </div>
            <div className="text-sm font-medium leading-relaxed text-foreground">{prompt.question}</div>
            {prompt.context && (
              <div className="text-sm leading-relaxed text-muted-foreground">{prompt.context}</div>
            )}
          </div>

          {prompt.options && prompt.options.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {prompt.options.map((option) => (
                <button
                  key={option}
                  type="button"
                disabled={isSubmitting || isResolved}
                  onClick={() => setAnswer(option)}
                  className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${
                    answer === option
                      ? 'border-primary/40 bg-primary/10 text-foreground'
                      : 'border-border/50 bg-background/60 text-muted-foreground hover:text-foreground'
                  } disabled:cursor-not-allowed disabled:opacity-60`}
                >
                  {option}
                </button>
              ))}
            </div>
          )}

          <div className="space-y-2">
            <textarea
              value={answer}
              disabled={isSubmitting || isResolved}
              onChange={(e) => setAnswer(e.target.value)}
              placeholder="Type your answer..."
              rows={3}
              className="w-full resize-y rounded-xl border border-border/50 bg-background/80 px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary/40 focus:outline-none disabled:cursor-not-allowed disabled:opacity-70"
            />
            <div className="flex items-center justify-between gap-3">
              <div className="min-h-5 text-xs text-destructive">
                {errorMessage}
              </div>
              <button
                type="button"
                disabled={!canSubmit || isSubmitting || isResolved || !answer.trim()}
                onClick={() => onSubmit(answer)}
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-3 py-2 text-sm font-medium text-primary-foreground transition-opacity disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {isResolved ? 'Submitted' : 'Submit answer'}
              </button>
            </div>
            {submittedAnswer && (
              <div className="text-xs text-muted-foreground">
                Submitted answer: <span className="text-foreground">{submittedAnswer}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
