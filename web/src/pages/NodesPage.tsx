import { useState } from 'react';
import { Plus, Search, Code, Globe, Filter, Box, X } from 'lucide-react';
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
          className="flex items-center gap-2 px-4 py-2 bg-primary hover:bg-primary-dim text-on-primary border border-primary transition-colors font-medium label-md"
        >
          <Plus className="h-4 w-4" />
          Create Node
        </button>
      </div>

      <div className="bg-surface-container p-6 border border-outline">
        <div className="flex gap-4 mb-6">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-on-surface-variant" />
            <input
              type="text"
              placeholder="Search nodes..."
              className="w-full pl-10 pr-4 py-2 bg-background border border-outline-variant focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-shadow text-on-surface placeholder:text-on-surface-variant"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {mockNodes.map((node) => {
            const Icon = node.icon;
            return (
              <div
                key={node.id}
                className="group relative p-6 bg-surface-container-high border border-outline-variant hover:border-outline transition-all duration-300"
              >
                <div
                  className="absolute top-0 right-0 w-32 h-32 opacity-5 -mr-10 -mt-10 transition-opacity group-hover:opacity-10"
                  style={{ backgroundImage: `linear-gradient(to bottom right, ${node.color}, transparent)` }}
                />
                <div className="flex items-start gap-4 mb-4">
                  <div
                    className="p-3 border border-outline flex-shrink-0 relative"
                    style={{ backgroundColor: `${node.color}15`, borderColor: `${node.color}50` }}
                  >
                    <Icon className="h-6 w-6 relative z-10" style={{ color: node.color }} />
                  </div>
                  <div>
                    <h3 className="font-semibold text-on-surface text-lg">{node.name}</h3>
                    <span className="inline-block px-2 py-0.5 border border-outline-variant mt-1 bg-surface-container text-on-surface-variant font-medium tracking-wider label-sm uppercase">
                      {node.type}
                    </span>
                  </div>
                </div>
                <p className="text-sm text-on-surface-variant line-clamp-2">
                  {node.description}
                </p>
                <div className="mt-6 flex justify-end relative z-20">
                  <button className="text-sm text-primary hover:text-primary-dim font-medium transition-colors cursor-pointer">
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/95">
          <div className="bg-surface-container w-full max-w-3xl border border-outline flex flex-col max-h-[90vh]">
            <div className="p-6 border-b border-outline flex justify-between items-center bg-surface-container-high">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-primary/10 border border-primary/20">
                  <Box className="h-5 w-5 text-primary" />
                </div>
                <h2 className="text-xl font-bold text-on-surface">Create New Node</h2>
              </div>
              <button
                onClick={() => setShowCreateModal(false)}
                className="p-2 hover:bg-surface-container-highest text-on-surface-variant border border-transparent transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex border-b border-outline bg-surface-container">
              <button
                onClick={() => setActiveTab('config')}
                className={cn(
                  "px-4 py-3 text-sm font-medium border-b-2 transition-colors",
                  activeTab === 'config' ? "border-primary text-primary bg-surface-container-high text-on-surface" : "border-transparent text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high"
                )}
              >
                Configuration
              </button>
              <button
                onClick={() => setActiveTab('code')}
                className={cn(
                  "px-4 py-3 text-sm font-medium border-b-2 transition-colors",
                  activeTab === 'code' ? "border-primary text-primary bg-surface-container-high text-on-surface" : "border-transparent text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high"
                )}
              >
                Python Implementation
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 bg-surface-container">
              {activeTab === 'config' ? (
                <div className="space-y-6">
                  <div>
                    <label className="block text-sm font-medium text-on-surface mb-2">Node Name</label>
                    <input type="text" className="w-full px-4 py-2.5 bg-background border border-outline-variant focus:border-primary focus:ring-1 focus:ring-primary text-on-surface" placeholder="e.g. My Custom Action" />
                  </div>
                  <div className="grid grid-cols-2 gap-6">
                    <div>
                      <label className="block text-sm font-medium text-on-surface mb-2">Type Category</label>
                      <select className="w-full px-4 py-2.5 bg-background border border-outline-variant focus:border-primary focus:ring-1 focus:ring-primary text-on-surface">
                        <option value="python">Python</option>
                        <option value="http">HTTP Request</option>
                        <option value="transform">Data Transform</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-on-surface mb-2">Icon Color</label>
                      <div className="flex gap-2 p-1">
                        {['#3b82f6', '#10b981', '#8b5cf6', '#f59e0b', '#ef4444'].map(color => (
                          <button key={color} className="w-8 h-8 border border-outline-variant cursor-pointer" style={{ backgroundColor: color }} />
                        ))}
                      </div>
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-on-surface mb-2">Description</label>
                    <textarea className="w-full px-4 py-2.5 bg-background border border-outline-variant focus:border-primary focus:ring-1 focus:ring-primary text-on-surface min-h-[100px]" placeholder="Describe what this node does..." />
                  </div>
                </div>
              ) : (
                <div className="h-full min-h-[300px] border border-outline bg-background">
                  <Editor
                    height="100%"
                    defaultLanguage="python"
                    theme="vs-dark"
                    value={`def handle(inputs):\n    """\n    Custom node execution logic.\n    """\n    return {"result": "success"}`}
                    options={{ minimap: { enabled: false }, padding: { top: 16 } }}
                  />
                </div>
              )}
            </div>

            <div className="p-6 border-t border-outline bg-surface-container-high flex justify-end gap-3">
              <button
                onClick={() => setShowCreateModal(false)}
                className="px-6 py-2 border border-outline bg-surface-container text-on-surface hover:bg-surface-container-highest transition-colors font-medium label-md"
              >
                Cancel
              </button>
              <button className="px-6 py-2 bg-primary hover:bg-primary-dim text-on-primary border border-primary transition-colors font-medium label-md">
                Save Node
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
