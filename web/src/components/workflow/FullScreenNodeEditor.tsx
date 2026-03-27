import { useState } from 'react';
import { Check, Zap, AlertTriangle, Terminal, X } from 'lucide-react';
import Editor from '@monaco-editor/react';
import { toast } from 'react-hot-toast';
import { cn } from '@/lib/utils';
import type { TaskNodeData } from './TaskNode';

interface FullScreenNodeEditorProps {
  nodeData: TaskNodeData;
  onClose: () => void;
  onUpdateField: (field: string, value: any) => void;
  onUpdateCode: (code: string) => void;
  onSpeedrun?: () => void;
  isSpeedrunning?: boolean;
  onSaveToLibrary?: () => void;
  isSavingToLibrary?: boolean;
}

export function FullScreenNodeEditor({
  nodeData,
  onClose,
  onUpdateField,
  onUpdateCode,
  onSpeedrun,
  isSpeedrunning,
  onSaveToLibrary,
  isSavingToLibrary,
}: FullScreenNodeEditorProps) {
  const typeInfo = nodeData.nodeTypeInfo;
  const typeColor = typeInfo?.color || '#3572A5';

  const [activeSidebarTab, setActiveSidebarTab] = useState<'config' | 'inputs' | 'outputs'>('config');

  return (
    <div className="fixed inset-0 z-[100] bg-background/95 flex animate-in zoom-in-95 fade-in duration-300">

      {/* LEFT SIDEBAR: Context & Settings */}
      <aside className="w-[380px] shrink-0 bg-surface-container flex flex-col h-full border-r border-outline relative z-10">
        {/* Sidebar Header */}
        <div className="h-16 border-b border-outline flex items-center px-6 gap-3 shrink-0">
          <div className="w-2 h-6" style={{ backgroundColor: typeColor }} />
          <div className="flex-1 min-w-0">
            <h1 className="text-sm font-semibold text-on-surface truncate">{nodeData.function_name || nodeData.node_id || 'Untitled Node'}</h1>
            <p className="text-[10px] text-on-surface-variant uppercase tracking-widest truncate">{typeInfo?.name || nodeData.node_type}</p>
          </div>
        </div>

        {/* Sidebar Tabs */}
        <div className="flex border-b border-outline px-2 pt-2 bg-surface-container-high">
          <button
            onClick={() => setActiveSidebarTab('config')}
            className={cn(
              "flex-1 py-3 text-[11px] font-semibold tracking-wider uppercase transition-all",
              activeSidebarTab === 'config' ? "text-on-surface bg-surface-container border-t border-x border-outline border-b-0 -mb-[1px]" : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container"
            )}
          >
            Settings
          </button>
          <button
            onClick={() => setActiveSidebarTab('inputs')}
            className={cn(
              "flex-1 py-3 text-[11px] font-semibold tracking-wider uppercase transition-all",
              activeSidebarTab === 'inputs' ? "text-on-surface bg-surface-container border-t border-x border-outline border-b-0 -mb-[1px]" : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container"
            )}
          >
            Inputs
          </button>
          <button
            onClick={() => setActiveSidebarTab('outputs')}
            className={cn(
              "flex-1 py-3 text-[11px] font-semibold tracking-wider uppercase transition-all",
              activeSidebarTab === 'outputs' ? "text-on-surface bg-surface-container border-t border-x border-outline border-b-0 -mb-[1px]" : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container"
            )}
          >
            Outputs
          </button>
        </div>

        {/* Sidebar Content Scroll Area */}
        <div className="flex-1 overflow-y-auto p-6 scrollbar-thin scrollbar-thumb-white/10 scrollbar-track-transparent">

          {/* CONFIG TAB */}
          {activeSidebarTab === 'config' && (
            <div className="space-y-6">
              <div>
                <label className="block text-xs font-medium text-on-surface mb-2">Function Name</label>
                <input
                  type="text"
                  value={nodeData.function_name || ''}
                  onChange={(e) => onUpdateField('function_name', e.target.value)}
                  className="w-full px-3 py-2.5 bg-background border border-outline-variant text-sm text-on-surface focus:ring-1 focus:ring-primary focus:border-primary transition-all outline-none"
                  placeholder="e.g. process_data"
                />
                <p className="mt-1.5 text-[10px] text-on-surface-variant">This name must match the main function defined in your code.</p>
              </div>

              <div>
                <label className="block text-xs font-medium text-on-surface mb-2">Node ID</label>
                <input
                  type="text"
                  value={nodeData.node_id}
                  onChange={(e) => onUpdateField('node_id', e.target.value)}
                  className="w-full px-3 py-2.5 bg-background border border-outline-variant text-sm text-on-surface focus:ring-1 focus:ring-primary focus:border-primary transition-all outline-none"
                  placeholder="unique_node_id"
                />
              </div>
            </div>
          )}

          {/* INPUTS TAB */}
          {activeSidebarTab === 'inputs' && (
            <div className="space-y-6 animate-in fade-in duration-200">
              <div className="space-y-2">
                <label className="block text-xs font-medium text-on-surface">Static Inputs</label>
                <p className="text-[10px] text-on-surface-variant">JSON object with static parameters</p>
                <div className="border border-outline overflow-hidden bg-background">
                  <Editor
                    height="180px"
                    defaultLanguage="json"
                    theme="vs-dark"
                    value={JSON.stringify(nodeData.inputs || {}, null, 2)}
                    onChange={(val) => {
                      try {
                        const parsed = JSON.parse(val || '{}');
                        onUpdateField('inputs', parsed);
                      } catch (e) { }
                    }}
                    options={{ minimap: { enabled: false }, fontSize: 12, lineNumbers: 'off', tabSize: 2, padding: { top: 12, bottom: 12 } }}
                  />
                </div>
              </div>

              <div className="space-y-2 pt-4 border-t border-outline">
                <label className="block text-xs font-medium text-primary">Test Context (Schema Discovery)</label>
                <p className="text-[10px] text-on-surface-variant">Provide mock inputs to run the code securely</p>
                <div className="border border-primary overflow-hidden bg-primary/10">
                  <Editor
                    height="180px"
                    defaultLanguage="json"
                    theme="vs-dark"
                    value={JSON.stringify(nodeData.test_inputs || {}, null, 2)}
                    onChange={(val) => {
                      try {
                        const parsed = JSON.parse(val || '{}');
                        onUpdateField('test_inputs', parsed);
                      } catch (e) { }
                    }}
                    options={{ minimap: { enabled: false }, fontSize: 12, lineNumbers: 'off', tabSize: 2, padding: { top: 12, bottom: 12 } }}
                  />
                </div>
              </div>

              {nodeData.connections && Object.keys(nodeData.connections).length > 0 && (
                <div className="pt-4 border-t border-outline">
                  <label className="block text-xs font-medium text-on-surface mb-3">Incoming Connections</label>
                  <div className="space-y-2">
                    {Object.entries(nodeData.connections).map(([key, sourceId]) => (
                      <div key={key} className="flex flex-col p-3 bg-surface-container-high border border-outline-variant">
                        <code className="text-xs text-primary mb-1">inputs.get('{key}')</code>
                        <span className="text-[10px] text-on-surface-variant">Bound to output from: <span className="text-on-surface font-medium">{sourceId}</span></span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* OUTPUTS TAB */}
          {activeSidebarTab === 'outputs' && (
            <div className="space-y-6 animate-in fade-in duration-200">
              <div>
                <h5 className="text-xs font-medium text-on-surface mb-2">Discovered Output Schema</h5>
                {(nodeData.output_schema || typeInfo?.output_schema) ? (
                  <div className="p-4 bg-background border border-outline">
                    <pre className="text-[11px] font-mono text-on-surface-variant whitespace-pre-wrap leading-relaxed">
                      {JSON.stringify(nodeData.output_schema || typeInfo?.output_schema, null, 2)}
                    </pre>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center py-12 px-4 border border-dashed border-outline-variant bg-surface-container-high text-center">
                    <AlertTriangle className="h-8 w-8 text-primary/50 mb-3" />
                    <p className="text-sm font-medium text-on-surface">No schema discovered.</p>
                    <p className="text-[11px] text-on-surface-variant mt-1 max-w-[200px]">Run "Discover Schema" below to auto-detect the output structure.</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* RIGHT MAIN AREA: Monaco Editor Workspace */}
      <main className="flex-1 relative bg-surface-container flex flex-col">
        {/* Subtle Workspace Header */}
        <div className="absolute top-0 inset-x-0 h-14 bg-gradient-to-b from-surface-container to-transparent z-10 pointer-events-none flex justify-end px-6 items-center">
          <div className="flex items-center gap-2 text-[10px] text-on-surface-variant uppercase tracking-widest font-semibold px-4 py-1.5 border border-outline bg-surface-container-high font-mono">
            <Terminal className="w-3 h-3" /> Python 3.11 Runtime
          </div>
        </div>

        {/* The Editor */}
        <div className="flex-1 mt-6 relative">
          <Editor
            height="100%"
            defaultLanguage="python"
            theme="vs-dark"
            value={nodeData.python_code || ''}
            onChange={(value) => onUpdateCode(value || '')}
            options={{
              minimap: { enabled: true, renderCharacters: false, scale: 0.75 },
              fontSize: 15,
              lineHeight: 26,
              fontFamily: "'JetBrains Mono', 'Fira Code', 'Menlo', 'Monaco', 'Courier New', monospace",
              fontLigatures: true,
              lineNumbers: 'on',
              scrollBeyondLastLine: true,
              automaticLayout: true,
              padding: { top: 24, bottom: 100 }, // Padding for floating dock
              cursorBlinking: 'smooth',
              cursorSmoothCaretAnimation: 'on',
              smoothScrolling: true,
              renderWhitespace: 'selection',
            }}
          />
        </div>

        {/* Floating Action Dock (Bottom Center) */}
        <div className="absolute bottom-8 left-1/2 -translate-x-1/2 flex items-center gap-3 p-2 bg-surface-container border border-outline z-20">

          <button
            onClick={onClose}
            className="p-3 text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-all border border-transparent"
            title="Discard and Close"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="w-px h-8 bg-outline mx-1" />

          {onSpeedrun && (
            <button
              onClick={onSpeedrun}
              disabled={isSpeedrunning}
              className={cn(
                "flex items-center gap-2 px-5 py-3 text-sm font-semibold transition-all group",
                isSpeedrunning
                  ? "bg-primary/20 text-primary border border-primary/50"
                  : "bg-surface-container-high text-primary hover:bg-surface-container-highest border border-outline-variant hover:border-outline"
              )}
            >
              <Zap className={cn("w-4 h-4", isSpeedrunning ? "animate-pulse" : "group-hover:scale-110 transition-transform")} />
              {isSpeedrunning ? "Executing..." : "Discover Schema"}
            </button>
          )}

          {onSaveToLibrary && (
            <button
              onClick={onSaveToLibrary}
              disabled={isSavingToLibrary}
              className={cn(
                "flex items-center gap-2 px-5 py-3 text-sm font-semibold transition-all",
                isSavingToLibrary
                  ? "bg-surface-container-high text-on-surface-variant border border-outline-variant opacity-50"
                  : "bg-surface-container-high text-on-surface hover:bg-surface-container-highest border border-outline"
              )}
            >
              {isSavingToLibrary ? "Saving..." : "Save to Library"}
            </button>
          )}

          <button
            onClick={() => {
              onClose();
              toast.success('Code saved locally');
            }}
            className="flex items-center gap-2 px-6 py-3 bg-primary hover:bg-primary-dim text-on-primary border border-primary text-sm font-semibold transition-all label-md"
          >
            <Check className="w-5 h-5" /> Save Changes
          </button>
        </div>
      </main>

    </div>
  );
}
