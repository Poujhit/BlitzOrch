import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from 'react-query';
import { Plus, Play, Eye, Edit, Trash2, GitBranch, Code, Save, X, Package, CheckCircle, AlertCircle, Clock, Copy, PenTool } from 'lucide-react';
import { toast } from 'react-hot-toast';
import Editor from '@monaco-editor/react';
import { cn } from '@/lib/utils';
import apiClient from '@/lib/api';
import type { WorkflowDefinition, TaskStatus } from '@/types/api';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneDark } from 'react-syntax-highlighter/dist/esm/styles/prism';

// Local task definition for the legacy form-based editor
interface LegacyTaskDefinition {
  task_id: string;
  type: string;
  function_name: string;
  python_code: string;
  initial_inputs: Record<string, any>;
  data_dependencies: Record<string, string>;
  next_tasks: string[];
}

interface WorkflowFormData {
  workflow_id: string;
  name: string;
  description: string;
  tasks: LegacyTaskDefinition[];
}

interface WorkflowExecutionResult {
  instance_id: string;
  workflow_id: string;
  status: string;
  task_outputs: Record<string, any>;
  task_statuses: Record<string, TaskStatus>;
  error_message?: string;
  execution_time_seconds: number;
  historical_log: string;
}

const initialFormData: WorkflowFormData = {
  workflow_id: '',
  name: '',
  description: '',
  tasks: []
};

const initialTask: LegacyTaskDefinition = {
  task_id: '',
  type: 'python',
  function_name: '',
  python_code: '# Write your Python code here\nreturn {"result": "Hello World"}',
  initial_inputs: {},
  data_dependencies: {},
  next_tasks: []
};

export default function WorkflowsPage() {
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [showViewModal, setShowViewModal] = useState(false);
  const [showResultsModal, setShowResultsModal] = useState(false);
  const [selectedWorkflow, setSelectedWorkflow] = useState<WorkflowDefinition | null>(null);
  const [executionResult, setExecutionResult] = useState<WorkflowExecutionResult | null>(null);
  const [editingWorkflow, setEditingWorkflow] = useState<WorkflowDefinition | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<string | null>(null);
  const [formData, setFormData] = useState<WorkflowFormData>(initialFormData);
  const [currentTaskIndex, setCurrentTaskIndex] = useState(0);
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  // Disable Cmd+S/Ctrl+S in the modal to prevent browser save dialog
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (showCreateForm && (e.metaKey || e.ctrlKey) && e.key === 's') {
        e.preventDefault();
      }
    };

    if (showCreateForm) {
      document.addEventListener('keydown', handleKeyDown);
    }

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showCreateForm]);

  // Query to fetch workflows
  const { data: workflowList = [], isLoading: isLoadingWorkflows } = useQuery(
    'workflows',
    () => apiClient.listWorkflows(),
    {
      retry: false,
      refetchOnWindowFocus: false,
      onError: (error: any) => {
        if (error.response?.status !== 404) {
          console.error('Failed to fetch workflows:', error);
        }
      }
    }
  );

  const createWorkflowMutation = useMutation(
    (workflow: WorkflowDefinition) => apiClient.createWorkflow(workflow),
    {
      onSuccess: (data) => {
        toast.success(`Workflow "${data.workflow_id}" created successfully!`);
        queryClient.invalidateQueries('workflows');
        setShowCreateForm(false);
        setFormData(initialFormData);
        setEditingWorkflow(null);
      },
      onError: (error: any) => {
        const message = error.response?.data?.message || error.message || 'Failed to create workflow';
        toast.error(message);
      }
    }
  );

  const updateWorkflowMutation = useMutation(
    ({ workflowId, workflow }: { workflowId: string; workflow: WorkflowDefinition }) =>
      apiClient.updateWorkflow(workflowId, workflow),
    {
      onSuccess: (data) => {
        toast.success(`Workflow "${data.workflow_id}" updated successfully!`);
        queryClient.invalidateQueries('workflows');
        setShowCreateForm(false);
        setFormData(initialFormData);
        setEditingWorkflow(null);
      },
      onError: (error: any) => {
        const message = error.response?.data?.message || error.message || 'Failed to update workflow';
        toast.error(message);
      }
    }
  );

  const deleteWorkflowMutation = useMutation(
    (workflowId: string) => apiClient.deleteWorkflow(workflowId),
    {
      onSuccess: () => {
        toast.success('Workflow deleted successfully!');
        queryClient.invalidateQueries('workflows');
        setShowDeleteConfirm(null);
      },
      onError: (error: any) => {
        const message = error.response?.data?.message || error.message || 'Failed to delete workflow';
        toast.error(message);
      }
    }
  );

  const runWorkflowMutation = useMutation(
    (workflowId: string) => apiClient.triggerWorkflow(workflowId),
    {
      onSuccess: (data: WorkflowExecutionResult) => {
        setExecutionResult(data);
        setShowResultsModal(true);
        toast.success('Workflow executed successfully!');
      },
      onError: (error: any) => {
        const message = error.response?.data?.message || error.message || 'Failed to run workflow';
        toast.error(message);
      }
    }
  );

  const addTask = () => {
    const taskId = `task_${Date.now()}`;
    const newTask: LegacyTaskDefinition = {
      ...initialTask,
      task_id: taskId,
      function_name: `task_${formData.tasks.length + 1}`
    };
    setFormData(prev => ({
      ...prev,
      tasks: [...prev.tasks, newTask]
    }));
    setCurrentTaskIndex(formData.tasks.length);
  };

  const removeTask = (index: number) => {
    const taskToRemove = formData.tasks[index];
    setFormData(prev => ({
      ...prev,
      tasks: prev.tasks.filter((_, i) => i !== index).map(task => ({
        ...task,
        next_tasks: task.next_tasks?.filter(id => id !== taskToRemove.task_id)
      }))
    }));
    if (currentTaskIndex >= formData.tasks.length - 1) {
      setCurrentTaskIndex(Math.max(0, formData.tasks.length - 2));
    }
  };

  const updateTask = (index: number, updates: Partial<LegacyTaskDefinition>) => {
    setFormData(prev => ({
      ...prev,
      tasks: prev.tasks.map((task, i) => i === index ? { ...task, ...updates } : task)
    }));
  };

  const addDataDependency = () => {
    if (!currentTask) return;
    const newDependencies = { ...currentTask.data_dependencies };
    const key = `dependency_${Date.now()}`;
    newDependencies[key] = '';
    updateTask(currentTaskIndex, { data_dependencies: newDependencies });
  };

  const removeDataDependency = (key: string) => {
    if (!currentTask) return;
    const newDependencies = { ...currentTask.data_dependencies };
    delete newDependencies[key];
    updateTask(currentTaskIndex, { data_dependencies: newDependencies });
  };

  const updateDataDependency = (oldKey: string, newKey: string, value: string) => {
    if (!currentTask) return;
    const newDependencies = { ...currentTask.data_dependencies };
    if (oldKey !== newKey) {
      delete newDependencies[oldKey];
    }
    newDependencies[newKey] = value;
    updateTask(currentTaskIndex, { data_dependencies: newDependencies });
  };

  const addNextTask = () => {
    if (!currentTask) return;
    const nextTasks = [...(currentTask.next_tasks || [])];
    nextTasks.push('');
    updateTask(currentTaskIndex, { next_tasks: nextTasks });
  };

  const removeNextTask = (index: number) => {
    if (!currentTask) return;
    const nextTasks = [...(currentTask.next_tasks || [])];
    nextTasks.splice(index, 1);
    updateTask(currentTaskIndex, { next_tasks: nextTasks });
  };

  const updateNextTask = (index: number, value: string) => {
    if (!currentTask) return;
    const nextTasks = [...(currentTask.next_tasks || [])];
    nextTasks[index] = value;
    updateTask(currentTaskIndex, { next_tasks: nextTasks });
  };

  const handleViewWorkflow = (workflow: WorkflowDefinition) => {
    setSelectedWorkflow(workflow);
    setShowViewModal(true);
  };

  const handleEditWorkflow = (workflow: WorkflowDefinition) => {
    setEditingWorkflow(workflow);
    // Convert workflow.tasks (legacy) or use empty array as fallback
    const tasks: LegacyTaskDefinition[] = (workflow.tasks || []).map(t => ({
      task_id: t.task_id || t.node_id || '',
      type: t.type || t.node_type || 'python',
      function_name: t.function_name || '',
      python_code: t.python_code || '',
      initial_inputs: t.initial_inputs || {},
      data_dependencies: t.data_dependencies || {},
      next_tasks: t.next_tasks || []
    }));
    setFormData({
      workflow_id: workflow.workflow_id,
      name: workflow.name,
      description: workflow.description,
      tasks
    });
    setCurrentTaskIndex(0);
    setShowCreateForm(true);
  };

  const handleDeleteWorkflow = (workflowId: string) => {
    setShowDeleteConfirm(workflowId);
  };

  const confirmDelete = () => {
    if (showDeleteConfirm) {
      deleteWorkflowMutation.mutate(showDeleteConfirm);
    }
  };

  const handleRunWorkflow = (workflowId: string) => {
    runWorkflowMutation.mutate(workflowId);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.workflow_id.trim()) {
      toast.error('Workflow ID is required');
      return;
    }

    if (!formData.name.trim()) {
      toast.error('Workflow name is required');
      return;
    }

    if (formData.tasks.length === 0) {
      toast.error('At least one task is required');
      return;
    }

    // Validate tasks
    for (const task of formData.tasks) {
      if (!task.task_id.trim() || !task.function_name.trim()) {
        toast.error('All tasks must have Task ID and Function Name');
        return;
      }
    }

    if (editingWorkflow) {
      updateWorkflowMutation.mutate({
        workflowId: editingWorkflow.workflow_id,
        workflow: formData as any
      });
    } else {
      createWorkflowMutation.mutate(formData as any);
    }
  };

  const currentTask = formData.tasks[currentTaskIndex];

  const copyToClipboard = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Copied to clipboard!');
    } catch (err) {
      toast.error('Failed to copy to clipboard');
    }
  };

  const formatDuration = (duration?: number) => {
    if (!duration) return 'N/A';
    if (duration < 1000) return `${duration}ms`;
    return `${(duration / 1000).toFixed(2)}s`;
  };

  const getExecutionTime = (taskStatus: TaskStatus) => {
    if (taskStatus.start_time_unix && taskStatus.end_time_unix) {
      const duration = (taskStatus.end_time_unix - taskStatus.start_time_unix) * 1000;
      return formatDuration(duration);
    }
    return 'N/A';
  };

  const getStatusIcon = (status: string) => {
    switch (status?.toLowerCase()) {
      case 'success':
      case 'completed':
        return <CheckCircle className="h-5 w-5 text-success" />;
      case 'failed':
      case 'error':
        return <AlertCircle className="h-5 w-5 text-destructive" />;
      case 'running':
      case 'pending':
        return <Clock className="h-5 w-5 text-warning" />;
      default:
        return <AlertCircle className="h-5 w-5 text-muted-foreground" />;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status?.toLowerCase()) {
      case 'success':
      case 'completed':
        return 'bg-success/10 text-success border-success/30';
      case 'failed':
      case 'error':
        return 'bg-destructive/10 text-destructive border-destructive/30';
      case 'running':
      case 'pending':
        return 'bg-warning/10 text-warning border-warning/30';
      default:
        return 'bg-muted/10 text-muted-foreground border-muted/30';
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Workflows</h1>
          <p className="mt-2 text-muted-foreground">
            Create and manage your data processing workflows
          </p>
        </div>
        <button
          onClick={() => navigate('/canvas')}
          className="inline-flex items-center px-4 py-2 bg-accent text-accent-foreground rounded-lg hover:bg-accent/90 transition-colors shadow-sm mr-2"
        >
          <PenTool className="h-5 w-5 mr-2" />
          Visual Canvas
        </button>
        <button
          onClick={() => setShowCreateForm(true)}
          className="inline-flex items-center px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors shadow-sm"
        >
          <Plus className="h-5 w-5 mr-2" />
          Create Workflow
        </button>
      </div>

      {/* View Workflow Modal */}
      {showViewModal && selectedWorkflow && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-card rounded-lg border border-border w-full max-w-4xl max-h-[85vh] flex flex-col">
            <div className="flex justify-between items-center p-4 border-b border-border">
              <h2 className="text-xl font-semibold text-foreground">View Workflow</h2>
              <button
                onClick={() => setShowViewModal(false)}
                className="p-2 hover:bg-secondary rounded-lg transition-colors text-muted-foreground hover:text-foreground"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">
              <div className="p-4 space-y-6">
                <div className="bg-secondary/50 border border-border rounded-lg p-4">
                  <h3 className="text-lg font-semibold mb-4 text-foreground flex items-center gap-2">
                    <Package className="h-5 w-5 text-primary" />
                    Workflow Details
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-muted-foreground mb-1">Workflow ID</label>
                      <p className="text-sm text-foreground bg-input border border-border rounded px-3 py-2">{selectedWorkflow.workflow_id}</p>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-muted-foreground mb-1">Name</label>
                      <p className="text-sm text-foreground bg-input border border-border rounded px-3 py-2">{selectedWorkflow.name}</p>
                    </div>
                  </div>
                  <div className="mt-4">
                    <label className="block text-sm font-medium text-muted-foreground mb-1">Description</label>
                    <p className="text-sm text-foreground bg-input border border-border rounded px-3 py-2">{selectedWorkflow.description}</p>
                  </div>
                </div>

                <div>
                  <h3 className="text-lg font-semibold mb-4 text-foreground">Tasks ({selectedWorkflow.tasks?.length || 0})</h3>
                  <div className="space-y-4">
                    {(selectedWorkflow.tasks || []).map((task, index) => (
                      <div key={index} className="border border-border rounded-lg p-4 bg-secondary/30">
                        <div className="flex justify-between items-start mb-3">
                          <div className="flex-1">
                            <div className="flex items-center gap-2 mb-1">
                              <h4 className="font-semibold text-foreground">{task.task_id}</h4>
                              <span className="px-2 py-1 bg-primary/20 text-primary border border-primary/30 rounded text-xs font-medium">
                                {task.type}
                              </span>
                            </div>
                            <p className="text-sm text-muted-foreground">{task.function_name}</p>
                          </div>
                        </div>

                        {task.python_code && (
                          <div className="mt-3">
                            <div className="flex items-center gap-2 mb-2">
                              <Code className="h-4 w-4 text-accent" />
                              <label className="text-sm font-medium text-muted-foreground">Python Code</label>
                            </div>
                            <div className="border border-border rounded max-h-64 overflow-y-auto">
                              <SyntaxHighlighter
                                language="python"
                                style={oneDark}
                                customStyle={{
                                  backgroundColor: 'hsl(var(--muted))',
                                  padding: '12px',
                                  margin: '0',
                                  borderRadius: '0',
                                  fontSize: '13px',
                                  lineHeight: '1.5',
                                  fontFamily: 'JetBrains Mono, Monaco, Consolas, monospace',
                                }}
                                wrapLongLines={true}
                                showLineNumbers={false}
                              >
                                {task.python_code}
                              </SyntaxHighlighter>
                            </div>
                          </div>
                        )}

                        {/* Data Dependencies */}
                        {task.data_dependencies && Object.keys(task.data_dependencies).length > 0 && (
                          <div className="mt-3">
                            <div className="flex items-center gap-2 mb-2">
                              <GitBranch className="h-4 w-4 text-info" />
                              <label className="text-sm font-medium text-muted-foreground">Data Dependencies</label>
                            </div>
                            <div className="space-y-2">
                              {Object.entries(task.data_dependencies).map(([key, sourceTaskId]) => (
                                <div key={key} className="flex items-center justify-between bg-info/10 border border-info/30 rounded px-3 py-2">
                                  <div className="flex items-center gap-2">
                                    <span className="text-sm font-medium text-foreground">{key}</span>
                                    <span className="text-muted-foreground">←</span>
                                    <span className="text-sm text-info font-medium">{sourceTaskId}</span>
                                  </div>
                                  <span className="text-xs text-muted-foreground bg-muted px-2 py-1 rounded">
                                    dependency
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Next Tasks */}
                        {task.next_tasks && task.next_tasks.length > 0 && (
                          <div className="mt-3">
                            <div className="flex items-center gap-2 mb-2">
                              <GitBranch className="h-4 w-4 text-warning" />
                              <label className="text-sm font-medium text-muted-foreground">Next Tasks</label>
                            </div>
                            <div className="space-y-2">
                              {task.next_tasks.map((nextTaskId, index) => (
                                <div key={index} className="flex items-center justify-between bg-warning/10 border border-warning/30 rounded px-3 py-2">
                                  <div className="flex items-center gap-2">
                                    <span className="text-sm font-medium text-foreground">{task.task_id}</span>
                                    <span className="text-muted-foreground">→</span>
                                    <span className="text-sm text-warning font-medium">{nextTaskId}</span>
                                  </div>
                                  <span className="text-xs text-muted-foreground bg-muted px-2 py-1 rounded">
                                    next task
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-card rounded-lg border border-border w-full max-w-md">
            <div className="p-4">
              <h3 className="text-lg font-semibold text-foreground mb-3">Delete Workflow</h3>
              <p className="text-sm text-muted-foreground mb-6">
                Are you sure you want to delete this workflow? This action cannot be undone.
              </p>
              <div className="flex justify-end gap-3">
                <button
                  onClick={() => setShowDeleteConfirm(null)}
                  className="px-4 py-2 border border-border text-muted-foreground rounded-lg hover:bg-secondary transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={confirmDelete}
                  disabled={deleteWorkflowMutation.isLoading}
                  className="px-4 py-2 bg-destructive text-destructive-foreground rounded-lg hover:bg-destructive/90 disabled:opacity-50 transition-colors"
                >
                  {deleteWorkflowMutation.isLoading ? 'Deleting...' : 'Delete'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create/Edit Workflow Modal */}
      {showCreateForm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-2">
          <div className="bg-card rounded-lg border border-border w-full h-[98vh] flex flex-col max-w-[98vw]">
            {/* Modal Header */}
            <div className="flex justify-between items-center p-3 border-b border-border flex-shrink-0">
              <h2 className="text-lg font-semibold text-foreground">
                {editingWorkflow ? 'Edit Workflow' : 'Create New Workflow'}
              </h2>
              <button
                onClick={() => {
                  setShowCreateForm(false);
                  setEditingWorkflow(null);
                  setFormData(initialFormData);
                }}
                className="p-2 hover:bg-secondary rounded-lg transition-colors text-muted-foreground hover:text-foreground"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0">
              {/* Compact Header Info */}
              <div className="flex-shrink-0 p-3 border-b border-border bg-secondary/20">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium mb-1 text-muted-foreground">Workflow ID</label>
                    <input
                      type="text"
                      value={formData.workflow_id}
                      onChange={(e) => setFormData(prev => ({ ...prev, workflow_id: e.target.value }))}
                      className="w-full px-2 py-1 bg-input border border-border rounded text-sm text-foreground placeholder:text-muted-foreground transition-colors"
                      placeholder="my_workflow_id"
                      disabled={!!editingWorkflow}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1 text-muted-foreground">Name</label>
                    <input
                      type="text"
                      value={formData.name}
                      onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                      className="w-full px-2 py-1 bg-input border border-border rounded text-sm text-foreground placeholder:text-muted-foreground transition-colors"
                      placeholder="My Workflow"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1 text-muted-foreground">Description</label>
                    <input
                      type="text"
                      value={formData.description}
                      onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
                      className="w-full px-2 py-1 bg-input border border-border rounded text-sm text-foreground placeholder:text-muted-foreground transition-colors"
                      placeholder="Describe your workflow..."
                    />
                  </div>
                </div>
              </div>

              {/* Main Content Area */}
              <div className="flex-1 flex min-h-0">
                {/* Left Sidebar - Task Navigation */}
                <div className="w-60 border-r border-border p-3 bg-secondary/20 flex flex-col">
                  <div className="flex justify-between items-center mb-3">
                    <h3 className="text-sm font-semibold text-foreground">Tasks ({formData.tasks.length})</h3>
                    <button
                      type="button"
                      onClick={addTask}
                      className="text-primary hover:text-primary/80 text-xs transition-colors"
                    >
                      + Add
                    </button>
                  </div>

                  <div className="flex-1 overflow-y-auto space-y-2">
                    {formData.tasks.map((task, index) => (
                      <div
                        key={index}
                        className={cn(
                          "p-2 border rounded cursor-pointer transition-colors",
                          currentTaskIndex === index
                            ? "border-primary bg-primary/10"
                            : "border-border hover:border-border/60 hover:bg-secondary/30"
                        )}
                        onClick={() => setCurrentTaskIndex(index)}
                      >
                        <div className="flex justify-between items-center">
                          <div className="min-w-0 flex-1">
                            <div className="font-medium text-xs text-foreground truncate">{task.task_id || 'Untitled Task'}</div>
                            <div className="text-xs text-muted-foreground truncate">{task.function_name}</div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              removeTask(index);
                            }}
                            className="p-1 text-destructive hover:text-destructive/80 transition-colors flex-shrink-0"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {formData.tasks.length === 0 && (
                    <div className="text-center text-muted-foreground text-xs">
                      <button
                        type="button"
                        onClick={addTask}
                        className="text-primary hover:text-primary/80 transition-colors"
                      >
                        + Add Your First Task
                      </button>
                    </div>
                  )}
                </div>

                {/* Right Panel - Task Configuration & Code Editor */}
                {currentTask && (
                  <div className="flex-1 flex flex-col min-h-0">
                    {/* Compact Task Configuration */}
                    <div className="flex-shrink-0 p-3 border-b border-border bg-secondary/10">
                      <div className="grid grid-cols-2 gap-3 mb-3">
                        <div>
                          <label className="block text-xs font-medium mb-1 text-muted-foreground">Task ID</label>
                          <input
                            type="text"
                            value={currentTask.task_id}
                            onChange={(e) => updateTask(currentTaskIndex, { task_id: e.target.value })}
                            className="w-full px-2 py-1 bg-input border border-border rounded text-sm text-foreground placeholder:text-muted-foreground transition-colors"
                            placeholder="task_id"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium mb-1 text-muted-foreground">Function Name</label>
                          <input
                            type="text"
                            value={currentTask.function_name}
                            onChange={(e) => updateTask(currentTaskIndex, { function_name: e.target.value })}
                            className="w-full px-2 py-1 bg-input border border-border rounded text-sm text-foreground placeholder:text-muted-foreground transition-colors"
                            placeholder="my_function"
                          />
                        </div>
                      </div>

                      {/* Collapsible Advanced Configuration */}
                      <details className="group">
                        <summary className="cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground transition-colors">
                          Advanced Configuration (Dependencies & Flow)
                        </summary>
                        <div className="mt-2 space-y-2 pl-2 border-l-2 border-border/30">
                          {/* Data Dependencies */}
                          <div>
                            <div className="flex justify-between items-center mb-1">
                              <label className="block text-xs font-medium text-muted-foreground">Data Dependencies</label>
                              <button
                                type="button"
                                onClick={addDataDependency}
                                className="text-primary hover:text-primary/80 text-xs transition-colors"
                              >
                                + Add
                              </button>
                            </div>
                            <div className="space-y-1 max-h-16 overflow-y-auto">
                              {currentTask.data_dependencies && Object.entries(currentTask.data_dependencies).map(([key, value]) => (
                                <div key={key} className="flex gap-1 items-center bg-secondary/40 border border-border/40 rounded p-1">
                                  <input
                                    type="text"
                                    value={key}
                                    onChange={(e) => updateDataDependency(key, e.target.value, value)}
                                    className="flex-1 px-1 py-0.5 bg-input border border-border rounded text-xs text-foreground"
                                    placeholder="Variable"
                                  />
                                  <span className="text-muted-foreground text-xs">←</span>
                                  <select
                                    value={value}
                                    onChange={(e) => updateDataDependency(key, key, e.target.value)}
                                    className="flex-1 px-1 py-0.5 bg-input border border-border rounded text-xs text-foreground"
                                  >
                                    <option value="">Source task</option>
                                    {formData.tasks
                                      .filter(task => task.task_id !== currentTask.task_id && task.task_id.trim() !== '')
                                      .map(task => (
                                        <option key={task.task_id} value={task.task_id}>
                                          {task.task_id}
                                        </option>
                                      ))
                                    }
                                  </select>
                                  <button
                                    type="button"
                                    onClick={() => removeDataDependency(key)}
                                    className="p-0.5 text-destructive hover:text-destructive/80 transition-colors"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>

                          {/* Next Tasks */}
                          <div>
                            <div className="flex justify-between items-center mb-1">
                              <label className="block text-xs font-medium text-muted-foreground">Next Tasks</label>
                              <button
                                type="button"
                                onClick={addNextTask}
                                className="text-primary hover:text-primary/80 text-xs transition-colors"
                              >
                                + Add
                              </button>
                            </div>
                            <div className="space-y-1 max-h-16 overflow-y-auto">
                              {currentTask.next_tasks && currentTask.next_tasks.map((nextTaskId, index) => (
                                <div key={index} className="flex gap-1 items-center bg-secondary/40 border border-border/40 rounded p-1">
                                  <select
                                    value={nextTaskId}
                                    onChange={(e) => updateNextTask(index, e.target.value)}
                                    className="flex-1 px-1 py-0.5 bg-input border border-border rounded text-xs text-foreground"
                                  >
                                    <option value="">Next task</option>
                                    {formData.tasks
                                      .filter(task => task.task_id !== currentTask.task_id && task.task_id.trim() !== '')
                                      .map(task => (
                                        <option key={task.task_id} value={task.task_id}>
                                          {task.task_id}
                                        </option>
                                      ))
                                    }
                                  </select>
                                  <button
                                    type="button"
                                    onClick={() => removeNextTask(index)}
                                    className="p-0.5 text-destructive hover:text-destructive/80 transition-colors"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      </details>
                    </div>

                    {/* HUGE Code Editor Section */}
                    <div className="flex-1 p-3 min-h-0">
                      <div className="flex items-center justify-between mb-2">
                        <label className="block text-sm font-medium text-muted-foreground">Python Code</label>
                        <span className="text-xs text-muted-foreground">
                          Press Ctrl+Space for autocomplete
                        </span>
                      </div>
                      <div className="border border-border rounded-lg overflow-hidden bg-muted h-full">
                        <Editor
                          height="100%"
                          defaultLanguage="python"
                          value={currentTask.python_code}
                          onChange={(value) => updateTask(currentTaskIndex, { python_code: value || '' })}
                          theme="vs-dark"
                          options={{
                            minimap: { enabled: true, scale: 1 },
                            scrollBeyondLastLine: false,
                            fontSize: 14,
                            lineNumbers: 'on',
                            wordWrap: 'on',
                            automaticLayout: true,
                            fontFamily: 'JetBrains Mono, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
                            padding: { top: 16, bottom: 16 },
                            lineNumbersMinChars: 4,
                            scrollbar: {
                              vertical: 'visible',
                              horizontal: 'visible',
                              verticalScrollbarSize: 14,
                              horizontalScrollbarSize: 14,
                            },
                            suggestOnTriggerCharacters: true,
                            quickSuggestions: {
                              other: true,
                              comments: true,
                              strings: true
                            },
                            parameterHints: {
                              enabled: true
                            },
                            acceptSuggestionOnEnter: 'on',
                            tabCompletion: 'on',
                            wordBasedSuggestions: 'currentDocument',
                            folding: true,
                            foldingStrategy: 'indentation',
                            showFoldingControls: 'always',
                            unfoldOnClickAfterEndOfLine: false,
                            bracketPairColorization: {
                              enabled: true
                            }
                          }}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {formData.tasks.length === 0 && (
                  <div className="flex-1 flex items-center justify-center text-muted-foreground">
                    <div className="text-center">
                      <Code className="h-16 w-16 mx-auto mb-4 text-muted-foreground" />
                      <p className="text-lg mb-2">Ready to start coding?</p>
                      <p className="text-sm mb-4">Add a task to begin writing Python code</p>
                      <button
                        type="button"
                        onClick={addTask}
                        className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors"
                      >
                        + Add Your First Task
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Modal Footer */}
              <div className="flex justify-end gap-3 p-3 border-t border-border bg-secondary/30 flex-shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateForm(false);
                    setEditingWorkflow(null);
                    setFormData(initialFormData);
                  }}
                  className="px-4 py-2 border border-border text-muted-foreground rounded-lg hover:bg-secondary transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createWorkflowMutation.isLoading || updateWorkflowMutation.isLoading}
                  className="inline-flex items-center px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 disabled:opacity-50 transition-colors"
                >
                  <Save className="h-4 w-4 mr-2" />
                  {createWorkflowMutation.isLoading || updateWorkflowMutation.isLoading
                    ? (editingWorkflow ? 'Updating...' : 'Creating...')
                    : (editingWorkflow ? 'Update Workflow' : 'Create Workflow')
                  }
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Workflow Results Modal */}
      {showResultsModal && executionResult && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-card rounded-lg border border-border w-full max-w-5xl max-h-[85vh] flex flex-col">
            <div className="flex justify-between items-center p-4 border-b border-border">
              <div className="flex items-center gap-3">
                {getStatusIcon(executionResult.status)}
                <h2 className="text-xl font-semibold text-foreground">
                  Workflow Execution Results
                </h2>
              </div>
              <button
                onClick={() => setShowResultsModal(false)}
                className="p-2 hover:bg-secondary rounded-lg transition-colors text-muted-foreground hover:text-foreground"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">
              <div className="p-4 space-y-4">
                {/* Execution Summary */}
                <div className="bg-secondary/50 border border-border rounded-lg p-4">
                  <h3 className="text-lg font-semibold mb-4 text-foreground flex items-center gap-2">
                    <Package className="h-5 w-5 text-primary" />
                    Execution Summary
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    <div className="space-y-1">
                      <label className="block text-sm font-medium text-muted-foreground">Execution ID</label>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-mono text-foreground bg-input border border-border rounded px-3 py-2 flex-1">
                          {executionResult.instance_id}
                        </p>
                        <button
                          onClick={() => copyToClipboard(executionResult.instance_id)}
                          className="p-2 hover:bg-secondary rounded-lg transition-colors text-muted-foreground hover:text-foreground"
                          title="Copy execution ID"
                        >
                          <Copy className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <label className="block text-sm font-medium text-muted-foreground">Workflow ID</label>
                      <p className="text-sm font-mono text-foreground bg-input border border-border rounded px-3 py-2">
                        {executionResult.workflow_id}
                      </p>
                    </div>
                    <div className="space-y-1">
                      <label className="block text-sm font-medium text-muted-foreground">Status</label>
                      <span className={cn(
                        "inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium border",
                        getStatusColor(executionResult.status)
                      )}>
                        {getStatusIcon(executionResult.status)}
                        <span className="capitalize">{executionResult.status}</span>
                      </span>
                    </div>
                    {executionResult.execution_time_seconds !== undefined && (
                      <div className="space-y-1">
                        <label className="block text-sm font-medium text-muted-foreground">Duration</label>
                        <p className="text-sm text-foreground bg-input border border-border rounded px-3 py-2">
                          {formatDuration(executionResult.execution_time_seconds)}
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Error Message (if any) */}
                {executionResult.error_message && (
                  <div className="bg-destructive/10 border border-destructive/30 rounded-lg p-4">
                    <h3 className="text-lg font-semibold mb-3 text-destructive flex items-center gap-2">
                      <AlertCircle className="h-5 w-5" />
                      Execution Error
                    </h3>
                    <div className="bg-destructive/5 border border-destructive/20 rounded p-3">
                      <pre className="text-sm text-destructive font-mono whitespace-pre-wrap">
                        {executionResult.error_message}
                      </pre>
                    </div>
                  </div>
                )}

                {/* Task Results */}
                {executionResult.task_statuses && Object.keys(executionResult.task_statuses).length > 0 && (
                  <div className="space-y-3">
                    <h3 className="text-lg font-semibold text-foreground flex items-center gap-2">
                      <Code className="h-5 w-5 text-accent" />
                      Task Results ({Object.keys(executionResult.task_statuses).length})
                    </h3>
                    <div className="space-y-3">
                      {Object.entries(executionResult.task_statuses).map(([taskId, taskStatus]) => (
                        <div key={taskId} className="border border-border rounded-lg p-4 bg-secondary/30">
                          <div className="flex justify-between items-start mb-3">
                            <div className="flex items-center gap-3">
                              <h4 className="font-semibold text-foreground">{taskId}</h4>
                              <span className={cn(
                                "inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium border",
                                getStatusColor(taskStatus.status)
                              )}>
                                {getStatusIcon(taskStatus.status)}
                                <span className="capitalize">{taskStatus.status}</span>
                              </span>
                              {taskStatus.start_time_unix && taskStatus.end_time_unix && (
                                <span className="text-xs text-muted-foreground bg-muted px-2 py-1 rounded">
                                  {getExecutionTime(taskStatus)}
                                </span>
                              )}
                            </div>
                          </div>

                          {taskStatus.message && taskStatus.status.toLowerCase().includes('fail') && (
                            <div className="mb-3 bg-destructive/10 border border-destructive/30 rounded p-3">
                              <h5 className="text-sm font-medium text-destructive mb-2">Error:</h5>
                              <pre className="text-sm text-destructive font-mono whitespace-pre-wrap">
                                {taskStatus.message}
                              </pre>
                            </div>
                          )}

                          {/* Task outputs from task_outputs object */}
                          {executionResult.task_outputs[taskId] !== undefined && (
                            <div>
                              <div className="flex items-center justify-between mb-2">
                                <h5 className="text-sm font-medium text-muted-foreground">Output:</h5>
                                <button
                                  onClick={() => copyToClipboard(JSON.stringify(executionResult.task_outputs[taskId], null, 2))}
                                  className="p-1 hover:bg-secondary rounded transition-colors text-muted-foreground hover:text-foreground"
                                  title="Copy output"
                                >
                                  <Copy className="h-4 w-4" />
                                </button>
                              </div>
                              <div className="border border-border rounded max-h-48 overflow-y-auto">
                                <SyntaxHighlighter
                                  language="json"
                                  style={oneDark}
                                  customStyle={{
                                    backgroundColor: 'hsl(var(--muted))',
                                    padding: '12px',
                                    margin: '0',
                                    borderRadius: '0',
                                    fontSize: '13px',
                                    lineHeight: '1.5',
                                    fontFamily: 'JetBrains Mono, Monaco, Consolas, monospace',
                                  }}
                                  wrapLongLines={true}
                                  showLineNumbers={false}
                                >
                                  {JSON.stringify(executionResult.task_outputs[taskId], null, 2)}
                                </SyntaxHighlighter>
                              </div>
                            </div>
                          )}

                          {/* Task message (if not an error) */}
                          {taskStatus.message && !taskStatus.status.toLowerCase().includes('fail') && (
                            <div className="mt-3 bg-info/10 border border-info/30 rounded p-3">
                              <h5 className="text-sm font-medium text-info mb-2">Message:</h5>
                              <p className="text-sm text-info">
                                {taskStatus.message}
                              </p>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Historical Log */}
                {executionResult.historical_log && (
                  <div className="bg-muted/30 border border-border rounded-lg p-4">
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="text-lg font-semibold text-foreground flex items-center gap-2">
                        <Code className="h-5 w-5 text-accent" />
                        Execution Log
                      </h3>
                      <button
                        onClick={() => copyToClipboard(executionResult.historical_log)}
                        className="p-2 hover:bg-secondary rounded-lg transition-colors text-muted-foreground hover:text-foreground"
                        title="Copy execution log"
                      >
                        <Copy className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="border border-border rounded max-h-48 overflow-y-auto bg-black/20">
                      <pre className="text-sm text-foreground font-mono p-3 whitespace-pre-wrap">
                        {executionResult.historical_log}
                      </pre>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-3 p-4 border-t border-border bg-secondary/30">
              <button
                onClick={() => setShowResultsModal(false)}
                className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Workflows List */}
      <div className="bg-card shadow-sm rounded-lg border border-border">
        <div className="px-6 py-4 border-b border-border">
          <h2 className="text-lg font-medium text-card-foreground">Your Workflows</h2>
        </div>

        {isLoadingWorkflows ? (
          <div className="p-12 text-center">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
            <p className="text-muted-foreground">Loading workflows...</p>
          </div>
        ) : workflowList.length === 0 ? (
          <div className="p-12 text-center">
            <GitBranch className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
            <h3 className="text-lg font-medium text-card-foreground mb-2">No workflows yet</h3>
            <p className="text-muted-foreground mb-6">
              Create your first workflow to get started with automated data processing.
            </p>
            <button
              onClick={() => setShowCreateForm(true)}
              className="inline-flex items-center px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors shadow-sm"
            >
              <Plus className="h-5 w-5 mr-2" />
              Create Your First Workflow
            </button>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {workflowList.map((workflow) => (
              <div key={workflow.workflow_id} className="p-6 hover:bg-secondary/30 transition-colors">
                <div className="flex items-center justify-between">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center space-x-3">
                      <h3 className="text-lg font-medium text-card-foreground truncate">
                        {workflow.name}
                      </h3>
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-primary/10 text-primary border border-primary/20">
                        {workflow.tasks?.length || 0} tasks
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">{workflow.description}</p>
                    <p className="mt-1 text-xs text-muted-foreground/70">ID: {workflow.workflow_id}</p>
                  </div>
                  <div className="flex items-center space-x-1">
                    <button
                      onClick={() => handleViewWorkflow(workflow)}
                      className="p-2 text-muted-foreground hover:text-info hover:bg-info/10 rounded-lg transition-all duration-200"
                      title="View workflow"
                    >
                      <Eye className="h-5 w-5" />
                    </button>
                    <button
                      onClick={() => handleRunWorkflow(workflow.workflow_id)}
                      disabled={runWorkflowMutation.isLoading}
                      className="p-2 text-muted-foreground hover:text-success hover:bg-success/10 rounded-lg transition-all duration-200 disabled:opacity-50"
                      title="Run workflow"
                    >
                      <Play className="h-5 w-5" />
                    </button>
                    <button
                      onClick={() => navigate(`/canvas?id=${workflow.workflow_id}`)}
                      className="p-2 text-muted-foreground hover:text-accent hover:bg-accent/10 rounded-lg transition-all duration-200"
                      title="Visual Canvas Editor"
                    >
                      <PenTool className="h-5 w-5" />
                    </button>
                    <button
                      onClick={() => handleEditWorkflow(workflow)}
                      className="p-2 text-muted-foreground hover:text-warning hover:bg-warning/10 rounded-lg transition-all duration-200"
                      title="Edit workflow (form)"
                    >
                      <Edit className="h-5 w-5" />
                    </button>
                    <button
                      onClick={() => handleDeleteWorkflow(workflow.workflow_id)}
                      className="p-2 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg transition-all duration-200"
                      title="Delete workflow"
                    >
                      <Trash2 className="h-5 w-5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
