import { memo, useMemo } from 'react';
import { Handle, Position } from '@xyflow/react';
import {
  Code,
  Globe,
  Filter,
  GitBranch,
  Clock,
  CheckCircle,
  AlertCircle,
  Loader2,
  Trash2,
  Settings
} from 'lucide-react';
import { cn } from '@/lib/utils';

export interface TaskNodeData {
  task_id: string;
  function_name: string;
  python_code: string;
  type: string;
  status?: 'idle' | 'running' | 'completed' | 'failed';
  initial_inputs?: Record<string, string>;
  data_dependencies?: Record<string, string>;
  next_tasks?: string[];
  onDelete?: (id: string) => void;
  onConfigure?: (id: string) => void;
  [key: string]: unknown;
}

interface TaskNodeProps {
  id: string;
  data: TaskNodeData;
  selected?: boolean;
}

// Node type configuration matching NodePalette definitions
const NODE_TYPE_CONFIG = {
  python: {
    name: 'Python Script',
    icon: Code,
    color: '#3572A5',
    bgColor: 'bg-[#3572A5]/10',
    borderColor: 'border-[#3572A5]',
  },
  http: {
    name: 'HTTP Request',
    icon: Globe,
    color: '#10B981',
    bgColor: 'bg-emerald-500/10',
    borderColor: 'border-emerald-500',
  },
  transform: {
    name: 'Transform',
    icon: Filter,
    color: '#8B5CF6',
    bgColor: 'bg-violet-500/10',
    borderColor: 'border-violet-500',
  },
  conditional: {
    name: 'Conditional',
    icon: GitBranch,
    color: '#F59E0B',
    bgColor: 'bg-amber-500/10',
    borderColor: 'border-amber-500',
  },
  delay: {
    name: 'Delay',
    icon: Clock,
    color: '#6B7280',
    bgColor: 'bg-gray-500/10',
    borderColor: 'border-gray-500',
  },
} as const;

type NodeType = keyof typeof NODE_TYPE_CONFIG;

function TaskNode({ id, data, selected }: TaskNodeProps) {
  // Get node type config with fallback to python
  const nodeType = (data.type?.toLowerCase() || 'python') as NodeType;
  const typeConfig = useMemo(() =>
    NODE_TYPE_CONFIG[nodeType] || NODE_TYPE_CONFIG.python,
    [nodeType]
  );

  const TypeIcon = typeConfig.icon;

  const getStatusIcon = () => {
    switch (data.status) {
      case 'running':
        return <Loader2 className="h-4 w-4 text-yellow-500 animate-spin" />;
      case 'completed':
        return <CheckCircle className="h-4 w-4 text-green-500" />;
      case 'failed':
        return <AlertCircle className="h-4 w-4 text-red-500" />;
      default:
        return null;
    }
  };

  const getBorderStyle = () => {
    switch (data.status) {
      case 'running':
        return 'border-yellow-500 shadow-yellow-500/20';
      case 'completed':
        return 'border-green-500 shadow-green-500/20';
      case 'failed':
        return 'border-red-500 shadow-red-500/20';
      default:
        return selected
          ? `${typeConfig.borderColor} shadow-lg`
          : 'border-border';
    }
  };

  return (
    <div
      className={cn(
        'min-w-[220px] max-w-[280px] rounded-xl border-2 bg-card shadow-lg transition-all duration-200',
        getBorderStyle(),
        selected && 'ring-2 ring-primary ring-offset-2 ring-offset-background'
      )}
    >
      {/* Input Handle */}
      <Handle
        type="target"
        position={Position.Top}
        className="!w-3 !h-3 !border-2 !border-background"
        style={{ backgroundColor: typeConfig.color }}
      />

      {/* Header with type icon */}
      <div
        className="flex items-center gap-2 px-3 py-2 rounded-t-lg"
        style={{ backgroundColor: `${typeConfig.color}15` }}
      >
        <div
          className="w-7 h-7 rounded-lg flex items-center justify-center text-white flex-shrink-0"
          style={{ backgroundColor: typeConfig.color }}
        >
          <TypeIcon className="h-4 w-4" />
        </div>
        <div className="flex-1 min-w-0">
          <span className="text-sm font-semibold text-foreground truncate block">
            {data.task_id || 'Untitled'}
          </span>
          <span className="text-[10px] text-muted-foreground">
            {typeConfig.name}
          </span>
        </div>
        <div className="flex items-center gap-1 flex-shrink-0">
          {getStatusIcon()}
          <button
            onClick={(e) => {
              e.stopPropagation();
              data.onConfigure?.(id);
            }}
            className="p-1 rounded hover:bg-secondary/50 text-muted-foreground hover:text-foreground transition-colors"
            title="Configure"
          >
            <Settings className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              data.onDelete?.(id);
            }}
            className="p-1 rounded hover:bg-destructive/20 text-muted-foreground hover:text-destructive transition-colors"
            title="Delete"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="px-3 py-2 space-y-2">
        {/* Function name */}
        <div className="flex items-center gap-2 text-xs">
          <Code className="h-3 w-3 text-muted-foreground" />
          <span className="text-muted-foreground font-mono truncate">
            {data.function_name || 'function'}()
          </span>
        </div>

        {/* Code preview - compact */}
        {data.python_code && (
          <div className="p-2 bg-muted/50 rounded-lg text-[10px] font-mono text-muted-foreground max-h-12 overflow-hidden leading-tight">
            {data.python_code.split('\n').slice(0, 2).join('\n')}
            {data.python_code.split('\n').length > 2 && '...'}
          </div>
        )}

        {/* Schema indicators */}
        <div className="flex items-center gap-2">
          {data.data_dependencies && Object.keys(data.data_dependencies).length > 0 && (
            <span
              className="px-1.5 py-0.5 rounded text-[10px] font-medium"
              style={{
                backgroundColor: `${typeConfig.color}20`,
                color: typeConfig.color
              }}
            >
              {Object.keys(data.data_dependencies).length} input(s)
            </span>
          )}
          {data.next_tasks && data.next_tasks.length > 0 && (
            <span className="px-1.5 py-0.5 bg-accent/20 text-accent-foreground rounded text-[10px] font-medium">
              → {data.next_tasks.length}
            </span>
          )}
        </div>
      </div>

      {/* Output Handle */}
      <Handle
        type="source"
        position={Position.Bottom}
        className="!w-3 !h-3 !border-2 !border-background"
        style={{ backgroundColor: typeConfig.color }}
      />
    </div>
  );
}

export default memo(TaskNode);

