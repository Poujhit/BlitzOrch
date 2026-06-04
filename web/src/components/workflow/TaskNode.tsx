import { memo } from 'react';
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
import type { NodeTypeInfo } from '@/types/api';

export interface TaskNodeData {
  node_id: string;
  node_type: string;
  function_name?: string;
  python_code?: string;
  config?: Record<string, any>;
  inputs?: Record<string, any>;
  test_inputs?: Record<string, any>;  // Test data for speedrun/schema discovery
  input_schema?: Record<string, any>;
  output_schema?: Record<string, any>;
  connections?: Record<string, string>;
  next_nodes?: string[];
  resource_tier?: string;
  dependencies?: string[];
  status?: 'idle' | 'running' | 'completed' | 'failed';

  // UI callbacks
  onDelete?: (id: string) => void;
  onConfigure?: (id: string) => void;

  // Additional props passed for UI
  nodeTypeInfo?: NodeTypeInfo;

  [key: string]: unknown;
}

interface TaskNodeProps {
  id: string;
  data: TaskNodeData;
  selected?: boolean;
}

// Fallback config if type info not provided
const FALLBACK_CONFIG: Record<string, any> = {
  python: { name: 'Python Script', icon: Code, color: '#3572A5' },
  http: { name: 'HTTP Request', icon: Globe, color: '#10B981' },
  transform: { name: 'Transform', icon: Filter, color: '#8B5CF6' },
  conditional: { name: 'Conditional', icon: GitBranch, color: '#F59E0B' },
  delay: { name: 'Delay', icon: Clock, color: '#6B7280' },
};

function TaskNode({ id, data, selected }: TaskNodeProps) {
  // Use provided info or fallback
  const typeInfo = data.nodeTypeInfo || {
    name: data.node_type,
    color: '#64748b',
    icon: Code,
    ...FALLBACK_CONFIG[data.node_type?.toLowerCase() || 'python']
  };

  // Resolve icon component
  const IconComponent = (typeInfo.icon as any) || Code;

  // Live execution status → glow + border style
  const isExecuting = data.status === 'running' || data.status === 'completed' || data.status === 'failed';
  const getStatusStyles = () => {
    switch (data.status) {
      case 'running':
        return 'border-primary';
      case 'completed':
        return 'border-primary';
      case 'failed':
        return 'border-error';
      default:
        return 'border-outline-variant';
    }
  };

  const getStatusIcon = () => {
    switch (data.status) {
      case 'running':
        return <Loader2 className="h-4 w-4 text-primary animate-spin" />;
      case 'completed':
        return <CheckCircle className="h-4 w-4 text-primary" />;
      case 'failed':
        return <AlertCircle className="h-4 w-4 text-error" />;
      default:
        return null;
    }
  };

  const isConditional = data.node_type?.toLowerCase() === 'conditional';

  return (
    <div
      className={cn(
        'group flex items-center gap-3 pr-2 pl-1.5 py-1.5 bg-surface-container border transition-all duration-300 min-w-[200px]',
        getStatusStyles(),
        data.status === 'running' && 'animate-pulse',
        selected && 'ring-1 ring-primary ring-offset-1 ring-offset-background'
      )}
    >
      {/* Input Handle (Left) */}
      <Handle
        type="target"
        position={Position.Left}
        className="!w-2.5 !h-2.5 !border !border-outline !bg-surface-container !-left-1.5"
      />

      {/* Icon with glow */}
      <div className="relative flex-shrink-0">
        <div
          className="relative w-8 h-8 flex items-center justify-center text-white border border-outline z-10"
          style={{ backgroundColor: typeInfo.color }}
        >
          <IconComponent className="h-4 w-4 drop-shadow-md" />
        </div>
      </div>

      {/* Node Info */}
      <div className="flex-1 min-w-0 py-1">
        <span className="text-sm font-semibold text-on-surface truncate block tracking-wide">
          {data.function_name || data.node_id || typeInfo.name}
        </span>
        <span className="label-sm text-on-surface-variant block truncate mt-0.5">
          {typeInfo.name}
        </span>
      </div>

      {/* Actions — status icon always visible during execution, other buttons on hover */}
      <div className={cn(
        'flex items-center gap-1 pr-1 transition-opacity',
        isExecuting ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
      )}>
        {getStatusIcon()}
        <button
          onClick={(e) => {
            e.stopPropagation();
            data.onConfigure?.(id);
          }}
          className={cn(
            'p-1.5 border border-transparent hover:border-outline hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface transition-colors',
            isExecuting && !selected && 'hidden'
          )}
          title="Configure"
        >
          <Settings className="h-3.5 w-3.5" />
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            data.onDelete?.(id);
          }}
          className={cn(
            'p-1.5 border border-transparent hover:border-error hover:bg-error-container/10 text-on-surface-variant hover:text-error transition-colors',
            isExecuting && !selected && 'hidden'
          )}
          title="Delete"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Output Handle(s) (Right) */}
      {isConditional ? (
        <ConditionalHandles />
      ) : (
        <Handle
          type="source"
          position={Position.Right}
          className="!w-2.5 !h-2.5 !border !border-outline !bg-surface-container !-right-1.5"
        />
      )}
    </div>
  );
}

// Sub-component for Conditional Node Handles (True/False)
function ConditionalHandles() {
  return (
    <div className="absolute -right-2 top-0 bottom-0 flex flex-col justify-center gap-2">
      <Handle
        type="source"
        position={Position.Right}
        id="true"
        className="!w-2.5 !h-2.5 !border !border-primary !bg-primary !relative !transform-none !right-0"
        title="True branch"
      />
      <Handle
        type="source"
        position={Position.Right}
        id="false"
        className="!w-2.5 !h-2.5 !border !border-error !bg-error !relative !transform-none !right-0"
        title="False branch"
      />
    </div>
  );
}

export default memo(TaskNode);
