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
          ? `border-[${typeInfo.color}] shadow-lg` // Note: dynamic classes might not work with arbitrary colors, inline style is better
          : 'border-border';
    }
  };

  const isConditional = data.node_type?.toLowerCase() === 'conditional';

  return (
    <div
      className={cn(
        'min-w-[220px] max-w-[280px] rounded-xl border-2 bg-card shadow-lg transition-all duration-200',
        getBorderStyle(),
        selected && 'ring-2 ring-primary ring-offset-2 ring-offset-background'
      )}
      style={selected ? { borderColor: typeInfo.color } : undefined}
    >
      {/* Input Handle */}
      <Handle
        type="target"
        position={Position.Top}
        className="!w-3 !h-3 !border-2 !border-background"
        style={{ backgroundColor: typeInfo.color }}
      />

      {/* Header with type icon */}
      <div
        className="flex items-center gap-2 px-3 py-2 rounded-t-lg"
        style={{ backgroundColor: `${typeInfo.color}15` }}
      >
        <div
          className="w-7 h-7 rounded-lg flex items-center justify-center text-white flex-shrink-0"
          style={{ backgroundColor: typeInfo.color }}
        >
          <IconComponent className="h-4 w-4" />
        </div>
        <div className="flex-1 min-w-0">
          <span className="text-sm font-semibold text-foreground truncate block">
            {data.node_id || 'Untitled'}
          </span>
          <span className="text-[10px] text-muted-foreground">
            {typeInfo.name}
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
        {/* Python node: Show function name and code preview */}
        {data.node_type?.toLowerCase() === 'python' && (
          <>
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
          </>
        )}

        {/* HTTP node: Show URL and method */}
        {data.node_type?.toLowerCase() === 'http' && data.config && (
          <div className="text-xs space-y-1">
            {data.config.method && (
              <span className="px-1.5 py-0.5 bg-emerald-500/20 text-emerald-500 rounded font-medium text-[10px]">
                {data.config.method}
              </span>
            )}
            {data.config.url && (
              <p className="text-muted-foreground font-mono text-[10px] truncate" title={data.config.url}>
                {data.config.url}
              </p>
            )}
          </div>
        )}

        {/* Transform node: Show expression */}
        {data.node_type?.toLowerCase() === 'transform' && data.config && (
          <div className="text-xs">
            {data.config.expression && (
              <p className="text-muted-foreground font-mono text-[10px] truncate" title={data.config.expression}>
                {data.config.expression}
              </p>
            )}
          </div>
        )}

        {/* Conditional node body */}
        {isConditional && (
          <ConditionalNodeBody config={data.config} />
        )}

        {/* Delay node: Show duration */}
        {data.node_type?.toLowerCase() === 'delay' && data.config && (
          <div className="text-xs">
            <p className="text-muted-foreground">
              Wait: <span className="font-mono">{data.config.duration_ms || 1000}ms</span>
            </p>
          </div>
        )}

        {/* Schema indicators */}
        <div className="flex items-center gap-2 flex-wrap">
          {data.inputs && Object.keys(data.inputs).length > 0 && (
            <span
              className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-emerald-500/20 text-emerald-600"
              title="Static inputs (hardcoded values)"
            >
              {Object.keys(data.inputs).length} static
            </span>
          )}
          {data.connections && Object.keys(data.connections).length > 0 && (
            <span
              className="px-1.5 py-0.5 rounded text-[10px] font-medium"
              style={{
                backgroundColor: `${typeInfo.color}20`,
                color: typeInfo.color
              }}
              title="Connected inputs (from other nodes)"
            >
              {Object.keys(data.connections).length} connected
            </span>
          )}
          {data.next_nodes && data.next_nodes.length > 0 && (
            <span className="px-1.5 py-0.5 bg-accent/20 text-accent-foreground rounded text-[10px] font-medium">
              → {data.next_nodes.length}
            </span>
          )}
        </div>
      </div>

      {/* Conditional Footer (Visual Labels) */}
      {isConditional && (
        <div className="grid grid-cols-2 gap-2 px-2 pb-2">
          <div className="bg-green-500/10 border border-green-500/20 rounded py-1 flex justify-center items-center">
            <span className="text-[10px] font-bold text-green-600">True</span>
          </div>
          <div className="bg-red-500/10 border border-red-500/20 rounded py-1 flex justify-center items-center">
            <span className="text-[10px] font-bold text-red-600">False</span>
          </div>
        </div>
      )}

      {/* Output Handle(s) */}
      {isConditional ? (
        <ConditionalHandles />
      ) : (
        /* Regular node: Single output handle */
        <Handle
          type="source"
          position={Position.Bottom}
          className="!w-3 !h-3 !border-2 !border-background"
          style={{ backgroundColor: typeInfo.color }}
        />
      )}
    </div>
  );
}

// Sub-component for Conditional Node Body Info
function ConditionalNodeBody({ config }: { config?: Record<string, any> }) {
  if (!config) return null;
  return (
    <div className="text-xs mb-1">
      {config.condition && (
        <p className="text-muted-foreground font-mono text-[10px] truncate" title={config.condition}>
          if: {config.condition}
        </p>
      )}
      {!config.condition && (
        <span className="text-muted-foreground text-[10px] italic">No condition set</span>
      )}
    </div>
  );
}

// Sub-component for Conditional Node Handles (True/False)
function ConditionalHandles() {
  return (
    <>
      {/* True branch - left side (25%) */}
      <Handle
        type="source"
        position={Position.Bottom}
        id="true"
        className="!w-3.5 !h-3.5 !border-2 !border-background !-bottom-1.5"
        style={{ left: '25%', backgroundColor: '#22c55e' }}
        title="True branch"
      />

      {/* False branch - right side (75%) */}
      <Handle
        type="source"
        position={Position.Bottom}
        id="false"
        className="!w-3.5 !h-3.5 !border-2 !border-background !-bottom-1.5"
        style={{ left: '75%', backgroundColor: '#ef4444' }}
        title="False branch"
      />
    </>
  );
}

export default memo(TaskNode);
