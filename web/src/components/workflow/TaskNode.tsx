import { memo } from 'react';
import { Handle, Position } from '@xyflow/react';
import { Code, CheckCircle, AlertCircle, Clock, Trash2, Settings } from 'lucide-react';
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
  [key: string]: unknown; // Index signature for React Flow compatibility
}

interface TaskNodeProps {
  id: string;
  data: TaskNodeData;
  selected?: boolean;
}

function TaskNode({ id, data, selected }: TaskNodeProps) {
  const getStatusIcon = () => {
    switch (data.status) {
      case 'running':
        return <Clock className="h-4 w-4 text-warning animate-pulse" />;
      case 'completed':
        return <CheckCircle className="h-4 w-4 text-success" />;
      case 'failed':
        return <AlertCircle className="h-4 w-4 text-destructive" />;
      default:
        return <Code className="h-4 w-4 text-primary" />;
    }
  };

  const getStatusColor = () => {
    switch (data.status) {
      case 'running':
        return 'border-warning bg-warning/10';
      case 'completed':
        return 'border-success bg-success/10';
      case 'failed':
        return 'border-destructive bg-destructive/10';
      default:
        return selected ? 'border-primary bg-primary/10' : 'border-border bg-card';
    }
  };

  return (
    <div
      className={cn(
        'min-w-[200px] max-w-[280px] rounded-lg border-2 shadow-lg transition-all duration-200',
        getStatusColor(),
        selected && 'ring-2 ring-primary ring-offset-2 ring-offset-background'
      )}
    >
      {/* Input Handle */}
      <Handle
        type="target"
        position={Position.Top}
        className="!w-3 !h-3 !bg-primary !border-2 !border-background"
      />

      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-border/50">
        <div className="flex items-center gap-2 min-w-0">
          {getStatusIcon()}
          <span className="text-sm font-semibold text-foreground truncate">
            {data.task_id || 'Untitled Task'}
          </span>
        </div>
        <div className="flex items-center gap-1 flex-shrink-0">
          <button
            onClick={(e) => {
              e.stopPropagation();
              data.onConfigure?.(id);
            }}
            className="p-1 rounded hover:bg-secondary/50 text-muted-foreground hover:text-foreground transition-colors"
          >
            <Settings className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              data.onDelete?.(id);
            }}
            className="p-1 rounded hover:bg-destructive/20 text-muted-foreground hover:text-destructive transition-colors"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="px-3 py-2 space-y-1">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="px-1.5 py-0.5 bg-primary/20 text-primary rounded text-[10px] font-medium uppercase">
            {data.type || 'python'}
          </span>
          <span className="truncate">{data.function_name || 'function'}</span>
        </div>

        {/* Code preview */}
        {data.python_code && (
          <div className="mt-2 p-2 bg-muted/50 rounded text-[10px] font-mono text-muted-foreground max-h-16 overflow-hidden">
            {data.python_code.split('\n').slice(0, 3).join('\n')}
            {data.python_code.split('\n').length > 3 && '...'}
          </div>
        )}

        {/* Data dependencies indicator */}
        {data.data_dependencies && Object.keys(data.data_dependencies).length > 0 && (
          <div className="flex items-center gap-1 text-[10px] text-info">
            <span className="px-1.5 py-0.5 bg-info/20 rounded">
              {Object.keys(data.data_dependencies).length} input(s)
            </span>
          </div>
        )}
      </div>

      {/* Output Handle */}
      <Handle
        type="source"
        position={Position.Bottom}
        className="!w-3 !h-3 !bg-accent !border-2 !border-background"
      />
    </div>
  );
}

export default memo(TaskNode);
