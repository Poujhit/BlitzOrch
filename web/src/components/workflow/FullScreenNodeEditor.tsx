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
    <div className="fixed inset-0 z-[100] bg-[#0f0f12]/95 backdrop-blur-3xl flex animate-in zoom-in-95 fade-in duration-300">

      {/* LEFT SIDEBAR: Context & Settings */}
      <aside className="w-[380px] shrink-0 bg-[#161616] flex flex-col h-full border-r border-white/10 relative z-10 shadow-2xl">
        {/* Sidebar Header */}
        <div className="h-16 border-b border-white/5 flex items-center px-6 gap-3 shrink-0">
          <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: typeColor, boxShadow: `0 0 10px ${typeColor}` }} />
          <div className="flex-1 min-w-0">
            <h1 className="text-sm font-semibold text-white/90 truncate">{nodeData.function_name || nodeData.node_id || 'Untitled Node'}</h1>
            <p className="text-[10px] text-white/40 uppercase tracking-widest truncate">{typeInfo?.name || nodeData.node_type}</p>
          </div>
        </div>

        {/* Sidebar Tabs */}
        <div className="flex border-b border-white/5 px-2 pt-2 bg-[#1c1c1f]/30">
          <button
            onClick={() => setActiveSidebarTab('config')}
            className={cn(
              "flex-1 py-3 text-[11px] font-semibold tracking-wider uppercase transition-all rounded-t-lg",
              activeSidebarTab === 'config' ? "text-white bg-white/5 shadow-inner" : "text-white/40 hover:text-white/80"
            )}
          >
            Settings
          </button>
          <button
            onClick={() => setActiveSidebarTab('inputs')}
            className={cn(
              "flex-1 py-3 text-[11px] font-semibold tracking-wider uppercase transition-all rounded-t-lg",
              activeSidebarTab === 'inputs' ? "text-white bg-white/5 shadow-inner" : "text-white/40 hover:text-white/80"
            )}
          >
            Inputs
          </button>
          <button
            onClick={() => setActiveSidebarTab('outputs')}
            className={cn(
              "flex-1 py-3 text-[11px] font-semibold tracking-wider uppercase transition-all rounded-t-lg",
              activeSidebarTab === 'outputs' ? "text-white bg-white/5 shadow-inner" : "text-white/40 hover:text-white/80"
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
                <label className="block text-xs font-medium text-white/60 mb-2">Function Name</label>
                <input
                  type="text"
                  value={nodeData.function_name || ''}
                  onChange={(e) => onUpdateField('function_name', e.target.value)}
                  className="w-full px-3 py-2.5 bg-[#0f0f12] border border-white/10 rounded-lg text-sm text-white focus:ring-2 focus:ring-primary/50 focus:border-primary transition-all outline-none"
                  placeholder="e.g. process_data"
                />
                <p className="mt-1.5 text-[10px] text-white/40">This name must match the main function defined in your code.</p>
              </div>

              <div>
                <label className="block text-xs font-medium text-white/60 mb-2">Node ID</label>
                <input
                  type="text"
                  value={nodeData.node_id}
                  onChange={(e) => onUpdateField('node_id', e.target.value)}
                  className="w-full px-3 py-2.5 bg-[#0f0f12] border border-white/10 rounded-lg text-sm text-white focus:ring-2 focus:ring-primary/50 focus:border-primary transition-all outline-none"
                  placeholder="unique_node_id"
                />
              </div>
            </div>
          )}

          {/* INPUTS TAB */}
          {activeSidebarTab === 'inputs' && (
            <div className="space-y-6 animate-in fade-in duration-200">
              <div className="space-y-2">
                <label className="block text-xs font-medium text-white/80">Static Inputs</label>
                <p className="text-[10px] text-white/40">JSON object with static parameters</p>
                <div className="border border-white/10 rounded-xl overflow-hidden shadow-inner bg-[#0f0f12]">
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

              <div className="space-y-2 pt-4 border-t border-white/10">
                <label className="block text-xs font-medium text-amber-400">Test Context (Schema Discovery)</label>
                <p className="text-[10px] text-white/40">Provide mock inputs to run the code securely</p>
                <div className="border border-amber-500/20 rounded-xl overflow-hidden shadow-inner bg-amber-500/5">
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
                <div className="pt-4 border-t border-white/10">
                  <label className="block text-xs font-medium text-white/80 mb-3">Incoming Connections</label>
                  <div className="space-y-2">
                    {Object.entries(nodeData.connections).map(([key, sourceId]) => (
                      <div key={key} className="flex flex-col p-3 bg-white/5 rounded-xl border border-white/10 shadow-sm">
                        <code className="text-xs text-primary mb-1">inputs.get('{key}')</code>
                        <span className="text-[10px] text-white/40">Bound to output from: <span className="text-white/70 font-medium">{sourceId}</span></span>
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
                <h5 className="text-xs font-medium text-white/80 mb-2">Discovered Output Schema</h5>
                {(nodeData.output_schema || typeInfo?.output_schema) ? (
                  <div className="p-4 bg-[#0f0f12] rounded-xl border border-white/10 shadow-inner">
                    <pre className="text-[11px] font-mono text-white/60 whitespace-pre-wrap leading-relaxed">
                      {JSON.stringify(nodeData.output_schema || typeInfo?.output_schema, null, 2)}
                    </pre>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center py-12 px-4 border border-dashed border-white/10 rounded-xl bg-white/5 text-center">
                    <AlertTriangle className="h-8 w-8 text-amber-500/50 mb-3" />
                    <p className="text-sm font-medium text-white/60">No schema discovered.</p>
                    <p className="text-[11px] text-white/40 mt-1 max-w-[200px]">Run "Discover Schema" below to auto-detect the output structure.</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* RIGHT MAIN AREA: Monaco Editor Workspace */}
      <main className="flex-1 relative bg-[#1e1e1e] flex flex-col">
        {/* Subtle Workspace Header */}
        <div className="absolute top-0 inset-x-0 h-14 bg-gradient-to-b from-[#1e1e1e] to-transparent z-10 pointer-events-none flex justify-end px-6 items-center">
          <div className="flex items-center gap-2 text-[10px] text-white/20 uppercase tracking-widest font-semibold px-4 py-1.5 rounded-full border border-white/5 bg-white/5 backdrop-blur-md">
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
        <div className="absolute bottom-8 left-1/2 -translate-x-1/2 flex items-center gap-3 p-2 bg-[#161616]/90 backdrop-blur-xl border border-white/10 shadow-2xl rounded-2xl z-20">

          <button
            onClick={onClose}
            className="p-3 text-white/40 hover:text-white hover:bg-white/10 rounded-xl transition-all"
            title="Discard and Close"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="w-px h-8 bg-white/10 mx-1" />

          {onSpeedrun && (
            <button
              onClick={onSpeedrun}
              disabled={isSpeedrunning}
              className={cn(
                "flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-semibold transition-all group",
                isSpeedrunning
                  ? "bg-amber-500/10 text-amber-500 border border-amber-500/20"
                  : "bg-white/5 hover:bg-white/10 text-amber-400 border border-transparent hover:border-white/10"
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
                "flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-semibold transition-all",
                isSavingToLibrary
                  ? "bg-white/5 text-white/40 border border-white/10"
                  : "bg-white/5 hover:bg-white/10 text-white/80 border border-white/10"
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
            className="flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-primary to-accent text-white rounded-xl text-sm font-semibold hover:opacity-90 transition-all shadow-[0_0_20px_rgba(var(--primary-rgb),0.3)] hover:shadow-[0_0_30px_rgba(var(--primary-rgb),0.5)] hover:scale-[1.02]"
          >
            <Check className="w-5 h-5" /> Save Changes
          </button>
        </div>
      </main>

    </div>
  );
}
