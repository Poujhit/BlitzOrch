import { useState } from 'react';
import { Plus, Search, Code, Globe, Filter, Box } from 'lucide-react';
import { cn } from '@/lib/utils';
import Editor from '@monaco-editor/react';

// Mock data for initial nodes view
const mockNodes = [
  { id: '1', name: 'HTTP Request', type: 'http', description: 'Make an external HTTP call', icon: Globe, color: '#10B981' },
  { id: '2', name: 'Python Script', type: 'python', description: 'Run custom python code', icon: Code, color: '#3572A5' },
  { id: '3', name: 'Data Filter', type: 'transform', description: 'Filter JSON data', icon: Filter, color: '#8B5CF6' },
];

export default function NodesPage() {
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [activeTab, setActiveTab] = useState<'config' | 'code'>('config');

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Nodes</h1>
          <p className="text-muted-foreground mt-1 text-sm">Create and manage custom workflow nodes</p>
        </div>
        <button
          onClick={() => setShowCreateModal(true)}
          className="flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors shadow-md font-medium"
        >
          <Plus className="h-4 w-4" />
          Create Node
        </button>
      </div>

      <div className="bg-card rounded-2xl p-6 shadow-lg border border-border/50">
        <div className="flex gap-4 mb-6">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search nodes..."
              className="w-full pl-10 pr-4 py-2 bg-input rounded-xl border-none focus:ring-2 focus:ring-primary outline-none transition-shadow text-foreground placeholder:text-muted-foreground shadow-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {mockNodes.map((node) => {
            const Icon = node.icon;
            return (
              <div
                key={node.id}
                className="group relative p-6 rounded-2xl bg-surface border border-border/30 shadow-sm hover:shadow-md transition-all duration-300 overflow-hidden"
              >
                <div
                  className="absolute top-0 right-0 w-32 h-32 bg-gradient-to-br opacity-5 rounded-full blur-2xl -mr-10 -mt-10 transition-opacity group-hover:opacity-10"
                  style={{ backgroundImage: `linear-gradient(to bottom right, ${node.color}, transparent)` }}
                />
                <div className="flex items-start gap-4 mb-4">
                  <div
                    className="p-3 rounded-xl flex-shrink-0 relative overflow-hidden"
                    style={{ backgroundColor: `${node.color}15` }}
                  >
                    <Icon className="h-6 w-6 relative z-10" style={{ color: node.color }} />
                  </div>
                  <div>
                    <h3 className="font-semibold text-foreground text-lg">{node.name}</h3>
                    <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-medium uppercase tracking-wider mt-1 bg-secondary text-muted-foreground">
                      {node.type}
                    </span>
                  </div>
                </div>
                <p className="text-sm text-muted-foreground line-clamp-2">
                  {node.description}
                </p>
                <div className="mt-6 flex justify-end">
                  <button className="text-sm text-primary hover:text-primary/80 font-medium transition-colors">
                    Edit Configuration
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Create Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm">
          <div className="bg-card w-full max-w-3xl rounded-3xl shadow-xl border border-border/50 overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-6 border-b border-border/30 flex justify-between items-center bg-surface">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-primary/10 rounded-xl">
                  <Box className="h-5 w-5 text-primary" />
                </div>
                <h2 className="text-xl font-bold">Create New Node</h2>
              </div>
              <button
                onClick={() => setShowCreateModal(false)}
                className="p-2 hover:bg-secondary rounded-lg text-muted-foreground transition-colors"
              >
                &times;
              </button>
            </div>

            <div className="flex border-b border-border/30 bg-surface/50 px-6">
              <button
                onClick={() => setActiveTab('config')}
                className={cn(
                  "px-4 py-3 text-sm font-medium border-b-2 transition-colors",
                  activeTab === 'config' ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"
                )}
              >
                Configuration
              </button>
              <button
                onClick={() => setActiveTab('code')}
                className={cn(
                  "px-4 py-3 text-sm font-medium border-b-2 transition-colors",
                  activeTab === 'code' ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"
                )}
              >
                Python Implementation
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              {activeTab === 'config' ? (
                <div className="space-y-6">
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-2">Node Name</label>
                    <input type="text" className="w-full px-4 py-2.5 bg-input rounded-xl border-none focus:ring-2 focus:ring-primary shadow-sm" placeholder="e.g. My Custom Action" />
                  </div>
                  <div className="grid grid-cols-2 gap-6">
                    <div>
                      <label className="block text-sm font-medium text-foreground mb-2">Type Category</label>
                      <select className="w-full px-4 py-2.5 bg-input rounded-xl border-none focus:ring-2 focus:ring-primary shadow-sm text-foreground">
                        <option value="python">Python</option>
                        <option value="http">HTTP Request</option>
                        <option value="transform">Data Transform</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-foreground mb-2">Icon Color</label>
                      <div className="flex gap-2 p-1">
                        {['#3b82f6', '#10b981', '#8b5cf6', '#f59e0b', '#ef4444'].map(color => (
                          <button key={color} className="w-8 h-8 rounded-full shadow-sm cursor-pointer" style={{ backgroundColor: color }} />
                        ))}
                      </div>
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-2">Description</label>
                    <textarea className="w-full px-4 py-2.5 bg-input rounded-xl border-none focus:ring-2 focus:ring-primary shadow-sm min-h-[100px]" placeholder="Describe what this node does..." />
                  </div>
                </div>
              ) : (
                <div className="h-full min-h-[300px] rounded-xl overflow-hidden border border-border shadow-sm">
                  <Editor
                    height="100%"
                    defaultLanguage="python"
                    theme="vs-dark"
                    value={`def handle(inputs):\n    """\n    Custom node execution logic.\n    """\n    return {"result": "success"}`}
                    options={{ minimap: { enabled: false }, roundedSelection: true, padding: { top: 16 } }}
                  />
                </div>
              )}
            </div>

            <div className="p-6 border-t border-border/30 bg-surface flex justify-end gap-3 rounded-b-3xl">
              <button
                onClick={() => setShowCreateModal(false)}
                className="px-6 py-2 rounded-xl text-muted-foreground hover:bg-secondary transition-colors"
              >
                Cancel
              </button>
              <button className="px-6 py-2 rounded-xl bg-primary text-primary-foreground font-medium shadow-md hover:shadow-lg transition-all">
                Save Node
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
