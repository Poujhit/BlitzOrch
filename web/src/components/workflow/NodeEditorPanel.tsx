import { useState } from 'react';
import { X, Settings, Code, ArrowDownToLine, ArrowUpFromLine, Zap } from 'lucide-react';
import Editor from '@monaco-editor/react';
import { toast } from 'react-hot-toast';
import { cn } from '@/lib/utils';
import type { TaskNodeData } from './TaskNode';

// Tab options for the node editor
const TABS = [
  { id: 'settings', name: 'Settings', icon: Settings },
  { id: 'code', name: 'Code', icon: Code },
  { id: 'inputs', name: 'Inputs', icon: ArrowDownToLine },
  { id: 'outputs', name: 'Outputs', icon: ArrowUpFromLine },
] as const;

type TabId = typeof TABS[number]['id'];

interface NodeEditorPanelProps {
  nodeData: TaskNodeData;
  onClose: () => void;
  onUpdateField: (field: string, value: string | Record<string, string>) => void;
  onUpdateCode: (code: string) => void;
  onSpeedrun?: () => void; // For schema discovery
  isSpeedrunning?: boolean;
}

export function NodeEditorPanel({
  nodeData,
  onClose,
  onUpdateField,
  onUpdateCode,
  onSpeedrun,
  isSpeedrunning,
}: NodeEditorPanelProps) {
  const [activeTab, setActiveTab] = useState<TabId>('code');

  // Get node type color for styling
  const getTypeColor = () => {
    switch (nodeData.type?.toLowerCase()) {
      case 'python': return '#3572A5';
      case 'http': return '#10B981';
      case 'transform': return '#8B5CF6';
      case 'conditional': return '#F59E0B';
      case 'delay': return '#6B7280';
      default: return '#3572A5';
    }
  };

  const typeColor = getTypeColor();

  return (
    <div className="absolute right-0 top-0 h-full w-[480px] bg-card border-l border-border shadow-2xl flex flex-col z-50">
      {/* Header with node type indicator */}
      <div className="flex items-center justify-between p-3 border-b border-border">
        <div className="flex items-center gap-2">
          <div
            className="w-2 h-6 rounded-full"
            style={{ backgroundColor: typeColor }}
          />
          <div>
            <h3 className="font-semibold text-foreground">{nodeData.task_id || 'Untitled Node'}</h3>
            <span className="text-xs text-muted-foreground">{nodeData.type || 'python'}</span>
          </div>
        </div>
        <button
          onClick={onClose}
          className="p-1.5 hover:bg-secondary rounded-lg text-muted-foreground hover:text-foreground transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Tab Navigation */}
      <div className="flex border-b border-border bg-muted/30">
        {TABS.map(({ id, name, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setActiveTab(id)}
            className={cn(
              'flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-medium transition-colors',
              activeTab === id
                ? 'text-foreground border-b-2 bg-card'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'
            )}
            style={activeTab === id ? { borderColor: typeColor } : undefined}
          >
            <Icon className="h-3.5 w-3.5" />
            {name}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto p-4">
        {/* Settings Tab */}
        {activeTab === 'settings' && (
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1.5">Node ID</label>
              <input
                type="text"
                value={nodeData.task_id}
                onChange={(e) => onUpdateField('task_id', e.target.value)}
                className="w-full px-3 py-2 bg-input border border-border rounded-lg text-sm text-foreground focus:ring-2 focus:ring-primary/50 focus:border-primary transition-colors"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1.5">Function Name</label>
              <input
                type="text"
                value={nodeData.function_name}
                onChange={(e) => onUpdateField('function_name', e.target.value)}
                className="w-full px-3 py-2 bg-input border border-border rounded-lg text-sm text-foreground focus:ring-2 focus:ring-primary/50 focus:border-primary transition-colors"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1.5">Node Type</label>
              <select
                value={nodeData.type || 'python'}
                onChange={(e) => onUpdateField('type', e.target.value)}
                className="w-full px-3 py-2 bg-input border border-border rounded-lg text-sm text-foreground focus:ring-2 focus:ring-primary/50 focus:border-primary transition-colors"
              >
                <option value="python">Python Script</option>
                <option value="http">HTTP Request</option>
                <option value="transform">Transform</option>
                <option value="conditional">Conditional</option>
                <option value="delay">Delay</option>
              </select>
            </div>
          </div>
        )}

        {/* Code Tab */}
        {activeTab === 'code' && (
          <div className="h-full flex flex-col">
            <div className="flex-1 border border-border rounded-lg overflow-hidden min-h-[400px]">
              <Editor
                height="100%"
                defaultLanguage="python"
                theme="vs-dark"
                value={nodeData.python_code}
                onChange={(value) => onUpdateCode(value || '')}
                options={{
                  minimap: { enabled: false },
                  fontSize: 13,
                  lineNumbers: 'on',
                  scrollBeyondLastLine: false,
                  automaticLayout: true,
                  tabSize: 4,
                  wordWrap: 'on',
                }}
              />
            </div>
          </div>
        )}

        {/* Inputs Tab */}
        {activeTab === 'inputs' && (
          <div className="space-y-4">
            <p className="text-xs text-muted-foreground">
              Inputs are defined by connecting nodes. Each incoming connection provides data to this node.
            </p>

            {nodeData.data_dependencies && Object.keys(nodeData.data_dependencies).length > 0 ? (
              <div className="space-y-2">
                <label className="block text-xs font-medium text-muted-foreground">Connected Inputs</label>
                {Object.entries(nodeData.data_dependencies).map(([key, sourceId]) => (
                  <div
                    key={key}
                    className="flex items-center justify-between p-2.5 bg-muted/50 rounded-lg border border-border"
                  >
                    <div className="flex items-center gap-2">
                      <ArrowDownToLine className="h-3.5 w-3.5 text-muted-foreground" />
                      <span className="text-sm font-mono text-foreground">{key}</span>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      from <code className="bg-muted px-1 py-0.5 rounded">{sourceId}</code>
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-8 text-muted-foreground">
                <ArrowDownToLine className="h-8 w-8 mx-auto mb-2 opacity-50" />
                <p className="text-sm">No inputs connected</p>
                <p className="text-xs mt-1">Connect another node's output to this node</p>
              </div>
            )}

            {nodeData.initial_inputs && Object.keys(nodeData.initial_inputs).length > 0 && (
              <div className="space-y-2">
                <label className="block text-xs font-medium text-muted-foreground">Initial Inputs</label>
                {Object.entries(nodeData.initial_inputs).map(([key, value]) => (
                  <div key={key} className="flex items-center gap-2 p-2 bg-muted/30 rounded-lg">
                    <span className="text-xs font-mono">{key}:</span>
                    <span className="text-xs text-muted-foreground truncate">{value}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Outputs Tab */}
        {activeTab === 'outputs' && (
          <div className="space-y-4">
            <p className="text-xs text-muted-foreground">
              Outputs are inferred from what your function returns. Use the Discover button to run your node once and infer the output schema.
            </p>

            {/* Speedrun / Discover Schema button */}
            {onSpeedrun && (
              <button
                onClick={onSpeedrun}
                disabled={isSpeedrunning}
                className={cn(
                  'w-full flex items-center justify-center gap-2 px-4 py-3',
                  'bg-gradient-to-r from-amber-500 to-orange-500 text-white',
                  'rounded-lg font-medium shadow-lg hover:shadow-xl',
                  'disabled:opacity-50 disabled:cursor-not-allowed',
                  'transition-all duration-200'
                )}
              >
                <Zap className={cn('h-4 w-4', isSpeedrunning && 'animate-pulse')} />
                {isSpeedrunning ? 'Discovering...' : '⚡ Discover Output Schema'}
              </button>
            )}

            {nodeData.next_tasks && nodeData.next_tasks.length > 0 ? (
              <div className="space-y-2">
                <label className="block text-xs font-medium text-muted-foreground">Connected Outputs</label>
                {nodeData.next_tasks.map((targetId) => (
                  <div
                    key={targetId}
                    className="flex items-center justify-between p-2.5 bg-muted/50 rounded-lg border border-border"
                  >
                    <div className="flex items-center gap-2">
                      <ArrowUpFromLine className="h-3.5 w-3.5 text-muted-foreground" />
                      <span className="text-sm text-foreground">→ {targetId}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-8 text-muted-foreground">
                <ArrowUpFromLine className="h-8 w-8 mx-auto mb-2 opacity-50" />
                <p className="text-sm">No outputs connected</p>
                <p className="text-xs mt-1">Connect this node to another node's input</p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="p-3 border-t border-border">
        <button
          onClick={() => {
            onClose();
            toast.success('Node updated');
          }}
          className="w-full py-2.5 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors font-medium"
        >
          Done
        </button>
      </div>
    </div>
  );
}

export default NodeEditorPanel;
