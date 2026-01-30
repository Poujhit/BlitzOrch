import { useCallback, useState, useRef, useEffect } from 'react';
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
import NodePalette, { NODE_TYPES } from './NodePalette';
import NodeEditorPanel from './NodeEditorPanel';
import apiClient from '@/lib/api';
import type { WorkflowDefinition, TaskDefinition } from '@/types/api';

const nodeTypes = {
  taskNode: TaskNode,
};

interface WorkflowCanvasProps {
  workflow?: WorkflowDefinition;
  onSave?: (workflow: WorkflowDefinition) => void;
  onRun?: (workflowId: string) => void;
  isLoading?: boolean;
}

// Convert workflow definition to React Flow nodes and edges
function workflowToNodesAndEdges(workflow: WorkflowDefinition) {
  const nodes: Node[] = [];
  const edges: Edge[] = [];

  // Position nodes in a grid
  const GRID_X = 300;
  const GRID_Y = 180;
  const taskPositions: Record<string, { x: number; y: number }> = {};

  // Simple layout: sequential with branching
  let row = 0;
  const visited = new Set<string>();

  const calculatePositions = (taskId: string, col: number) => {
    if (visited.has(taskId)) return;
    visited.add(taskId);

    const task = workflow.tasks.find(t => t.task_id === taskId);
    if (!task) return;

    taskPositions[taskId] = { x: col * GRID_X, y: row * GRID_Y };

    // Position next tasks
    const nextTasks = task.next_tasks || [];
    nextTasks.forEach((nextId, idx) => {
      if (!visited.has(nextId)) {
        row++;
        calculatePositions(nextId, col + idx);
      }
    });
  };

  // Find root nodes (no dependencies)
  const dependentTasks = new Set<string>();
  workflow.tasks.forEach(task => {
    if (task.data_dependencies) {
      Object.values(task.data_dependencies).forEach(dep => dependentTasks.add(dep));
    }
    task.next_tasks?.forEach(next => dependentTasks.add(next));
  });

  const rootTasks = workflow.tasks.filter(t => !dependentTasks.has(t.task_id));
  if (rootTasks.length === 0 && workflow.tasks.length > 0) {
    // If no clear roots, use first task
    rootTasks.push(workflow.tasks[0]);
  }

  rootTasks.forEach((task, idx) => {
    calculatePositions(task.task_id, idx);
    row++;
  });

  // Handle any remaining unpositioned tasks
  workflow.tasks.forEach((task, idx) => {
    if (!taskPositions[task.task_id]) {
      taskPositions[task.task_id] = { x: (idx % 3) * GRID_X, y: Math.floor(idx / 3) * GRID_Y };
    }
  });

  // Create nodes
  workflow.tasks.forEach(task => {
    const position = taskPositions[task.task_id] || { x: 0, y: 0 };
    nodes.push({
      id: task.task_id,
      type: 'taskNode',
      position,
      data: {
        task_id: task.task_id,
        function_name: task.function_name,
        python_code: task.python_code,
        type: task.type,
        initial_inputs: task.initial_inputs,
        data_dependencies: task.data_dependencies,
        next_tasks: task.next_tasks,
        status: 'idle',
      } as TaskNodeData,
    });
  });

  // Create edges from data dependencies
  workflow.tasks.forEach(task => {
    if (task.data_dependencies) {
      Object.entries(task.data_dependencies).forEach(([key, sourceTaskId]) => {
        edges.push({
          id: `${sourceTaskId}-${task.task_id}-${key}`,
          source: sourceTaskId,
          target: task.task_id,
          label: key,
          animated: true,
          markerEnd: { type: MarkerType.ArrowClosed },
          style: { stroke: 'hsl(var(--info))' },
        });
      });
    }
  });

  // Create edges from next_tasks
  workflow.tasks.forEach(task => {
    task.next_tasks?.forEach(nextTaskId => {
      // Check if edge already exists from dependencies
      const existingEdge = edges.find(e => e.source === task.task_id && e.target === nextTaskId);
      if (!existingEdge) {
        edges.push({
          id: `${task.task_id}-${nextTaskId}`,
          source: task.task_id,
          target: nextTaskId,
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
  const tasks: TaskDefinition[] = nodes.map(node => {
    const nodeData = node.data as TaskNodeData;
    // Build data_dependencies from incoming edges
    const dataDependencies: Record<string, string> = {};
    edges
      .filter(e => e.target === node.id && e.label)
      .forEach(e => {
        dataDependencies[e.label as string] = e.source;
      });

    // Build next_tasks from outgoing edges
    const nextTasks = edges
      .filter(e => e.source === node.id)
      .map(e => e.target);

    return {
      task_id: nodeData.task_id,
      function_name: nodeData.function_name,
      python_code: nodeData.python_code,
      type: nodeData.type || 'python',
      initial_inputs: nodeData.initial_inputs || {},
      data_dependencies: Object.keys(dataDependencies).length > 0 ? dataDependencies : undefined,
      next_tasks: nextTasks.length > 0 ? nextTasks : undefined,
    };
  });

  return {
    workflow_id: baseWorkflow.workflow_id || '',
    name: baseWorkflow.name || '',
    description: baseWorkflow.description || '',
    tasks,
    user_id: baseWorkflow.user_id,
    global_pip_packages: baseWorkflow.global_pip_packages,
  };
}

export default function WorkflowCanvas({
  workflow,
  onSave,
  onRun,
  isLoading,
}: WorkflowCanvasProps) {
  const initialData = workflow
    ? workflowToNodesAndEdges(workflow)
    : { nodes: [], edges: [] };

  const [nodes, setNodes, onNodesChange] = useNodesState(initialData.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialData.edges);
  const [selectedNode, setSelectedNode] = useState<Node | null>(null);
  const [showCodeEditor, setShowCodeEditor] = useState(false);
  const reactFlowWrapper = useRef<HTMLDivElement>(null);

  // Update nodes when workflow changes
  useEffect(() => {
    if (workflow) {
      const { nodes: newNodes, edges: newEdges } = workflowToNodesAndEdges(workflow);
      setNodes(newNodes);
      setEdges(newEdges);
    }
  }, [workflow?.workflow_id, setNodes, setEdges]);

  const onConnect = useCallback(
    (params: Connection) => {
      setEdges((eds) =>
        addEdge(
          {
            ...params,
            markerEnd: { type: MarkerType.ArrowClosed },
            animated: true,
            style: { stroke: 'hsl(var(--info))' },
          },
          eds
        )
      );
    },
    [setEdges]
  );

  // Add node by type (supports all NodeTypes from palette)
  const addNodeByType = useCallback((nodeType: string) => {
    const typeInfo = NODE_TYPES.find(t => t.type === nodeType);
    const nodeId = `node_${Date.now()}`;
    const nodeNum = nodes.length + 1;

    // Generate default code based on node type
    let pythonCode = '';
    let functionName = '';

    switch (nodeType) {
      case 'python':
        functionName = `process_${nodeNum}`;
        pythonCode = `def ${functionName}(inputs):\n    # Your code here\n    return {"result": inputs}`;
        break;
      case 'http':
        functionName = `http_request_${nodeNum}`;
        pythonCode = `def ${functionName}(inputs):\n    import requests\n    resp = requests.get(inputs.get('url', 'https://api.example.com'))\n    return {"status": resp.status_code, "body": resp.json()}`;
        break;
      case 'transform':
        functionName = `transform_${nodeNum}`;
        pythonCode = `def ${functionName}(inputs):\n    # Transform data\n    data = inputs.get('data', {})\n    return {"transformed": data}`;
        break;
      case 'conditional':
        functionName = `check_${nodeNum}`;
        pythonCode = `def ${functionName}(inputs):\n    condition = inputs.get('value', False)\n    return {"result": condition, "branch": "true" if condition else "false"}`;
        break;
      case 'delay':
        functionName = `wait_${nodeNum}`;
        pythonCode = `def ${functionName}(inputs):\n    import time\n    duration = inputs.get('duration_ms', 1000) / 1000\n    time.sleep(duration)\n    return {"waited": duration}`;
        break;
      default:
        functionName = `node_${nodeNum}`;
        pythonCode = `def ${functionName}(inputs):\n    return inputs`;
    }

    const taskData: TaskNodeData = {
      task_id: nodeId,
      function_name: functionName,
      python_code: pythonCode,
      type: nodeType,
      status: 'idle',
      onDelete: (id: string) => {
        setNodes((nds) => nds.filter((n) => n.id !== id));
        setEdges((eds) => eds.filter((e) => e.source !== id && e.target !== id));
      },
      onConfigure: (id: string) => {
        const node = nodes.find((n) => n.id === id);
        if (node) {
          setSelectedNode(node);
          setShowCodeEditor(true);
        }
      },
    };

    const newNode: Node = {
      id: nodeId,
      type: 'taskNode',
      position: { x: 100 + nodes.length * 50, y: 100 + nodes.length * 50 },
      data: taskData,
    };

    setNodes((nds) => [...nds, newNode]);
    toast.success(`Added ${typeInfo?.name || nodeType} node`);
  }, [nodes, setNodes, setEdges]);

  // Add delete/configure handlers to all nodes
  const nodesWithHandlers = nodes.map((node) => ({
    ...node,
    data: {
      ...node.data,
      onDelete: (id: string) => {
        setNodes((nds) => nds.filter((n) => n.id !== id));
        setEdges((eds) => eds.filter((e) => e.source !== id && e.target !== id));
      },
      onConfigure: (id: string) => {
        const n = nodes.find((nd) => nd.id === id);
        if (n) {
          setSelectedNode(n);
          setShowCodeEditor(true);
        }
      },
    },
  }));

  const handleSave = () => {
    if (!workflow) return;
    const updatedWorkflow = nodesToWorkflow(nodes, edges, workflow);
    onSave?.(updatedWorkflow);
  };

  const updateSelectedNodeCode = (code: string) => {
    if (!selectedNode) return;
    setNodes((nds) =>
      nds.map((node) =>
        node.id === selectedNode.id
          ? { ...node, data: { ...node.data, python_code: code } }
          : node
      )
    );
  };

  const updateSelectedNodeField = (field: string, value: string) => {
    if (!selectedNode) return;
    setNodes((nds) =>
      nds.map((node) =>
        node.id === selectedNode.id
          ? { ...node, data: { ...node.data, [field]: value } }
          : node
      )
    );
    setSelectedNode((prev) => prev ? { ...prev, data: { ...prev.data, [field]: value } } : null);
  };

  const selectedNodeData = selectedNode?.data as TaskNodeData | undefined;

  return (
    <div className="relative w-full h-full" ref={reactFlowWrapper}>
      <ReactFlow
        nodes={nodesWithHandlers}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        nodeTypes={nodeTypes}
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

        {/* Node Palette */}
        <NodePalette onAddNode={addNodeByType} />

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

        {/* Workflow Info Panel */}
        <Panel position="top-right" className="bg-card border border-border rounded-lg p-3 shadow-lg max-w-xs">
          <div className="space-y-2">
            <p className="text-sm font-medium text-foreground">
              {workflow?.name || 'New Workflow'}
            </p>
            <p className="text-xs text-muted-foreground">
              {nodes.length} tasks · {edges.length} connections
            </p>
          </div>
        </Panel>
      </ReactFlow>

      {/* Node Editor Panel */}
      {showCodeEditor && selectedNode && selectedNodeData && (
        <NodeEditorPanel
          nodeData={selectedNodeData}
          onClose={() => {
            setShowCodeEditor(false);
            setSelectedNode(null);
          }}
          onUpdateField={(field, value) => updateSelectedNodeField(field, value as string)}
          onUpdateCode={updateSelectedNodeCode}
          onSpeedrun={async () => {
            if (!selectedNodeData) return;

            toast.loading('Discovering schema...', { id: 'speedrun' });

            try {
              const result = await apiClient.speedrunNode(
                selectedNodeData.type || 'python',
                selectedNodeData.python_code || '',
                selectedNodeData.initial_inputs || {},
                undefined
              );

              if (result.success) {
                toast.success(
                  `Schema discovered in ${result.execution_time_ms}ms!`,
                  { id: 'speedrun' }
                );
                // Log the result for now - can be improved to show in UI
                console.log('Speedrun result:', result);
                console.log('Inferred schema:', result.inferred_schema);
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
