import { Code, Globe, Filter, GitBranch, Clock, Zap } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { NodeTypeInfo } from '@/types/api';

export interface NodePaletteProps {
  nodeTypes: NodeTypeInfo[];
  onAddNode: (type: string) => void;
  className?: string;
}

// Fallback icons map
const ICON_MAP: Record<string, any> = {
  python: Code,
  http: Globe,
  transform: Filter,
  conditional: GitBranch,
  delay: Clock,
  default: Zap,
};

export function NodePalette({ nodeTypes, onAddNode, className }: NodePaletteProps) {
  // Group node types by category
  const categories = nodeTypes.reduce((acc, node) => {
    const category = node.category || 'other';
    if (!acc[category]) {
      acc[category] = [];
    }
    acc[category].push(node);
    return acc;
  }, {} as Record<string, NodeTypeInfo[]>);

  // Sort categories (code, integrations, data, logic, others)
  const categoryOrder = ['code', 'integrations', 'data', 'logic'];
  const sortedCategories = [
    ...categoryOrder.filter(c => categories[c]),
    ...Object.keys(categories).filter(c => !categoryOrder.includes(c))
  ];

  return (
    <div
      className={cn(
        'absolute right-6 top-24 z-10',
        'bg-surface-container border border-outline',
        'p-4 w-64',
        className
      )}
    >
      <h4 className="text-xs font-semibold text-on-surface mb-4 uppercase tracking-wider pl-2">
        Nodes
      </h4>

      <div className="space-y-6 max-h-[70vh] overflow-y-auto pr-2 custom-scrollbar">
        {sortedCategories.map((category) => {
          const nodes = categories[category];
          // Determine category label
          const label = category.charAt(0).toUpperCase() + category.slice(1);

          return (
            <div key={category}>
              <span className="text-[10px] uppercase text-on-surface-variant font-bold tracking-widest pl-2 mb-2 block">
                {label}
              </span>
              <div className="space-y-2">
                {nodes.map((node) => {
                  const Icon = ICON_MAP[node.icon] || ICON_MAP[node.type] || ICON_MAP.default;

                  return (
                    <button
                      key={node.type}
                      onClick={() => onAddNode(node.type)}
                      title={node.description}
                      className={cn(
                        'w-full flex items-center gap-3 p-1.5',
                        'bg-surface-container-high hover:bg-surface-container-highest transition-all text-left',
                        'group focus:outline-none border border-outline-variant'
                      )}
                    >
                      <div
                        className="w-8 h-8 flex items-center justify-center text-on-surface flex-shrink-0 border border-outline"
                        style={{ backgroundColor: node.color || 'hsl(var(--primary))' }}
                      >
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1 py-1">
                        <span className="text-[13px] font-medium text-on-surface block truncate">
                          {node.name}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}

        {nodeTypes.length === 0 && (
          <div className="text-center py-4 text-xs text-on-surface-variant">
            Loading types...
          </div>
        )}
      </div>
    </div>
  );
}

export default NodePalette;
