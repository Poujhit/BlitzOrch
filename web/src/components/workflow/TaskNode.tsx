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

  const isConditional = data.node_type?.toLowerCase() === 'conditional';

  return (
    <div
      className={cn(
        'group flex items-center gap-3 pr-2 pl-1.5 py-1.5 rounded-full bg-[#1c1c1f] shadow-lg border border-white/5 transition-all duration-300 min-w-[200px]',
        selected && 'ring-2 ring-primary ring-offset-2 ring-offset-[#161616]'
      )}
    >
      {/* Input Handle (Left) */}
      <Handle
        type="target"
        position={Position.Left}
        className="!w-2.5 !h-2.5 !bor !border-border !bg-[#1c1c1f] !-left-1.5"
      />

      {/* Icon with glow */}
      <div className="relative flex-shrink-0">
        <div
          className="absolute inset-0 rounded-full blur-md opacity-40 mix-blend-screen"
          style={{ backgroundColor: typeInfo.color }}
        />
        <div
          className="relative w-8 h-8 rounded-full flex items-center justify-center text-white shadow-inner border border-white/10 z-10"
          style={{ backgroundColor: typeInfo.color, boxShadow: 'inset 0 2px 4px rgba(255,255,255,0.3)' }}
        >
          <IconComponent className="h-4 w-4 drop-shadow-md" />
        </div>
      </div>

      {/* Node Info */}
      <div className="flex-1 min-w-0 py-1">
        <span className="text-sm font-semibold text-white/90 truncate block tracking-wide">
          {data.function_name || data.node_id || typeInfo.name}
        </span>
        <span className="text-[10px] text-white/40 uppercase tracking-widest block truncate">
          {typeInfo.name}
        </span>
      </div>

      {/* Actions (Hover) */}
      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity pr-1">
        {getStatusIcon()}
        <button
          onClick={(e) => {
            e.stopPropagation();
            data.onConfigure?.(id);
          }}
          className="p-1.5 rounded-full hover:bg-white/10 text-white/40 hover:text-white transition-colors"
          title="Configure"
        >
          <Settings className="h-3.5 w-3.5" />
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            data.onDelete?.(id);
          }}
          className="p-1.5 rounded-full hover:bg-red-500/20 text-white/40 hover:text-red-400 transition-colors"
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
          className="!w-2.5 !h-2.5 !border !border-border !bg-[#1c1c1f] !-right-1.5"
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
        className="!w-2.5 !h-2.5 !border !border-green-500/50 !bg-green-500 !relative !transform-none !right-0"
        title="True branch"
      />
      <Handle
        type="source"
        position={Position.Right}
        id="false"
        className="!w-2.5 !h-2.5 !border !border-red-500/50 !bg-red-500 !relative !transform-none !right-0"
        title="False branch"
      />
    </div>
  );
}

export default memo(TaskNode);
