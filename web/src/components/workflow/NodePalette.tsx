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
        'absolute left-4 top-4 z-10',
        'bg-card/95 backdrop-blur-sm rounded-xl shadow-xl',
        'border border-border/50 p-3 w-56',
        className
      )}
    >
      <h4 className="text-xs font-semibold text-muted-foreground mb-3 uppercase tracking-wider">
        Add Node
      </h4>

      <div className="space-y-4 max-h-[70vh] overflow-y-auto pr-1">
        {sortedCategories.map((category) => {
          const nodes = categories[category];
          // Determine category label
          const label = category.charAt(0).toUpperCase() + category.slice(1);

          return (
            <div key={category}>
              <span className="text-[10px] uppercase text-muted-foreground/70 font-medium">
                {label}
              </span>
              <div className="mt-1 space-y-1">
                {nodes.map((node) => {
                  const Icon = ICON_MAP[node.icon] || ICON_MAP[node.type] || ICON_MAP.default;

                  return (
                    <button
                      key={node.type}
                      onClick={() => onAddNode(node.type)}
                      title={node.description}
                      className={cn(
                        'w-full flex items-center gap-3 p-2 rounded-lg',
                        'hover:bg-muted/80 transition-colors text-left',
                        'group focus:outline-none focus:ring-2 focus:ring-primary/50'
                      )}
                    >
                      <div
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-white flex-shrink-0"
                        style={{ backgroundColor: node.color || '#64748b' }}
                      >
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <span className="text-sm font-medium text-foreground block truncate">
                          {node.name}
                        </span>
                        <span className="text-[10px] text-muted-foreground line-clamp-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          {node.description}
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
          <div className="text-center py-4 text-xs text-muted-foreground">
            Loading types...
          </div>
        )}
      </div>
    </div>
  );
}

export default NodePalette;
