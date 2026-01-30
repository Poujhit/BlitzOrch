import { Code, Globe, Filter, GitBranch, Clock } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface NodeTypeDefinition {
  type: string;
  name: string;
  description: string;
  icon: React.ReactNode;
  color: string;
  category: 'code' | 'integrations' | 'data' | 'logic';
}

// Node types matching the backend NodeTypeRegistry
export const NODE_TYPES: NodeTypeDefinition[] = [
  {
    type: 'python',
    name: 'Python Script',
    description: 'Execute custom Python code',
    icon: <Code className="h-4 w-4" />,
    color: '#3572A5',
    category: 'code',
  },
  {
    type: 'http',
    name: 'HTTP Request',
    description: 'Make HTTP API requests',
    icon: <Globe className="h-4 w-4" />,
    color: '#10B981',
    category: 'integrations',
  },
  {
    type: 'transform',
    name: 'Transform',
    description: 'Transform data with expressions',
    icon: <Filter className="h-4 w-4" />,
    color: '#8B5CF6',
    category: 'data',
  },
  {
    type: 'conditional',
    name: 'Conditional',
    description: 'Branch workflow based on conditions',
    icon: <GitBranch className="h-4 w-4" />,
    color: '#F59E0B',
    category: 'logic',
  },
  {
    type: 'delay',
    name: 'Delay',
    description: 'Wait for a duration',
    icon: <Clock className="h-4 w-4" />,
    color: '#6B7280',
    category: 'logic',
  },
];

// Group node types by category
const CATEGORIES = [
  { key: 'code', name: 'Code' },
  { key: 'integrations', name: 'Integrations' },
  { key: 'data', name: 'Data' },
  { key: 'logic', name: 'Logic' },
] as const;

interface NodePaletteProps {
  onAddNode: (type: string) => void;
  className?: string;
}

export function NodePalette({ onAddNode, className }: NodePaletteProps) {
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

      <div className="space-y-4">
        {CATEGORIES.map(({ key, name }) => {
          const nodesInCategory = NODE_TYPES.filter((n) => n.category === key);
          if (nodesInCategory.length === 0) return null;

          return (
            <div key={key}>
              <span className="text-[10px] uppercase text-muted-foreground/70 font-medium">
                {name}
              </span>
              <div className="mt-1 space-y-1">
                {nodesInCategory.map(({ type, name: nodeName, icon, color, description }) => (
                  <button
                    key={type}
                    onClick={() => onAddNode(type)}
                    title={description}
                    className={cn(
                      'w-full flex items-center gap-3 p-2 rounded-lg',
                      'hover:bg-muted/80 transition-colors text-left',
                      'group focus:outline-none focus:ring-2 focus:ring-primary/50'
                    )}
                  >
                    <div
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-white flex-shrink-0"
                      style={{ backgroundColor: color }}
                    >
                      {icon}
                    </div>
                    <div className="min-w-0">
                      <span className="text-sm font-medium text-foreground block truncate">
                        {nodeName}
                      </span>
                      <span className="text-[10px] text-muted-foreground line-clamp-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        {description}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default NodePalette;
