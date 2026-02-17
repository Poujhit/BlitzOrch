import { useState } from 'react';
import { X, CheckCircle, AlertCircle, Terminal, FileJson, Activity, Clock } from 'lucide-react';
import Editor from '@monaco-editor/react';
import { cn } from '@/lib/utils';
import type { ExecuteWorkflowResponse } from '@/types/api';

interface ExecutionResultModalProps {
  result: ExecuteWorkflowResponse;
  onClose: () => void;
}

type TabId = 'outputs' | 'statuses' | 'logs' | 'raw';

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
                  {result.execution_time_seconds.toFixed(3)}s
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

        {/* Error Message Baner */}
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
            Task Statuses
          </button>
          <button
            onClick={() => setActiveTab('logs')}
            className={cn(
              "flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors",
              activeTab === 'logs'
                ? "border-primary text-foreground bg-primary/5"
                : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/50"
            )}
          >
            <Terminal className="h-4 w-4" />
            Logs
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
        <div className="flex-1 overflow-hidden bg-[#1e1e1e]">
          {activeTab === 'outputs' && (
            <Editor
              height="100%"
              defaultLanguage="json"
              theme="vs-dark"
              value={JSON.stringify(result.task_outputs, null, 2)}
              options={{
                readOnly: true,
                minimap: { enabled: false },
                fontSize: 13,
                wordWrap: 'on',
                scrollBeyondLastLine: false,
              }}
            />
          )}

          {activeTab === 'statuses' && (
            <Editor
              height="100%"
              defaultLanguage="json"
              theme="vs-dark"
              value={JSON.stringify(result.task_statuses, null, 2)}
              options={{
                readOnly: true,
                minimap: { enabled: false },
                fontSize: 13,
                wordWrap: 'on',
                scrollBeyondLastLine: false,
              }}
            />
          )}

          {activeTab === 'logs' && (
            <Editor
              height="100%"
              defaultLanguage="plaintext" // or "log" if supported, but plaintext is safe
              theme="vs-dark"
              value={result.historical_log || "No logs available."}
              options={{
                readOnly: true,
                minimap: { enabled: true },
                fontSize: 12,
                wordWrap: 'on',
                scrollBeyondLastLine: false,
              }}
            />
          )}

          {activeTab === 'raw' && (
            <Editor
              height="100%"
              defaultLanguage="json"
              theme="vs-dark"
              value={JSON.stringify(result, null, 2)}
              options={{
                readOnly: true,
                minimap: { enabled: false },
                fontSize: 13,
                wordWrap: 'on',
                scrollBeyondLastLine: false,
              }}
            />
          )}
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
