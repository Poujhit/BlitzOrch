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
  onUpdateField: (field: string, value: any) => void;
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
  const [activeTab, setActiveTab] = useState<TabId>('settings');

  // Use type info from nodeData if available
  const typeInfo = nodeData.nodeTypeInfo;

  const typeColor = typeInfo?.color || '#3572A5';

  const handleConfigUpdate = (key: string, value: any) => {
    const newConfig = { ...nodeData.config, [key]: value };
    onUpdateField('config', newConfig);
  };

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
            <h3 className="font-semibold text-foreground">{nodeData.node_id || 'Untitled Node'}</h3>
            <span className="text-xs text-muted-foreground">{typeInfo?.name || nodeData.node_type}</span>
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
                value={nodeData.node_id}
                onChange={(e) => onUpdateField('node_id', e.target.value)}
                className="w-full px-3 py-2 bg-input border border-border rounded-lg text-sm text-foreground focus:ring-2 focus:ring-primary/50 focus:border-primary transition-colors"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1.5">Function Name</label>
              <input
                type="text"
                value={nodeData.function_name || ''}
                onChange={(e) => onUpdateField('function_name', e.target.value)}
                className="w-full px-3 py-2 bg-input border border-border rounded-lg text-sm text-foreground focus:ring-2 focus:ring-primary/50 focus:border-primary transition-colors"
              />
            </div>

            {/* Dynamic Config Fields */}
            {typeInfo?.config_spec && Object.keys(typeInfo.config_spec).length > 0 && (
              <div className="pt-2 border-t border-border mt-2 space-y-3">
                <h4 className="text-xs font-semibold text-foreground uppercase tracking-wider">Configuration</h4>
                {Object.entries(typeInfo.config_spec).map(([key, spec]) => (
                  <div key={key}>
                    <label className="block text-xs font-medium text-muted-foreground mb-1.5">
                      {spec.title || key}  {spec.required && <span className="text-red-400">*</span>}
                    </label>
                    {spec.type === 'string' && (
                      <input
                        type="text"
                        value={nodeData.config?.[key] || ''}
                        onChange={(e) => handleConfigUpdate(key, e.target.value)}
                        placeholder={spec.description}
                        className="w-full px-3 py-2 bg-input border border-border rounded-lg text-sm text-foreground focus:ring-2 focus:ring-primary/50 focus:border-primary transition-colors"
                      />
                    )}
                    {spec.type === 'number' && (
                      <input
                        type="number"
                        value={nodeData.config?.[key] || 0}
                        onChange={(e) => handleConfigUpdate(key, Number(e.target.value))}
                        className="w-full px-3 py-2 bg-input border border-border rounded-lg text-sm text-foreground focus:ring-2 focus:ring-primary/50 focus:border-primary transition-colors"
                      />
                    )}
                    {spec.type === 'boolean' && (
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={!!nodeData.config?.[key]}
                          onChange={(e) => handleConfigUpdate(key, e.target.checked)}
                          className="rounded bg-input border-border text-primary focus:ring-primary"
                        />
                        <span className="text-sm font-medium text-foreground">{spec.description}</span>
                      </div>
                    )}
                    {/* Add select or other types as needed */}
                  </div>
                ))}
              </div>
            )}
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
                value={nodeData.python_code || ''}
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
            <p className="mt-2 text-[10px] text-muted-foreground">
              Tip: Use <code>inputs.get('key')</code> to access input data.
              {typeInfo && Object.keys(typeInfo.config_spec || {}).length > 0 && (
                <span> Use <code>config.get('key')</code> to access configuration.</span>
              )}
            </p>
          </div>
        )}

        {/* Inputs Tab */}
        {activeTab === 'inputs' && (
          <div className="space-y-4">
            <p className="text-xs text-muted-foreground">
              Inputs are defined by connecting nodes. Each incoming connection provides data to this node.
            </p>

            {/* Input Schema if available */}
            {typeInfo?.input_schema && (
              <div className="p-3 bg-muted/30 rounded-lg border border-border mb-4">
                <h5 className="text-xs font-semibold text-foreground mb-2">Expected Inputs</h5>
                <pre className="text-[10px] font-mono text-muted-foreground whitespace-pre-wrap">
                  {JSON.stringify(typeInfo.input_schema, null, 2)}
                </pre>
              </div>
            )}

            {nodeData.connections && Object.keys(nodeData.connections).length > 0 ? (
              <div className="space-y-2">
                <label className="block text-xs font-medium text-muted-foreground">Connected Inputs</label>
                {Object.entries(nodeData.connections).map(([key, sourceId]) => (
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

            {/* Test Inputs for Schema Discovery */}
            <div className="space-y-2 mt-4 pt-4 border-t border-border">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-medium text-muted-foreground">
                  Test Inputs (for Schema Discovery)
                </label>
                <Zap className="h-3.5 w-3.5 text-amber-500" />
              </div>
              <p className="text-[10px] text-muted-foreground mb-2">
                Provide sample input values to test your node and discover output schema.
                {nodeData.connections && Object.keys(nodeData.connections).length > 0 && (
                  <span className="block mt-1">
                    Connected inputs: <code className="bg-muted px-1 rounded">{Object.keys(nodeData.connections).join(', ')}</code>
                  </span>
                )}
              </p>
              <div className="border border-border rounded-lg overflow-hidden">
                <Editor
                  height="150px"
                  defaultLanguage="json"
                  theme="vs-dark"
                  value={JSON.stringify(nodeData.test_inputs || {}, null, 2)}
                  onChange={(val) => {
                    try {
                      const parsed = JSON.parse(val || '{}');
                      onUpdateField('test_inputs', parsed);
                    } catch (e) {
                      // ignore invalid json while typing
                    }
                  }}
                  options={{
                    minimap: { enabled: false },
                    fontSize: 11,
                    lineNumbers: 'off',
                    scrollBeyondLastLine: false,
                    automaticLayout: true,
                  }}
                />
              </div>
            </div>
          </div>
        )}

        {/* Outputs Tab */}
        {activeTab === 'outputs' && (
          <div className="space-y-4">
            <p className="text-xs text-muted-foreground">
              Outputs are inferred from what your function returns.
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

            {/* Output Schema if available */}
            {(nodeData.output_schema || typeInfo?.output_schema) && (
              <div className="p-3 bg-muted/30 rounded-lg border border-border mt-3">
                <h5 className="text-xs font-semibold text-foreground mb-2">
                  {nodeData.output_schema ? 'Inferred Output Schema' : 'Default Output Schema'}
                </h5>
                <pre className="text-[10px] font-mono text-muted-foreground whitespace-pre-wrap">
                  {JSON.stringify(nodeData.output_schema || typeInfo?.output_schema, null, 2)}
                </pre>
              </div>
            )}

            {nodeData.next_nodes && nodeData.next_nodes.length > 0 ? (
              <div className="space-y-2 mt-4">
                <label className="block text-xs font-medium text-muted-foreground">Connected Outputs</label>
                {nodeData.next_nodes.map((targetId) => (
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
