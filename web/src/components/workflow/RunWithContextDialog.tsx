import { useState, useRef, useEffect } from 'react';
import { X, Play } from 'lucide-react';

export interface RunWithContextDialogProps {
  onClose: () => void;
  onRun: (initialContext: Record<string, any>) => void;
}

export function RunWithContextDialog({ onClose, onRun }: RunWithContextDialogProps) {
  const [contextJson, setContextJson] = useState('{\n  \n}');
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    // Focus the textarea when dialog opens
    textareaRef.current?.focus();
  }, []);

  const handleRun = () => {
    try {
      const parsed = JSON.parse(contextJson);
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        setError('Context must be a JSON object');
        return;
      }
      onRun(parsed);
    } catch (e: any) {
      setError(`Invalid JSON: ${e.message}`);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      handleRun();
    }
    if (e.key === 'Escape') {
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-[100] p-6">
      <div className="bg-surface-container border border-outline w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between p-4 border-b border-outline bg-surface-container-high">
          <div>
            <h3 className="font-semibold text-lg text-on-surface">Provide Initial Context</h3>
            <p className="text-xs text-on-surface-variant mt-1">
              Optional key-value JSON passed as inputs to the workflow's entry nodes.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-surface-container text-on-surface-variant hover:text-on-surface transition-colors border border-transparent"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-4 bg-surface-container">
          <textarea
            ref={textareaRef}
            value={contextJson}
            onChange={(e) => {
              setContextJson(e.target.value);
              setError(null);
            }}
            onKeyDown={handleKeyDown}
            placeholder='{\n  "key": "value"\n}'
            className="w-full h-48 bg-transparent text-on-surface font-mono text-sm resize-none focus:outline-none focus:ring-1 focus:ring-primary border border-outline-variant p-2"
            spellCheck={false}
          />
          {error && <div className="mt-2 text-error text-sm font-medium">{error}</div>}
        </div>

        <div className="p-4 border-t border-outline bg-surface-container flex justify-end gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 hover:bg-surface-container-high text-on-surface-variant transition-colors font-medium text-sm border border-transparent"
          >
            Cancel
          </button>
          <button
            onClick={handleRun}
            className="px-4 py-2 bg-primary text-on-primary border border-primary hover:bg-primary-dim transition-colors font-medium flex items-center gap-2 text-sm"
          >
            <Play className="h-4 w-4" fill="currentColor" />
            Run Workflow
          </button>
        </div>
      </div>
    </div>
  );
}
