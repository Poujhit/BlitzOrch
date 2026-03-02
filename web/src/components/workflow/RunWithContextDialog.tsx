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
      <div className="bg-card border border-border rounded-xl shadow-2xl w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between p-4 border-b border-border bg-muted/30">
          <div>
            <h3 className="font-semibold text-lg text-foreground">Provide Initial Context</h3>
            <p className="text-xs text-muted-foreground mt-1">
              Optional key-value JSON passed as inputs to the workflow's entry nodes.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-secondary rounded-lg text-muted-foreground hover:text-foreground transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-4 bg-[#1e1e1e]">
          <textarea
            ref={textareaRef}
            value={contextJson}
            onChange={(e) => {
              setContextJson(e.target.value);
              setError(null);
            }}
            onKeyDown={handleKeyDown}
            placeholder='{\n  "key": "value"\n}'
            className="w-full h-48 bg-transparent text-[#d4d4d4] font-mono text-sm resize-none focus:outline-none focus:ring-1 focus:ring-primary/50 rounded p-2"
            spellCheck={false}
          />
          {error && <div className="mt-2 text-destructive text-sm font-medium">{error}</div>}
        </div>

        <div className="p-4 border-t border-border bg-card flex justify-end gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 hover:bg-secondary text-muted-foreground rounded-lg transition-colors font-medium text-sm"
          >
            Cancel
          </button>
          <button
            onClick={handleRun}
            className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors font-medium flex items-center gap-2 text-sm"
          >
            <Play className="h-4 w-4" fill="currentColor" />
            Run Workflow
          </button>
        </div>
      </div>
    </div>
  );
}
