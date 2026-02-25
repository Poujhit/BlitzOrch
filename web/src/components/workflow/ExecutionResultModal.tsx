import { useState } from 'react';
import { X, CheckCircle, AlertCircle, FileJson, Activity, Clock } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ExecuteWorkflowResponse } from '@/types/api';

interface ExecutionResultModalProps {
  result: ExecuteWorkflowResponse;
  onClose: () => void;
}

type TabId = 'outputs' | 'statuses' | 'raw';

function JsonView({ data }: { data: unknown }) {
  return (
    <pre
      className="p-4 text-sm font-mono text-[#d4d4d4] whitespace-pre-wrap break-words leading-relaxed"
    >
      {JSON.stringify(data, null, 2)}
    </pre>
  );
}

export function ExecutionResultModal({ result, onClose }: ExecutionResultModalProps) {
  const [activeTab, setActiveTab] = useState<TabId>('outputs');

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-[100] p-6">
      <div className="bg-card border border-border rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">

        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border bg-muted/30">
          <div className="flex items-center gap-3">
            <div className={cn(
              "p-2 rounded-full",
              result.success ? "bg-green-500/10 text-green-500" : "bg-red-500/10 text-red-500"
            )}>
              {result.success ? <CheckCircle className="h-5 w-5" /> : <AlertCircle className="h-5 w-5" />}
            </div>
            <div>
              <h3 className="font-semibold text-lg text-foreground">
                Execution {result.success ? 'Completed' : 'Failed'}
              </h3>
              <div className="flex items-center gap-3 text-xs text-muted-foreground">
                <span className="font-mono">{result.instance_id}</span>
                <span>•</span>
                <span className="flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  {(result.execution_time_ms / 1000).toFixed(3)}s
                </span>
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-secondary rounded-lg text-muted-foreground hover:text-foreground transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Error Message Banner */}
        {!result.success && result.error_message && (
          <div className="p-3 bg-destructive/10 border-b border-destructive/20 text-destructive text-sm font-medium px-6">
            Error: {result.error_message}
          </div>
        )}

        {/* Tabs */}
        <div className="flex border-b border-border">
          <button
            onClick={() => setActiveTab('outputs')}
            className={cn(
              "flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors",
              activeTab === 'outputs'
                ? "border-primary text-foreground bg-primary/5"
                : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/50"
            )}
          >
            <FileJson className="h-4 w-4" />
            Outputs
          </button>
          <button
            onClick={() => setActiveTab('statuses')}
            className={cn(
              "flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors",
              activeTab === 'statuses'
                ? "border-primary text-foreground bg-primary/5"
                : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/50"
            )}
          >
            <Activity className="h-4 w-4" />
            Node Statuses
          </button>
          <button
            onClick={() => setActiveTab('raw')}
            className={cn(
              "flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors",
              activeTab === 'raw'
                ? "border-primary text-foreground bg-primary/5"
                : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/50"
            )}
          >
            <FileJson className="h-4 w-4" />
            Raw Response
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-auto bg-[#1e1e1e]">
          {activeTab === 'outputs' && <JsonView data={result.node_outputs} />}
          {activeTab === 'statuses' && <JsonView data={result.node_statuses} />}
          {activeTab === 'raw' && <JsonView data={result} />}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-border bg-card flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors font-medium"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
