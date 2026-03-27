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
import { Play, Home, Copy, CheckCheck, Loader2 } from 'lucide-react';
import { useQueryClient } from 'react-query';
import { toast } from 'react-hot-toast';
import { cn } from '@/lib/utils';
import TaskNode, { type TaskNodeData } from './TaskNode';
import NodePalette from './NodePalette';
import NodeEditorPanel from './NodeEditorPanel';
import { FullScreenNodeEditor } from './FullScreenNodeEditor';
import { RunsDrawer } from './RunsDrawer';
import apiClient from '@/lib/api';
import type { WorkflowDefinition, NodeDefinition, NodeTypeInfo, ExecuteWorkflowResponse } from '@/types/api';
import type { LiveNodeStatus, ExecutionLogEntry } from '@/pages/WorkflowCanvasPage';

const reactFlowNodeTypes = {
  taskNode: TaskNode,
};

interface WorkflowCanvasProps {
  workflow?: WorkflowDefinition;
  nodeTypes: NodeTypeInfo[];
  onSave?: (workflow: WorkflowDefinition) => void;
  onRun?: (workflowId: string) => void;
  isLoading?: boolean;
  isExecuting?: boolean;
  liveNodeStatuses?: Record<string, LiveNodeStatus>;
  executionLog?: ExecutionLogEntry[];
  executionStartTime?: number | null;
  currentInstanceId?: string | null;
  workflowMeta?: { workflow_id: string; name: string; description: string };
  setWorkflowMeta?: React.Dispatch<React.SetStateAction<{ workflow_id: string; name: string; description: string }>>;
  onBack?: () => void;
  lastExecutionResult?: ExecuteWorkflowResponse | null;
  onViewRun?: (run: ExecuteWorkflowResponse) => void;
}

function getApiErrorMessage(error: unknown, fallback: string) {
  if (typeof error === 'object' && error !== null) {
    const response = (error as any).response;
    const message = response?.data?.message || response?.data?.error;
    if (typeof message === 'string' && message.trim() !== '') {
      return message;
    }
  }

  return error instanceof Error && error.message ? error.message : fallback;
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
        resource_tier: node.resource_tier,
        dependencies: node.dependencies,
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
        // Use label as input key, default to 'input' if missing
        const baseKey = typeof e.label === 'string' && e.label !== '' ? e.label : 'input';

        // Track how many times we've seen this label (to prevent overwrite)
        labelCounts[baseKey] = (labelCounts[baseKey] || 0) + 1;
        // Generate unique key for duplicates
        const key = labelCounts[baseKey] > 1 ? `${baseKey}_${labelCounts[baseKey]}` : baseKey;

        // Include source handle in the value if present (e.g. "node1:true")
        // This is crucial for Conditional Nodes to distinguish branches
        let sourceValue = e.source;
        if (e.sourceHandle) {
          sourceValue = `${e.source}:${e.sourceHandle}`;
        }

        connections[key] = sourceValue;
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
      resource_tier: nodeData.resource_tier,
      dependencies: nodeData.dependencies,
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
  isExecuting,
  liveNodeStatuses,
  executionLog,
  executionStartTime,
  workflowMeta,
  setWorkflowMeta,
  onBack,
  lastExecutionResult,
  onViewRun,
}: WorkflowCanvasProps) {
  const queryClient = useQueryClient();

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
  const [showFullScreenEditor, setShowFullScreenEditor] = useState(false);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [editingEdgeLabel, setEditingEdgeLabel] = useState<string>('');
  const [copiedRawText, setCopiedRawText] = useState(false);
  const [elapsedTime, setElapsedTime] = useState(0);
  const [showSaveToLibraryDialog, setShowSaveToLibraryDialog] = useState(false);
  const [libraryAssetName, setLibraryAssetName] = useState('');
  const [libraryAssetDescription, setLibraryAssetDescription] = useState('');
  const [isSavingToLibrary, setIsSavingToLibrary] = useState(false);
  const reactFlowWrapper = useRef<HTMLDivElement>(null);

  // Phase 1.8: Update node statuses from live SSE events
  // Also resets all nodes to 'pending' when a new execution starts (liveNodeStatuses is empty)
  useEffect(() => {
    if (!liveNodeStatuses) return;

    // When a new execution starts, liveNodeStatuses is reset to {}
    // Reset all canvas nodes to 'pending' so old colours are cleared
    if (Object.keys(liveNodeStatuses).length === 0 && isExecuting) {
      setNodes(prevNodes => prevNodes.map(node => ({
        ...node,
        data: { ...node.data, status: 'pending' },
      })));
      return;
    }

    setNodes(prevNodes => prevNodes.map(node => {
      const liveStatus = liveNodeStatuses[node.id];
      if (liveStatus) {
        return {
          ...node,
          data: {
            ...node.data,
            status: liveStatus.status,
          },
        };
      }
      return node;
    }));
  }, [liveNodeStatuses, isExecuting, setNodes]);

  // Phase 1.8: Elapsed time counter
  useEffect(() => {
    if (!isExecuting || !executionStartTime) {
      return;
    }
    const interval = setInterval(() => {
      setElapsedTime(Math.floor((Date.now() - executionStartTime) / 1000));
    }, 100);
    return () => clearInterval(interval);
  }, [isExecuting, executionStartTime]);

  // Implement actions using ref to access latest nodes
  const handleNodeConfigure = useCallback((id: string) => {
    setSelectedNodeId(id);
    const node = nodes.find((n) => n.id === id);
    const nodeType = (node?.data as TaskNodeData)?.node_type?.toLowerCase();
    if (nodeType === 'python') {
      setShowFullScreenEditor(true);
      setShowCodeEditor(false);
    } else {
      setShowCodeEditor(true);
      setShowFullScreenEditor(false);
    }
  }, [nodes]);

  const handleNodeDelete = useCallback((id: string) => {
    setNodes((nds) => nds.filter((n) => n.id !== id));
    setEdges((eds) => eds.filter((e) => e.source !== id && e.target !== id));
    if (selectedNodeId === id) {
      setSelectedNodeId(null);
      setShowFullScreenEditor(false);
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
      // Find the source node to determine connection label defaults
      const sourceNode = nodes.find(n => n.id === params.source);
      const sourceNodeType = (sourceNode?.data as TaskNodeData)?.node_type?.toLowerCase();

      // Generate appropriate label based on source node type
      let label = 'input';
      let edgeColor = 'hsl(var(--info))';

      if (sourceNodeType === 'conditional') {
        // For conditional nodes, check existing edges to suggest true/false
        const existingLabels = edges
          .filter(e => e.source === params.source)
          .map(e => e.label);

        if (!existingLabels.includes('true')) {
          label = 'true';
          edgeColor = 'hsl(var(--success))'; // Green for true
        } else if (!existingLabels.includes('false')) {
          label = 'false';
          edgeColor = 'hsl(var(--destructive))'; // Red for false
        } else {
          label = 'output';
        }
      } else {
        // For other nodes, use generic input naming
        const existingLabels = edges
          .filter(e => e.target === params.target)
          .map(e => e.label);

        if (existingLabels.includes('input')) {
          let counter = 2;
          while (existingLabels.includes(`input_${counter}`)) counter++;
          label = `input_${counter}`;
        }
      }

      setEdges((eds) =>
        addEdge(
          {
            ...params,
            markerEnd: { type: MarkerType.ArrowClosed },
            animated: true,
            style: { stroke: edgeColor },
            label,
          },
          eds
        )
      );
    },
    [setEdges, edges, nodes]
  );

  // Handle edge click to edit label
  const onEdgeClick = useCallback((_event: React.MouseEvent, edge: Edge) => {
    setSelectedEdgeId(edge.id);
    setEditingEdgeLabel(typeof edge.label === 'string' ? edge.label : '');
  }, []);

  // Update edge label
  const updateEdgeLabel = useCallback((newLabel: string) => {
    if (!selectedEdgeId || !newLabel.trim()) return;
    setEdges((eds) =>
      eds.map((e) =>
        e.id === selectedEdgeId
          ? { ...e, label: newLabel.trim() }
          : e
      )
    );
    setSelectedEdgeId(null);
    setEditingEdgeLabel('');
  }, [selectedEdgeId, setEdges]);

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

    // Only generate code and function name for Python nodes
    let pythonCode: string | undefined;
    let functionName: string | undefined;

    if (type === 'python') {
      functionName = `process_${nodeNum}`;
      pythonCode = `def ${functionName}(inputs):\n    # Your code here\n    return {"result": inputs}`;
    }

    const nodeData: TaskNodeData = {
      node_id: nodeId,
      node_type: type,
      function_name: functionName,
      python_code: pythonCode,
      config: defaultConfig,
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

  const openSaveToLibraryDialog = useCallback(() => {
    if (!selectedNodeData) {
      toast.error('Select a node before saving it to the library');
      return;
    }

    const defaultName =
      selectedNodeData.function_name?.trim() ||
      selectedNodeData.node_id?.trim() ||
      `${selectedNodeData.node_type || 'node'} template`;

    setLibraryAssetName(defaultName);
    setLibraryAssetDescription('');
    setShowSaveToLibraryDialog(true);
  }, [selectedNodeData]);

  const handleSaveNodeToLibrary = useCallback(async () => {
    if (!selectedNodeData) {
      toast.error('No node selected');
      return;
    }

    const name = libraryAssetName.trim();
    if (!name) {
      toast.error('Library name is required');
      return;
    }

    setIsSavingToLibrary(true);
    try {
      const workflowID = workflowMeta?.workflow_id || workflow?.workflow_id;
      const workflowName = workflowMeta?.name || workflow?.name;

      await apiClient.saveWorkflowNodeToLibrary({
        name,
        description: libraryAssetDescription.trim(),
        workflow_id: workflowID || undefined,
        workflow_name: workflowName || undefined,
        workflow_node: {
          node_id: selectedNodeData.node_id,
          node_type: selectedNodeData.node_type,
          function_name: selectedNodeData.function_name,
          python_code: selectedNodeData.python_code,
          config: selectedNodeData.config,
          input_schema: selectedNodeData.input_schema,
          output_schema: selectedNodeData.output_schema,
          inputs: selectedNodeData.inputs,
          test_inputs: selectedNodeData.test_inputs,
          connections: selectedNodeData.connections,
          next_nodes: selectedNodeData.next_nodes,
          resource_tier: selectedNodeData.resource_tier,
          dependencies: selectedNodeData.dependencies,
          position_x: 0,
          position_y: 0,
        },
      });

      await queryClient.invalidateQueries('libraryAssets');
      await queryClient.invalidateQueries('libraryAsset');
      setShowSaveToLibraryDialog(false);
      toast.success(`Saved "${name}" to the library`);
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'Failed to save node to library'));
    } finally {
      setIsSavingToLibrary(false);
    }
  }, [
    libraryAssetDescription,
    libraryAssetName,
    queryClient,
    selectedNodeData,
    workflow?.name,
    workflow?.workflow_id,
    workflowMeta?.name,
    workflowMeta?.workflow_id,
  ]);

  const handleSave = () => {
    if (!workflow) return;
    const updatedWorkflow = nodesToWorkflow(nodes, edges, workflow);
    onSave?.(updatedWorkflow);
  };

  // Delete selected edge
  const deleteSelectedEdge = useCallback(() => {
    if (!selectedEdgeId) return;
    setEdges((eds) => eds.filter((e) => e.id !== selectedEdgeId));
    setSelectedEdgeId(null);
    setEditingEdgeLabel('');
    toast.success('Connection deleted');
  }, [selectedEdgeId, setEdges]);



  // Find the final node's output to display in the debug panel
  const { finalNodeId, finalNodeOutput } = useMemo(() => {
    if (!lastExecutionResult?.node_outputs) return { finalNodeId: null, finalNodeOutput: null };
    const outputNodeIds = Object.keys(lastExecutionResult.node_outputs);
    if (outputNodeIds.length === 0) return { finalNodeId: null, finalNodeOutput: null };

    // Find nodes with outputs that have no outgoing edges
    const leafNodeIds = outputNodeIds.filter(id => !edges.some(e => e.source === id));

    // Default to the first leaf node, or the last executed node if no leaf nodes found
    const nodeId = leafNodeIds.length > 0 ? leafNodeIds[0] : outputNodeIds[outputNodeIds.length - 1];

    // Format the output
    let formattedOutput = "";
    try {
      const output = lastExecutionResult.node_outputs[nodeId];
      if (typeof output === 'object') {
        formattedOutput = JSON.stringify(output, null, 2);
      } else {
        formattedOutput = String(output);
      }
    } catch {
      formattedOutput = "Unable to parse output";
    }

    return { finalNodeId: nodeId, finalNodeOutput: formattedOutput };
  }, [lastExecutionResult, edges]);


  return (
    <div className="relative w-full h-full bg-background flex flex-col" ref={reactFlowWrapper}>
      {/* Canvas area — takes remaining space above the bottom pane */}
      <div className="flex-1 relative min-h-0">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onNodeClick={(_event, node) => {
            setSelectedNodeId(node.id);
            const nodeType = (node.data as TaskNodeData)?.node_type?.toLowerCase();
            if (nodeType === 'python') {
              setShowFullScreenEditor(true);
              setShowCodeEditor(false);
            } else {
              setShowCodeEditor(true);
              setShowFullScreenEditor(false);
            }
          }}
          onEdgeClick={onEdgeClick}
          nodeTypes={reactFlowNodeTypes}
          fitView
          proOptions={{ hideAttribution: true }}
          className="bg-background"
          defaultEdgeOptions={{
            type: 'smoothstep',
            animated: true,
            style: { strokeWidth: 2, stroke: 'hsl(var(--primary))', opacity: 0.7 },
            markerEnd: { type: MarkerType.ArrowClosed, color: 'hsl(var(--primary))' },
          }}
        >
          <Background variant={BackgroundVariant.Dots} gap={24} size={1} color="#2A2C35" />
          <Controls className="!bg-surface-container-highest !border-outline !shadow-none !rounded-none" />
          <MiniMap
            className="!bg-surface-container-highest !border-outline !shadow-none !rounded-none"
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

          {/* Top Floating Action Bar (Left) */}
          <Panel position="top-left" className="flex items-center gap-4 m-6">
            <div className="flex bg-surface-container p-1.5 border border-outline gap-1 items-center">
              {onBack && (
                <button
                  onClick={onBack}
                  className="p-2.5 text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-all"
                  title="Dashboard"
                >
                  <Home className="w-5 h-5" />
                </button>
              )}

            </div>

            {/* Optional Meta Editor Inline */}
            {setWorkflowMeta && workflowMeta && (
              <div className="flex bg-surface-container p-1.5 border border-outline gap-3 items-center px-4">
                <input
                  type="text"
                  value={workflowMeta.name}
                  onChange={(e) => setWorkflowMeta({ ...workflowMeta, name: e.target.value })}
                  className="bg-transparent border-none text-on-surface font-medium w-32 focus:ring-0 outline-none placeholder:text-on-surface-variant text-sm"
                  placeholder="Workflow name"
                />
                <div className="w-px h-6 bg-outline-variant" />
                <button onClick={handleSave} disabled={isLoading} className="text-on-surface-variant hover:text-on-surface text-sm font-medium transition-colors cursor-pointer disabled:opacity-50">
                  Save
                </button>
              </div>
            )}
          </Panel>

          {/* Top Floating Action Bar (Right) */}
          <Panel position="top-right" className="flex items-center gap-4 m-6">
            <RunsDrawer
              workflowId={workflow?.workflow_id || null}
              onViewRun={onViewRun || (() => { })}
            />
            <button
              onClick={() => workflow?.workflow_id && onRun?.(workflow.workflow_id)}
              disabled={isLoading || isExecuting}
              className={cn(
                "flex items-center gap-2 px-6 py-3 font-semibold label-md transition-all",
                isLoading || isExecuting
                  ? "bg-surface-container-highest text-on-surface-variant cursor-not-allowed border border-outline opacity-50"
                  : "bg-primary hover:bg-primary-dim text-on-primary border border-primary"
              )}
              title="Run Workflow"
            >
              {isExecuting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Play className={cn("w-4 h-4", isLoading ? "animate-pulse" : "")} fill="currentColor" />
              )}
              {isExecuting ? "Executing..." : isLoading ? "Running..." : "Run Workflow"}
            </button>
          </Panel>
        </ReactFlow>
      </div>

      {/* ── Bottom Execution Pane (VS Code-style) ── */}
      <div className="w-full bg-surface-container border-t border-outline flex flex-col" style={{ height: '220px' }}>
        {/* Pane header */}
        <div className="flex items-center justify-between px-5 py-2 border-b border-outline shrink-0">
          <span className="text-xs font-semibold text-on-surface uppercase tracking-widest flex items-center gap-2">
            <span className={cn(
              "w-2.5 h-2.5",
              isExecuting ? "bg-primary animate-pulse" :
                lastExecutionResult?.status === 'COMPLETED' ? "bg-primary" :
                  lastExecutionResult?.status === 'FAILED' ? "bg-error" : "bg-primary-dim animate-pulse"
            )} />
            {isExecuting ? 'Live Execution' : 'Execution Output'}
          </span>
          <div className="flex items-center gap-3">
            {isExecuting && (
              <span className="text-xs font-mono text-primary tabular-nums">
                {Math.floor(elapsedTime / 60)}:{String(elapsedTime % 60).padStart(2, '0')}
              </span>
            )}
            <span className="text-[10px] text-on-surface-variant uppercase tracking-widest">v2.1.0-alpha</span>
          </div>
        </div>

        {/* Pane body */}
        <div className="flex-1 overflow-y-auto custom-scrollbar px-5 py-3 space-y-1.5">
          {isExecuting && executionLog && executionLog.length > 0 ? (
            <>
              {/* Progress indicator */}
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs text-on-surface-variant font-mono">
                  {Object.values(liveNodeStatuses || {}).filter(s => s.status === 'completed').length}/{nodes.length} nodes completed
                </span>
                <span className="text-xs text-primary font-mono font-semibold">RUNNING</span>
              </div>
              {/* Per-node live feed with outputs */}
              {executionLog.map((entry, i) => {
                const nodeStatus = liveNodeStatuses?.[entry.nodeId];
                const hasOutput = nodeStatus?.output && Object.keys(nodeStatus.output).length > 0;
                return (
                  <div key={i} className="mb-1">
                    <p className={cn(
                      "text-xs font-mono leading-relaxed",
                      entry.status === 'COMPLETED' ? "text-primary" :
                        entry.status === 'FAILED' ? "text-error" :
                          entry.status === 'RUNNING' ? "text-primary" : "text-on-surface-variant"
                    )}>
                      <span className="text-on-surface-variant">[{new Date(entry.timestamp).toLocaleTimeString()}]</span>{' '}
                      <span className="text-on-surface">{entry.nodeId}</span> → {entry.status}
                      {entry.message && <span className="text-error"> ({entry.message})</span>}
                    </p>
                    {entry.status === 'COMPLETED' && hasOutput && (
                      <pre className="text-[11px] text-on-surface-variant font-mono bg-surface-container-high px-3 py-1.5 border border-outline max-h-24 overflow-y-auto custom-scrollbar overflow-x-hidden whitespace-pre-wrap break-words mt-1 ml-4">
                        {JSON.stringify(nodeStatus!.output, null, 2).slice(0, 500)}
                      </pre>
                    )}
                  </div>
                );
              })}
            </>
          ) : lastExecutionResult ? (
            <>
              <div className="flex items-center gap-4 mb-2">
                <p className={cn(
                  "text-xs font-mono font-semibold",
                  lastExecutionResult.status === 'COMPLETED' ? "text-primary" :
                    lastExecutionResult.status === 'FAILED' ? "text-error" : "text-primary"
                )}>
                  [{lastExecutionResult.status}] Execution finished
                </p>
                <span className="text-xs text-on-surface-variant font-mono">
                  {lastExecutionResult.execution_time_ms < 1000
                    ? `${lastExecutionResult.execution_time_ms}ms`
                    : `${(lastExecutionResult.execution_time_ms / 1000).toFixed(2)}s`}
                </span>
                <span className="text-xs text-on-surface-variant font-mono">
                  {Object.keys(lastExecutionResult.node_statuses || {}).length} nodes
                </span>
              </div>
              {lastExecutionResult.error_message && (
                <p className="text-xs text-error font-mono leading-relaxed whitespace-pre-wrap">
                  [Error] {lastExecutionResult.error_message}
                </p>
              )}

              {/* Per-node outputs — show every node that produced output */}
              {!lastExecutionResult.error_message && liveNodeStatuses && Object.keys(liveNodeStatuses).length > 0 && (
                <div className="flex flex-col gap-2 border-t border-outline pt-2 mt-1">
                  <span className="text-[11px] text-on-surface-variant font-mono uppercase tracking-wider">Node Outputs</span>
                  <div className="flex flex-wrap gap-3">
                    {Object.entries(liveNodeStatuses)
                      .filter(([, s]) => s.status === 'completed' && s.output && Object.keys(s.output).length > 0)
                      .map(([nodeId, s]) => {
                        const outputStr = JSON.stringify(s.output, null, 2);
                        const isFinal = nodeId === finalNodeId;
                        return (
                          <div key={nodeId} className={cn(
                            "flex flex-col gap-1 group flex-1 min-w-[220px] max-w-[400px]",
                            isFinal && "border border-primary p-2 bg-primary/10"
                          )}>
                            <div className="flex items-center justify-between">
                              <span className={cn(
                                "text-[11px] font-mono truncate font-semibold",
                                isFinal ? "text-primary" : "text-on-surface-variant"
                              )}>
                                {isFinal ? '★ ' : ''}{nodeId}
                              </span>
                              <button
                                onClick={() => {
                                  navigator.clipboard.writeText(outputStr);
                                  toast.success(`Copied ${nodeId} output`);
                                }}
                                className="p-1 hover:bg-surface-container-high border border-transparent transition-colors opacity-0 group-hover:opacity-100"
                                title="Copy"
                              >
                                <Copy className="w-3.5 h-3.5 text-on-surface-variant" />
                              </button>
                            </div>
                            <pre className="text-[11px] text-on-surface font-mono bg-surface-container-high p-2 border border-outline max-h-28 overflow-y-auto custom-scrollbar overflow-x-hidden whitespace-pre-wrap break-words">
                              {outputStr}
                            </pre>
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}

              {/* Fallback: show finalNodeOutput if liveNodeStatuses were cleared */}
              {!lastExecutionResult.error_message && (!liveNodeStatuses || Object.keys(liveNodeStatuses).length === 0) && finalNodeOutput && (
                <div className="flex flex-col gap-1 border-t border-outline pt-2 mt-1 relative group">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-on-surface-variant font-mono flex items-center">
                      [Output] {finalNodeId && <span className="text-primary truncate ml-2">from {finalNodeId}</span>}
                    </span>
                    <button
                      onClick={() => {
                        if (finalNodeOutput) {
                          navigator.clipboard.writeText(finalNodeOutput);
                          toast.success('Copied final output to clipboard');
                          setCopiedRawText(true);
                          setTimeout(() => setCopiedRawText(false), 2000);
                        }
                      }}
                      className="p-1 hover:bg-surface-container-high border border-transparent transition-colors"
                      title="Copy Output"
                    >
                      {copiedRawText ? <CheckCheck className="w-3.5 h-3.5 text-primary" /> : <Copy className="w-3.5 h-3.5 text-on-surface-variant group-hover:text-on-surface transition-colors" />}
                    </button>
                  </div>
                  <pre className="text-xs text-on-surface font-mono bg-surface-container-high p-3 border border-outline max-h-28 overflow-y-auto custom-scrollbar overflow-x-hidden whitespace-pre-wrap break-words mt-1">
                    {finalNodeOutput}
                  </pre>
                </div>
              )}
            </>
          ) : (
            <div className="flex items-center gap-3 text-on-surface-variant">
              <span className="text-xs font-mono">[Info] System ready — run a workflow to see output here</span>
            </div>
          )}
        </div>
      </div>

      {/* Node Editor Panel */}
      {showCodeEditor && selectedNodeId && selectedNodeData && !showFullScreenEditor && (
        <NodeEditorPanel
          nodeData={selectedNodeData as TaskNodeData}
          onClose={() => {
            setShowCodeEditor(false);
            setSelectedNodeId(null);
          }}
          onOpenFullScreen={() => {
            setShowCodeEditor(false);
            setShowFullScreenEditor(true);
          }}
          onUpdateField={updateSelectedNodeField}
          onUpdateCode={updateSelectedNodeCode}
          onSaveToLibrary={openSaveToLibraryDialog}
          isSavingToLibrary={isSavingToLibrary}
          onSpeedrun={async () => {
            if (!selectedNodeData) return;

            toast.loading('Discovering schema...', { id: 'speedrun' });

            try {
              const result = await apiClient.speedrunNode(
                selectedNodeData.node_type || 'python',
                selectedNodeData.python_code || '',
                selectedNodeData.test_inputs || {},
                selectedNodeData.config,
                selectedNodeData.dependencies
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

      {/* Full Screen Node Editor Overlay */}
      {showFullScreenEditor && selectedNodeId && selectedNodeData && (
        <FullScreenNodeEditor
          nodeData={selectedNodeData}
          onClose={() => setShowFullScreenEditor(false)}
          onUpdateField={updateSelectedNodeField}
          onUpdateCode={updateSelectedNodeCode}
          onSaveToLibrary={openSaveToLibraryDialog}
          isSavingToLibrary={isSavingToLibrary}
          onSpeedrun={async () => {
            if (!selectedNodeData) return;

            toast.loading('Discovering schema...', { id: 'speedrun' });

            try {
              const result = await apiClient.speedrunNode(
                selectedNodeData.node_type || 'python',
                selectedNodeData.python_code || '',
                selectedNodeData.test_inputs || {},
                selectedNodeData.config,
                selectedNodeData.dependencies
              );

              if (result.success) {
                toast.success(
                  `Schema discovered in ${result.execution_time_ms}ms!`,
                  { id: 'speedrun' }
                );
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

      {showSaveToLibraryDialog && selectedNodeData && (
        <div className="absolute inset-0 bg-black/60 flex items-center justify-center z-[120] p-4">
          <div className="w-full max-w-lg border border-outline bg-surface-container">
            <div className="border-b border-outline px-6 py-5">
              <h3 className="text-lg font-semibold text-on-surface">Save Node to Library</h3>
              <p className="mt-1 text-sm text-on-surface-variant">
                This creates a standalone node template copy. Later edits to this workflow node will not update the saved library asset.
              </p>
            </div>

            <div className="space-y-4 px-6 py-5">
              <div>
                <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-on-surface-variant">
                  Library Name
                </label>
                <input
                  type="text"
                  value={libraryAssetName}
                  onChange={(event) => setLibraryAssetName(event.target.value)}
                  className="w-full border border-outline-variant bg-background px-3 py-2.5 text-sm text-on-surface outline-none transition-colors focus:border-primary focus:ring-1 focus:ring-primary"
                  placeholder="Reusable node name"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-on-surface-variant">
                  Description
                </label>
                <textarea
                  value={libraryAssetDescription}
                  onChange={(event) => setLibraryAssetDescription(event.target.value)}
                  className="min-h-28 w-full border border-outline-variant bg-background px-3 py-2.5 text-sm text-on-surface outline-none transition-colors focus:border-primary focus:ring-1 focus:ring-primary"
                  placeholder="What this node does and when to reuse it"
                />
              </div>

              <div className="border border-outline-variant bg-surface-container-high px-4 py-3 text-xs text-on-surface-variant">
                Saving <span className="font-semibold text-on-surface">{selectedNodeData.node_id}</span> as a{' '}
                <span className="font-semibold text-on-surface">{selectedNodeData.node_type}</span> template.
              </div>
            </div>

            <div className="flex gap-3 border-t border-outline px-6 py-5">
              <button
                onClick={() => setShowSaveToLibraryDialog(false)}
                disabled={isSavingToLibrary}
                className="flex-1 border border-outline bg-surface-container-high px-4 py-3 text-sm font-semibold text-on-surface transition-colors hover:bg-surface-container-highest disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveNodeToLibrary}
                disabled={isSavingToLibrary}
                className="flex-1 bg-primary hover:bg-primary-dim text-on-primary border border-primary px-4 py-3 text-sm font-semibold transition-opacity disabled:opacity-50"
              >
                {isSavingToLibrary ? 'Saving...' : 'Save to Library'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edge Label Editor Modal */}
      {selectedEdgeId && (
        <div className="absolute inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-surface-container border border-outline p-4 min-w-[300px]">
            <h3 className="text-sm font-semibold text-on-surface mb-3">Edit Connection Key</h3>
            <p className="text-xs text-on-surface-variant mb-3">
              This key is used to access data in the target node: <code className="bg-surface-container-high px-1 border border-outline-variant">inputs['{editingEdgeLabel}']</code>
            </p>
            <input
              type="text"
              value={editingEdgeLabel}
              onChange={(e) => setEditingEdgeLabel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') updateEdgeLabel(editingEdgeLabel);
                if (e.key === 'Escape') {
                  setSelectedEdgeId(null);
                  setEditingEdgeLabel('');
                }
              }}
              autoFocus
              className="w-full px-3 py-2 bg-background border border-outline-variant text-sm text-on-surface mb-3 focus:ring-1 focus:ring-primary focus:border-primary"
              placeholder="e.g., user_data, products, response"
            />
            <div className="flex gap-2">
              <button
                onClick={() => updateEdgeLabel(editingEdgeLabel)}
                className="flex-1 px-3 py-2 bg-primary text-on-primary border border-primary text-sm font-medium hover:bg-primary-dim"
              >
                Save
              </button>
              <button
                onClick={deleteSelectedEdge}
                className="px-3 py-2 bg-error text-[#ffffff] border border-error text-sm font-medium hover:bg-[#ff3333]"
              >
                Delete
              </button>
              <button
                onClick={() => {
                  setSelectedEdgeId(null);
                  setEditingEdgeLabel('');
                }}
                className="px-3 py-2 bg-surface-container-high text-on-surface-variant border border-transparent text-sm font-medium hover:bg-surface-container"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
