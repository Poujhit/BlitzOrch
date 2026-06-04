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
    <div className="border border-outline bg-surface-container p-4">
      <div className="flex items-start gap-3">
        <div className="border border-primary bg-primary/10 p-2 text-primary">
          <MessageSquareMore className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1 space-y-3">
          <div className="space-y-1">
            <div className="label-sm text-on-surface-variant">
              Clarification needed
            </div>
            <div className="text-sm font-medium leading-relaxed text-on-surface">{prompt.question}</div>
            {prompt.context && (
              <div className="text-sm leading-relaxed text-on-surface-variant">{prompt.context}</div>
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
                  className={`border px-3 py-1.5 label-md transition-colors ${
                    answer === option
                      ? 'border-primary bg-primary text-on-primary'
                      : 'border-outline bg-surface-container text-on-surface-variant hover:text-on-surface hover:border-outline-variant'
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
              className="w-full resize-y border border-outline-variant bg-surface-container px-3 py-2 text-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none disabled:cursor-not-allowed disabled:opacity-70"
            />
            <div className="flex items-center justify-between gap-3">
              <div className="min-h-5 text-xs text-error">
                {errorMessage}
              </div>
              <button
                type="button"
                disabled={!canSubmit || isSubmitting || isResolved || !answer.trim()}
                onClick={() => onSubmit(answer)}
                className="inline-flex items-center gap-2 bg-primary hover:bg-primary-dim px-3 py-2 label-md text-on-primary transition-opacity disabled:cursor-not-allowed disabled:opacity-50 border border-primary"
              >
                {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {isResolved ? 'Submitted' : 'Submit answer'}
              </button>
            </div>
            {submittedAnswer && (
              <div className="text-xs text-on-surface-variant">
                Submitted answer: <span className="text-on-surface">{submittedAnswer}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
