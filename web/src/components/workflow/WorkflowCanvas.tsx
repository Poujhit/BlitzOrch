import { useCallback, useState, useRef, useEffect, useMemo } from 'react';
import {
  ReactFlow,
  Controls,
  Background,
  MiniMap,
  addEdge,
  useNodesState,
  useEdgesState,
  type Connection,
  type Edge,
  type Node,
  Panel,
  MarkerType,
  BackgroundVariant,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Save, Play } from 'lucide-react';
import { toast } from 'react-hot-toast';
import TaskNode, { type TaskNodeData } from './TaskNode';
import NodePalette from './NodePalette';
import NodeEditorPanel from './NodeEditorPanel';
import apiClient from '@/lib/api';
import type { WorkflowDefinition, NodeDefinition, NodeTypeInfo } from '@/types/api';

const reactFlowNodeTypes = {
  taskNode: TaskNode,
};

interface WorkflowCanvasProps {
  workflow?: WorkflowDefinition;
  nodeTypes: NodeTypeInfo[];
  onSave?: (workflow: WorkflowDefinition) => void;
  onRun?: (workflowId: string) => void;
  isLoading?: boolean;
}

// Convert workflow definition to React Flow nodes and edges
function workflowToNodesAndEdges(
  workflow: WorkflowDefinition,
  availableNodeTypes: NodeTypeInfo[],
  actions: { onConfigure: (id: string) => void; onDelete: (id: string) => void }
) {
  const nodes: Node[] = [];
  const edges: Edge[] = [];

  // Position nodes in a grid
  const GRID_X = 300;
  const GRID_Y = 180;
  const positions: Record<string, { x: number; y: number }> = {};

  // Simple layout: sequential with branching
  let row = 0;
  const visited = new Set<string>();

  const calculatePositions = (nodeId: string, col: number) => {
    if (visited.has(nodeId)) return;
    visited.add(nodeId);

    const node = workflow.nodes.find(n => n.node_id === nodeId);
    if (!node) return;

    // Use saved position if available
    if (node.position_x !== 0 || node.position_y !== 0) {
      positions[nodeId] = { x: node.position_x, y: node.position_y };
    } else {
      positions[nodeId] = { x: col * GRID_X, y: row * GRID_Y };
    }

    // Position next nodes
    const nextNodes = node.next_nodes || [];
    nextNodes.forEach((nextId, idx) => {
      if (!visited.has(nextId)) {
        row++;
        calculatePositions(nextId, col + idx);
      }
    });
  };

  // Find root nodes (no incoming connections)
  const connectedNodes = new Set<string>();
  workflow.nodes.forEach(node => {
    if (node.connections) {
      Object.values(node.connections).forEach(sourceId => connectedNodes.add(sourceId));
    }
    node.next_nodes?.forEach(next => connectedNodes.add(next));
  });

  const rootNodes = workflow.nodes.filter(n => !connectedNodes.has(n.node_id));
  if (rootNodes.length === 0 && workflow.nodes.length > 0) {
    rootNodes.push(workflow.nodes[0]);
  }

  rootNodes.forEach((node, idx) => {
    calculatePositions(node.node_id, idx);
    row++;
  });

  // Handle remaining
  workflow.nodes.forEach((node, idx) => {
    if (!positions[node.node_id]) {
      positions[node.node_id] = {
        x: node.position_x || (idx % 3) * GRID_X,
        y: node.position_y || Math.floor(idx / 3) * GRID_Y
      };
    }
  });

  // Create nodes
  workflow.nodes.forEach(node => {
    const position = positions[node.node_id] || { x: 0, y: 0 };
    const typeInfo = availableNodeTypes.find(t => t.type === node.node_type);

    nodes.push({
      id: node.node_id,
      type: 'taskNode',
      position,
      data: {
        node_id: node.node_id,
        node_type: node.node_type,
        function_name: node.function_name,
        python_code: node.python_code,
        config: node.config,
        inputs: node.inputs,
        test_inputs: node.test_inputs,
        connections: node.connections,
        next_nodes: node.next_nodes,
        input_schema: node.input_schema,
        output_schema: node.output_schema,
        status: 'idle',
        nodeTypeInfo: typeInfo,
        onConfigure: (id) => actions.onConfigure(id),
        onDelete: (id) => actions.onDelete(id),
      } as TaskNodeData,
    });
  });

  // Create edges from connections
  workflow.nodes.forEach(node => {
    if (node.connections) {
      Object.entries(node.connections).forEach(([key, sourceNodeId]) => {
        edges.push({
          id: `${sourceNodeId}-${node.node_id}-${key}`,
          source: sourceNodeId,
          target: node.node_id,
          label: key,
          animated: true,
          markerEnd: { type: MarkerType.ArrowClosed },
          style: { stroke: 'hsl(var(--info))' },
        });
      });
    }
  });

  // Create edges from next_nodes (if not already covered by connections)
  // Note: BlitzOrch seems to use connections for data flow and next_nodes for control flow?
  // Or maybe they are redundant? We'll add them if missing.
  workflow.nodes.forEach(node => {
    node.next_nodes?.forEach(nextNodeId => {
      const existingEdge = edges.find(e => e.source === node.node_id && e.target === nextNodeId);
      if (!existingEdge) {
        edges.push({
          id: `${node.node_id}-${nextNodeId}`,
          source: node.node_id,
          target: nextNodeId,
          markerEnd: { type: MarkerType.ArrowClosed },
          style: { stroke: 'hsl(var(--muted-foreground))' },
        });
      }
    });
  });

  return { nodes, edges };
}

// Convert React Flow nodes and edges back to workflow definition
function nodesToWorkflow(
  nodes: Node[],
  edges: Edge[],
  baseWorkflow: Partial<WorkflowDefinition>
): WorkflowDefinition {
  const definitions: NodeDefinition[] = nodes.map(node => {
    const nodeData = node.data as TaskNodeData;

    // Build connections from incoming edges
    // Handle multiple edges with the same label by generating unique keys
    const connections: Record<string, string> = {};
    const labelCounts: Record<string, number> = {};
    edges
      .filter(e => e.target === node.id)
      .forEach(e => {
        // Use label as input key, default to source ID if missing
        const baseKey = typeof e.label === 'string' ? e.label : e.source;
        // Track how many times we've seen this label
        labelCounts[baseKey] = (labelCounts[baseKey] || 0) + 1;
        // Generate unique key for duplicates
        const key = labelCounts[baseKey] > 1 ? `${baseKey}_${labelCounts[baseKey]}` : baseKey;
        connections[key] = e.source;
      });

    // Build next_nodes from outgoing edges
    const nextNodes = edges
      .filter(e => e.source === node.id)
      .map(e => e.target);

    return {
      node_id: nodeData.node_id,
      node_type: nodeData.node_type,
      function_name: nodeData.function_name,
      python_code: nodeData.python_code,
      config: nodeData.config,
      inputs: nodeData.inputs,
      test_inputs: nodeData.test_inputs,
      input_schema: nodeData.input_schema as Record<string, any>,
      output_schema: nodeData.output_schema as Record<string, any>,
      connections: Object.keys(connections).length > 0 ? connections : undefined,
      next_nodes: nextNodes.length > 0 ? nextNodes : undefined,
      position_x: Math.round(node.position.x),
      position_y: Math.round(node.position.y),
    };
  });

  return {
    workflow_id: baseWorkflow.workflow_id || '',
    name: baseWorkflow.name || '',
    description: baseWorkflow.description || '',
    nodes: definitions,
    user_id: baseWorkflow.user_id,
    global_pip_packages: baseWorkflow.global_pip_packages,
  };
}

export default function WorkflowCanvas({
  workflow,
  nodeTypes,
  onSave,
  onRun,
  isLoading,
}: WorkflowCanvasProps) {
  // Use a ref to store actions so we can pass stable references to node data
  // while still accessing the latest state in the implementation
  const actionsRef = useRef({
    onConfigure: (_id: string) => { },
    onDelete: (_id: string) => { },
  });

  const initialData = useMemo(() =>
    workflow ? workflowToNodesAndEdges(workflow, nodeTypes, actionsRef.current) : { nodes: [], edges: [] },
    [workflow, nodeTypes]
  );

  const [nodes, setNodes, onNodesChange] = useNodesState(initialData.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialData.edges);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [showCodeEditor, setShowCodeEditor] = useState(false);
  const reactFlowWrapper = useRef<HTMLDivElement>(null);

  // Implement actions using ref to access latest nodes
  const handleNodeConfigure = useCallback((id: string) => {
    setSelectedNodeId(id);
    setShowCodeEditor(true);
  }, []);

  const handleNodeDelete = useCallback((id: string) => {
    setNodes((nds) => nds.filter((n) => n.id !== id));
    setEdges((eds) => eds.filter((e) => e.source !== id && e.target !== id));
    if (selectedNodeId === id) {
      setSelectedNodeId(null);
      setShowCodeEditor(false);
    }
  }, [setNodes, setEdges, selectedNodeId]);

  // Update actions ref
  actionsRef.current.onConfigure = handleNodeConfigure;
  actionsRef.current.onDelete = handleNodeDelete;

  // Update nodes when workflow or types change
  useEffect(() => {
    if (workflow) {
      const { nodes: newNodes, edges: newEdges } = workflowToNodesAndEdges(workflow, nodeTypes, actionsRef.current);
      setNodes(newNodes);
      setEdges(newEdges);
    }
  }, [workflow?.workflow_id, nodeTypes, setNodes, setEdges]); // Only re-calc if ID changes or types load

  const onConnect = useCallback(
    (params: Connection) => {
      setEdges((eds) =>
        addEdge(
          {
            ...params,
            markerEnd: { type: MarkerType.ArrowClosed },
            animated: true,
            style: { stroke: 'hsl(var(--info))' },
            label: 'input', // Default label for manual connections
          },
          eds
        )
      );
    },
    [setEdges]
  );

  const addNodeByType = useCallback((type: string) => {
    const typeInfo = nodeTypes.find(t => t.type === type);
    const nodeId = `node_${Date.now()}`;
    const nodeNum = nodes.length + 1;

    // Default config from spec
    const defaultConfig: Record<string, any> = {};
    if (typeInfo?.config_spec) {
      Object.entries(typeInfo.config_spec).forEach(([key, field]) => {
        if (field.default !== undefined) {
          defaultConfig[key] = field.default;
        }
      });
    }

    // Generate code for Python nodes
    let pythonCode = '';
    let functionName = '';

    // Preserve legacy code generation for now to ensure compatibility
    switch (type) {
      case 'python':
        functionName = `process_${nodeNum}`;
        pythonCode = `def ${functionName}(inputs):\n    # Your code here\n    return {"result": inputs}`;
        break;
      case 'http':
        functionName = `http_request_${nodeNum}`;
        pythonCode = `def ${functionName}(inputs, config):\n    import requests\n    url = config.get('url', 'https://api.example.com')\n    resp = requests.get(url)\n    return {"status": resp.status_code, "body": resp.json()}`;
        break;
      case 'transform':
        functionName = `transform_${nodeNum}`;
        pythonCode = `def ${functionName}(inputs):\n    data = inputs.get('data', {})\n    return {"transformed": data}`;
        break;
      case 'conditional':
        functionName = `check_${nodeNum}`;
        pythonCode = `def ${functionName}(inputs):\n    val = inputs.get('value', False)\n    return {"result": val}`;
        break;
      case 'delay':
        functionName = `wait_${nodeNum}`;
        pythonCode = `def ${functionName}(inputs, config):\n    import time\n    ms = config.get('duration_ms', 1000)\n    time.sleep(ms / 1000)\n    return {"waited": ms}`;
        break;
      default:
        functionName = `node_${nodeNum}`;
        pythonCode = `def ${functionName}(inputs):\n    return inputs`;
    }

    const nodeData: TaskNodeData = {
      node_id: nodeId,
      node_type: type,
      function_name: functionName,
      python_code: pythonCode,
      config: defaultConfig, // Use spec defaults
      status: 'idle',
      nodeTypeInfo: typeInfo,
      onDelete: (id) => actionsRef.current.onDelete(id),
      onConfigure: (id) => actionsRef.current.onConfigure(id),
    };

    const newNode: Node = {
      id: nodeId,
      type: 'taskNode',
      position: { x: 100 + nodes.length * 50, y: 100 + nodes.length * 50 },
      data: nodeData,
    };

    setNodes((nds) => [...nds, newNode]);
    toast.success(`Added ${typeInfo?.name || type} node`);
  }, [nodes, nodeTypes, setNodes]);


  // Handler updates
  const updateSelectedNodeCode = (code: string) => {
    if (!selectedNodeId) return;
    setNodes((nds) =>
      nds.map((node) =>
        node.id === selectedNodeId
          ? { ...node, data: { ...node.data, python_code: code } }
          : node
      )
    );
  };

  const updateSelectedNodeField = (field: string, value: any) => {
    if (!selectedNodeId) return;
    setNodes((nds) =>
      nds.map((node) =>
        node.id === selectedNodeId
          ? { ...node, data: { ...node.data, [field]: value } }
          : node
      )
    );
  };

  // Derive selected node data with live connections from edges
  const selectedNodeData = useMemo(() => {
    if (!selectedNodeId) return undefined;
    const node = nodes.find((n) => n.id === selectedNodeId);
    if (!node) return undefined;

    // Calculate connections (inputs) from incoming edges
    // Handle multiple edges with the same label by generating unique keys
    const connections: Record<string, string> = {};
    const labelCounts: Record<string, number> = {};
    edges
      .filter((e) => e.target === selectedNodeId)
      .forEach((e) => {
        const baseKey = typeof e.label === 'string' ? e.label : e.source;
        // Track how many times we've seen this label
        labelCounts[baseKey] = (labelCounts[baseKey] || 0) + 1;
        // Generate unique key for duplicates (input, input_2, input_3, etc.)
        const key = labelCounts[baseKey] > 1 ? `${baseKey}_${labelCounts[baseKey]}` : baseKey;
        connections[key] = e.source;
      });

    // Calculate next_nodes (outputs) from outgoing edges
    const nextNodes = edges
      .filter((e) => e.source === selectedNodeId)
      .map((e) => e.target);

    return {
      ...(node.data as TaskNodeData),
      connections,
      next_nodes: nextNodes,
    };
  }, [nodes, edges, selectedNodeId]);

  const handleSave = () => {
    if (!workflow) return;
    const updatedWorkflow = nodesToWorkflow(nodes, edges, workflow);
    onSave?.(updatedWorkflow);
  };

  return (
    <div className="relative w-full h-full" ref={reactFlowWrapper}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        nodeTypes={reactFlowNodeTypes}
        fitView
        proOptions={{ hideAttribution: true }}
        className="bg-background"
        defaultEdgeOptions={{
          animated: true,
          markerEnd: { type: MarkerType.ArrowClosed },
        }}
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="hsl(var(--muted-foreground) / 0.2)" />
        <Controls className="!bg-card !border-border !shadow-lg" />
        <MiniMap
          className="!bg-card !border-border"
          nodeColor={(node) => {
            const status = (node.data as TaskNodeData)?.status;
            if (status === 'completed') return 'hsl(var(--success))';
            if (status === 'running') return 'hsl(var(--warning))';
            if (status === 'failed') return 'hsl(var(--destructive))';
            return 'hsl(var(--primary))';
          }}
          maskColor="hsl(var(--background) / 0.8)"
        />

        <NodePalette
          nodeTypes={nodeTypes}
          onAddNode={addNodeByType}
        />

        {/* Toolbar */}
        <Panel position="top-left" className="flex gap-2 ml-60">
          <button
            onClick={handleSave}
            disabled={isLoading}
            className="flex items-center gap-2 px-3 py-2 bg-success text-success-foreground rounded-lg hover:bg-success/90 disabled:opacity-50 transition-colors shadow-md"
          >
            <Save className="h-4 w-4" />
            Save
          </button>
          {workflow?.workflow_id && (
            <button
              onClick={() => onRun?.(workflow.workflow_id)}
              disabled={isLoading}
              className="flex items-center gap-2 px-3 py-2 bg-accent text-accent-foreground rounded-lg hover:bg-accent/90 disabled:opacity-50 transition-colors shadow-md"
            >
              <Play className="h-4 w-4" />
              Run
            </button>
          )}
        </Panel>

        <Panel position="top-right" className="bg-card border border-border rounded-lg p-3 shadow-lg max-w-xs">
          <div className="space-y-2">
            <p className="text-sm font-medium text-foreground">
              {workflow?.name || 'New Workflow'}
            </p>
            <p className="text-xs text-muted-foreground">
              {nodes.length} nodes · {edges.length} connections
            </p>
          </div>
        </Panel>
      </ReactFlow>

      {/* Node Editor Panel */}
      {showCodeEditor && selectedNodeId && selectedNodeData && (
        <NodeEditorPanel
          nodeData={selectedNodeData}
          onClose={() => {
            setShowCodeEditor(false);
            setSelectedNodeId(null);
          }}
          onUpdateField={updateSelectedNodeField}
          onUpdateCode={updateSelectedNodeCode}
          onSpeedrun={async () => {
            if (!selectedNodeData) return;

            toast.loading('Discovering schema...', { id: 'speedrun' });

            try {
              const result = await apiClient.speedrunNode(
                selectedNodeData.node_type || 'python',
                selectedNodeData.python_code || '',
                selectedNodeData.test_inputs || {},
                selectedNodeData.config
              );

              if (result.success) {
                toast.success(
                  `Schema discovered in ${result.execution_time_ms}ms!`,
                  { id: 'speedrun' }
                );
                console.log('Speedrun result:', result);
                if (result.inferred_schema) {
                  updateSelectedNodeField('output_schema', result.inferred_schema);
                  toast.success('Output schema updated!');
                }
              } else {
                toast.error(result.error_message || 'Speedrun failed', { id: 'speedrun' });
              }
            } catch (error) {
              console.error('Speedrun error:', error);
              toast.error('Failed to discover schema', { id: 'speedrun' });
            }
          }}
        />
      )}
    </div>
  );
}
