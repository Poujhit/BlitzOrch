import { useState, useMemo } from 'react';
import { X, Settings, Code, ArrowDownToLine, ArrowUpFromLine, Zap } from 'lucide-react';
import Editor from '@monaco-editor/react';
import { toast } from 'react-hot-toast';
import { cn } from '@/lib/utils';
import type { TaskNodeData } from './TaskNode';

// Tab options for the node editor
const ALL_TABS = [
  { id: 'settings', name: 'Settings', icon: Settings, forAllTypes: true },
  { id: 'code', name: 'Code', icon: Code, forAllTypes: false, nodeTypes: ['python'] },
  { id: 'inputs', name: 'Inputs', icon: ArrowDownToLine, forAllTypes: true },
  { id: 'outputs', name: 'Outputs', icon: ArrowUpFromLine, forAllTypes: true },
] as const;

type TabId = typeof ALL_TABS[number]['id'];

interface NodeEditorPanelProps {
  nodeData: TaskNodeData;
  onClose: () => void;
  onUpdateField: (field: string, value: any) => void;
  onUpdateCode: (code: string) => void;
  onSpeedrun?: () => void; // For schema discovery
  isSpeedrunning?: boolean;
  onOpenFullScreen?: () => void;
  onSaveToLibrary?: () => void;
  isSavingToLibrary?: boolean;
}

export function NodeEditorPanel({
  nodeData,
  onClose,
  onUpdateField,
  onUpdateCode,
  onSpeedrun,
  isSpeedrunning,
  onOpenFullScreen,
  onSaveToLibrary,
  isSavingToLibrary,
}: NodeEditorPanelProps) {
  const [activeTab, setActiveTab] = useState<TabId>('settings');

  // Use type info from nodeData if available
  const typeInfo = nodeData.nodeTypeInfo;

  const typeColor = typeInfo?.color || '#3572A5';

  // Filter tabs based on node type
  const visibleTabs = useMemo(() => {
    const nodeType = nodeData.node_type?.toLowerCase() || 'python';
    return ALL_TABS.filter(tab => {
      if (tab.forAllTypes) return true;
      if ('nodeTypes' in tab && tab.nodeTypes?.includes(nodeType as 'python')) return true;
      return false;
    });
  }, [nodeData.node_type]);

  const handleConfigUpdate = (key: string, value: any) => {
    const newConfig = { ...nodeData.config, [key]: value };
    onUpdateField('config', newConfig);
  };

  return (
    <div className="absolute top-0 right-0 w-[500px] lg:w-[600px] xl:w-[700px] h-full bg-[#161616]/95 backdrop-blur-3xl shadow-2xl border-l border-white/10 flex flex-col z-50 animate-in slide-in-from-right duration-300">
      {/* Header with node type indicator */}
      <div className="flex items-center justify-between p-5 lg:p-6 border-b border-white/5 bg-[#1c1c1f]/50">
        <div className="flex items-center gap-2">
          <div
            className="w-2 h-6 rounded-full"
            style={{ backgroundColor: typeColor }}
          />
          <div>
            <h3 className="font-semibold text-white/90">{nodeData.node_id || 'Untitled Node'}</h3>
            <span className="text-[10px] text-white/40 uppercase tracking-widest">{typeInfo?.name || nodeData.node_type}</span>
          </div>
        </div>
        <button
          onClick={onClose}
          className="p-1.5 hover:bg-white/10 rounded-full text-white/40 hover:text-white transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Tab Navigation */}
      <div className="flex border-b border-white/5 bg-white/5 px-2 pt-2">
        {visibleTabs.map(({ id, name, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setActiveTab(id)}
            className={cn(
              'flex-1 flex items-center justify-center gap-2 px-4 py-3 text-xs lg:text-sm font-semibold tracking-wide transition-all rounded-t-xl',
              activeTab === id
                ? 'text-white bg-[#1c1c1f] shadow-[inset_0_1px_1px_rgba(255,255,255,0.05)]'
                : 'text-white/40 hover:text-white/80 hover:bg-white/5'
            )}
            style={activeTab === id ? { borderTop: `2px solid ${typeColor}` } : { borderTop: '2px solid transparent' }}
          >
            <Icon className="h-3.5 w-3.5 opacity-70" />
            {name}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto p-5 lg:p-6 space-y-6">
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

            {/* Function Name - only for Python nodes */}
            {nodeData.node_type?.toLowerCase() === 'python' && (
              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1.5">Function Name</label>
                <input
                  type="text"
                  value={nodeData.function_name || ''}
                  onChange={(e) => onUpdateField('function_name', e.target.value)}
                  className="w-full px-3 py-2 bg-input border border-border rounded-lg text-sm text-foreground focus:ring-2 focus:ring-primary/50 focus:border-primary transition-colors"
                />
              </div>
            )}

            {/* Dynamic Config Fields */}
            {typeInfo?.config_spec && Object.keys(typeInfo.config_spec).length > 0 && (
              <div className="pt-2 border-t border-border mt-2 space-y-3">
                <h4 className="text-xs font-semibold text-foreground uppercase tracking-wider">Configuration</h4>
                {nodeData.node_type?.toLowerCase() === 'http' && (
                  <p className="text-[10px] text-emerald-400/90 bg-emerald-500/10 px-3 py-2 rounded-lg border border-emerald-500/20 leading-relaxed">
                    💡 Use <code className="bg-white/10 px-1 rounded font-mono">$key</code> or <code className="bg-white/10 px-1 rounded font-mono">$node.key</code> in body, headers, and params to reference upstream node outputs.
                  </p>
                )}
                {Object.entries(typeInfo.config_spec).map(([key, spec]) => (
                  <div key={key}>
                    <label className="block text-xs font-medium text-muted-foreground mb-1.5">
                      {spec.label || spec.title || key}  {spec.required && <span className="text-red-400">*</span>}
                    </label>
                    {spec.description && spec.type !== 'boolean' && (
                      <p className="text-[10px] text-muted-foreground mb-1.5">{spec.description}</p>
                    )}

                    {/* String input */}
                    {spec.type === 'string' && (
                      <input
                        type="text"
                        value={nodeData.config?.[key] ?? spec.default ?? ''}
                        onChange={(e) => handleConfigUpdate(key, e.target.value)}
                        placeholder={spec.description}
                        className="w-full px-3 py-2 bg-input border border-border rounded-lg text-sm text-foreground focus:ring-2 focus:ring-primary/50 focus:border-primary transition-colors"
                      />
                    )}

                    {/* Number input */}
                    {spec.type === 'number' && (
                      <input
                        type="number"
                        value={nodeData.config?.[key] ?? spec.default ?? 0}
                        onChange={(e) => handleConfigUpdate(key, Number(e.target.value))}
                        className="w-full px-3 py-2 bg-input border border-border rounded-lg text-sm text-foreground focus:ring-2 focus:ring-primary/50 focus:border-primary transition-colors"
                      />
                    )}

                    {/* Boolean checkbox */}
                    {spec.type === 'boolean' && (
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={nodeData.config?.[key] ?? spec.default ?? false}
                          onChange={(e) => handleConfigUpdate(key, e.target.checked)}
                          className="rounded bg-input border-border text-primary focus:ring-primary"
                        />
                        <span className="text-sm font-medium text-foreground">{spec.description}</span>
                      </div>
                    )}

                    {/* Select dropdown */}
                    {spec.type === 'select' && spec.options && (
                      <select
                        value={nodeData.config?.[key] ?? spec.default ?? ''}
                        onChange={(e) => handleConfigUpdate(key, e.target.value)}
                        className="w-full px-3 py-2 bg-input border border-border rounded-lg text-sm text-foreground focus:ring-2 focus:ring-primary/50 focus:border-primary transition-colors"
                      >
                        {!nodeData.config?.[key] && !spec.default && (
                          <option value="" disabled>Select {spec.label || key}</option>
                        )}
                        {spec.options.map((option: string) => (
                          <option key={option} value={option}>{option}</option>
                        ))}
                      </select>
                    )}

                    {/* JSON editor */}
                    {spec.type === 'json' && (
                      <div className="border border-border rounded-lg overflow-hidden">
                        <Editor
                          height="100px"
                          defaultLanguage="json"
                          theme="vs-dark"
                          value={
                            typeof nodeData.config?.[key] === 'string'
                              ? nodeData.config[key]
                              : JSON.stringify(nodeData.config?.[key] ?? spec.default ?? {}, null, 2)
                          }
                          onChange={(val) => {
                            try {
                              const parsed = JSON.parse(val || '{}');
                              handleConfigUpdate(key, parsed);
                            } catch (e) {
                              // Store as string while typing invalid JSON
                              handleConfigUpdate(key, val);
                            }
                          }}
                          options={{
                            minimap: { enabled: false },
                            fontSize: 11,
                            lineNumbers: 'off',
                            scrollBeyondLastLine: false,
                            automaticLayout: true,
                            tabSize: 2,
                          }}
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Code Tab */}
        {activeTab === 'code' && (
          <div className="h-full flex flex-col pt-2 gap-3">
            {onOpenFullScreen && (
              <button
                onClick={onOpenFullScreen}
                className="w-full flex items-center justify-center gap-2 py-3 bg-gradient-to-r from-primary/80 to-primary/60 hover:from-primary hover:to-primary/80 text-white rounded-xl shadow-lg border border-white/10 transition-all font-semibold"
              >
                <Code className="w-5 h-5 text-cyan-200" />
                Open Full Screen Editor
              </button>
            )}
            <div className="flex-1 border border-white/10 rounded-xl overflow-hidden shadow-inner bg-[#1e1e1e]">
              <Editor
                height="100%"
                defaultLanguage="python"
                theme="vs-dark"
                value={nodeData.python_code || ''}
                onChange={(value) => onUpdateCode(value || '')}
                options={{
                  minimap: { enabled: false },
                  fontSize: 14,
                  lineHeight: 22,
                  fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
                  lineNumbers: 'on',
                  scrollBeyondLastLine: false,
                  automaticLayout: true,
                  tabSize: 4,
                  wordWrap: 'on',
                  padding: { top: 16, bottom: 16 },
                }}
              />
            </div>
            <p className="mt-1 text-[10px] text-muted-foreground">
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
            {/* Static Inputs Section */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-medium text-foreground">
                  Static Inputs
                </label>
                <span className="text-[10px] text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
                  Hardcoded values
                </span>
              </div>
              <p className="text-[10px] text-muted-foreground mb-2">
                Define constant input values that will be available to this node. Connections will override static inputs with the same key.
              </p>
              <div className="border border-border rounded-lg overflow-hidden">
                <Editor
                  height="150px"
                  defaultLanguage="json"
                  theme="vs-dark"
                  value={JSON.stringify(nodeData.inputs || {}, null, 2)}
                  onChange={(val) => {
                    try {
                      const parsed = JSON.parse(val || '{}');
                      onUpdateField('inputs', parsed);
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
                    tabSize: 2,
                  }}
                />
              </div>
              {nodeData.inputs && Object.keys(nodeData.inputs).length > 0 && (
                <div className="space-y-1 mt-2">
                  {Object.entries(nodeData.inputs).map(([key, value]) => {
                    const isOverridden = nodeData.connections && key in nodeData.connections;
                    return (
                      <div
                        key={key}
                        className={cn(
                          "flex items-center justify-between p-2 rounded-lg border",
                          isOverridden
                            ? "bg-muted/30 border-dashed border-muted-foreground/30"
                            : "bg-primary/5 border-primary/20"
                        )}
                      >
                        <div className="flex items-center gap-2">
                          <span className={cn(
                            "text-sm font-mono",
                            isOverridden ? "text-muted-foreground line-through" : "text-foreground"
                          )}>
                            {key}
                          </span>
                          {isOverridden && (
                            <span className="text-[10px] text-amber-500 bg-amber-500/10 px-1.5 py-0.5 rounded">
                              overridden by connection
                            </span>
                          )}
                        </div>
                        <span className="text-xs text-muted-foreground font-mono truncate max-w-[120px]">
                          {typeof value === 'object' ? JSON.stringify(value) : String(value)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Connected Inputs Section */}
            <div className="space-y-2 pt-4 border-t border-border">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-medium text-foreground">
                  Connected Inputs
                </label>
                <span className="text-[10px] text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
                  From other nodes
                </span>
              </div>
              <p className="text-[10px] text-muted-foreground">
                Inputs received from connected upstream nodes. These take precedence over static inputs.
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
                  {Object.entries(nodeData.connections).map(([key, sourceId]) => (
                    <div
                      key={key}
                      className="flex items-center justify-between p-2.5 bg-info/10 rounded-lg border border-info/20"
                    >
                      <div className="flex items-center gap-2">
                        <ArrowDownToLine className="h-3.5 w-3.5 text-info" />
                        <span className="text-sm font-mono text-foreground">{key}</span>
                      </div>
                      <span className="text-xs text-muted-foreground">
                        from <code className="bg-muted px-1 py-0.5 rounded">{sourceId}</code>
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-6 text-muted-foreground border border-dashed border-border rounded-lg">
                  <ArrowDownToLine className="h-6 w-6 mx-auto mb-2 opacity-50" />
                  <p className="text-xs">No connections</p>
                  <p className="text-[10px] mt-1 opacity-75">Connect another node's output to this node</p>
                </div>
              )}
            </div>

            {/* Test Inputs for Schema Discovery */}
            <div className="space-y-2 pt-4 border-t border-border">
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
                  height="120px"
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
      <div className="p-5 lg:p-6 border-t border-white/5 bg-[#1c1c1f]/50 backdrop-blur-md">
        <div className="flex gap-3">
          {onSaveToLibrary && (
            <button
              onClick={onSaveToLibrary}
              disabled={isSavingToLibrary}
              className="flex-1 py-3.5 bg-white/5 text-white/80 rounded-xl hover:bg-white/10 transition-colors font-semibold border border-white/10 text-sm lg:text-base disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSavingToLibrary ? 'Saving...' : 'Save to Library'}
            </button>
          )}
          <button
            onClick={() => {
              onClose();
              toast.success('Node updated');
            }}
            className="flex-1 py-3.5 bg-gradient-to-r from-primary to-accent text-white rounded-xl hover:opacity-90 transition-opacity font-semibold shadow-lg shadow-primary/20 text-sm lg:text-base tracking-wide flex items-center justify-center gap-2"
          >
            <span className="opacity-80">✓</span> Save Changes
          </button>
        </div>
      </div>
    </div>
  );
}

export default NodeEditorPanel;
