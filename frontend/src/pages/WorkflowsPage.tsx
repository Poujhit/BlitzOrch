import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from 'react-query';
import { Plus, Play, Eye, Edit, Trash2, GitBranch, Code, Save, X, Package, CheckCircle, AlertCircle, Clock, Copy } from 'lucide-react';
import { toast } from 'react-hot-toast';
import Editor from '@monaco-editor/react';
import { cn } from '@/lib/utils';
import apiClient from '@/lib/api';
import type { WorkflowDefinition, TaskDefinition, PipPackage, TaskStatus } from '@/types/api';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneDark } from 'react-syntax-highlighter/dist/esm/styles/prism';

interface WorkflowFormData {
  workflow_id: string;
  name: string;
  description: string;
  global_pip_packages: PipPackage[];
  tasks: TaskDefinition[];
}

interface WorkflowExecutionResult {
  instance_id: string;
  workflow_id: string;
  success: boolean;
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
  global_pip_packages: [],
  tasks: []
};

const initialTask: TaskDefinition = {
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

  // Query to fetch workflows (with error handling for when endpoint doesn't exist)
  const { data: workflowList = [], isLoading: isLoadingWorkflows } = useQuery(
    'workflows',
    () => apiClient.listWorkflows(),
    {
      retry: false, // Don't retry if endpoint doesn't exist
      refetchOnWindowFocus: false,
      onError: (error: any) => {
        // Silently handle 404 errors (endpoint not implemented yet)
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
      onSuccess: (_, workflowId) => {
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
    const newTask: TaskDefinition = {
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

  const updateTask = (index: number, updates: Partial<TaskDefinition>) => {
    setFormData(prev => ({
      ...prev,
      tasks: prev.tasks.map((task, i) => i === index ? { ...task, ...updates } : task)
    }));
  };

  const addPipPackage = () => {
    setFormData(prev => ({
      ...prev,
      global_pip_packages: [...prev.global_pip_packages, { name: '', version: '' }]
    }));
  };

  const removePipPackage = (index: number) => {
    setFormData(prev => ({
      ...prev,
      global_pip_packages: prev.global_pip_packages.filter((_, i) => i !== index)
    }));
  };

  const updatePipPackage = (index: number, updates: Partial<PipPackage>) => {
    setFormData(prev => ({
      ...prev,
      global_pip_packages: prev.global_pip_packages.map((pkg, i) =>
        i === index ? { ...pkg, ...updates } : pkg
      )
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
    setFormData({
      workflow_id: workflow.workflow_id,
      name: workflow.name,
      description: workflow.description,
      global_pip_packages: workflow.global_pip_packages || [],
      tasks: workflow.tasks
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
        workflow: formData
      });
    } else {
      createWorkflowMutation.mutate(formData);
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
      const duration = (taskStatus.end_time_unix - taskStatus.start_time_unix) * 1000; // Convert to ms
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
          onClick={() => setShowCreateForm(true)}
          className="inline-flex items-center px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors shadow-sm"
        >
          <Plus className="h-5 w-5 mr-2" />
          Create Workflow
        </button>
      </div>

      {/* View Workflow Modal */}
      {showViewModal && selectedWorkflow && (
        <div className="fixed inset-0 bg-background/30 backdrop-blur-sm flex items-center justify-center z-[9999] p-4 animate-fade-in">
          <div className="bg-card/80 backdrop-blur-xl rounded-2xl shadow-2xl border-2 border-border/60 w-full max-w-5xl max-h-[90vh] flex flex-col">
            <div className="flex justify-between items-center p-6 border-b-2 border-border/60 bg-gradient-to-r from-primary/5 via-accent/5 to-info/5 backdrop-blur-sm flex-shrink-0">
              <h2 className="text-2xl font-bold bg-gradient-to-r from-foreground via-primary to-accent bg-clip-text text-transparent">View Workflow</h2>
              <button
                onClick={() => setShowViewModal(false)}
                className="p-2 hover:bg-secondary/80 rounded-xl transition-all duration-200 hover:scale-105 text-muted-foreground hover:text-foreground"
              >
                <X className="h-6 w-6" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain">
              <div className="p-6 space-y-8">
                <div className="bg-secondary/30 backdrop-blur-sm border-2 border-border/40 rounded-2xl p-6">
                  <h3 className="text-xl font-bold mb-6 text-card-foreground flex items-center space-x-2">
                    <Package className="h-5 w-5 text-primary" />
                    <span>Workflow Details</span>
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div>
                      <label className="block text-sm font-semibold text-muted-foreground mb-2">Workflow ID</label>
                      <p className="text-base font-medium text-card-foreground bg-input/60 backdrop-blur-sm border border-border/60 rounded-lg px-3 py-2">{selectedWorkflow.workflow_id}</p>
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-muted-foreground mb-2">Name</label>
                      <p className="text-base font-medium text-card-foreground bg-input/60 backdrop-blur-sm border border-border/60 rounded-lg px-3 py-2">{selectedWorkflow.name}</p>
                    </div>
                  </div>
                  <div className="mt-6">
                    <label className="block text-sm font-semibold text-muted-foreground mb-2">Description</label>
                    <p className="text-base text-card-foreground bg-input/60 backdrop-blur-sm border border-border/60 rounded-lg px-3 py-2 min-h-[2.5rem] flex items-center">{selectedWorkflow.description}</p>
                  </div>
                </div>

                {selectedWorkflow.global_pip_packages && selectedWorkflow.global_pip_packages.length > 0 && (
                  <div className="bg-success/10 backdrop-blur-sm border-2 border-success/30 rounded-2xl p-6">
                    <h3 className="text-xl font-bold mb-6 text-card-foreground flex items-center space-x-2">
                      <Package className="h-5 w-5 text-success" />
                      <span>Global Pip Packages</span>
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {selectedWorkflow.global_pip_packages.map((pkg, index) => (
                        <div key={index} className="flex items-center space-x-3 bg-secondary/40 backdrop-blur-sm border border-border/40 rounded-lg px-3 py-2">
                          <span className="text-sm font-semibold text-card-foreground">{pkg.name}</span>
                          {pkg.version && (
                            <span className="text-xs text-muted-foreground bg-muted/60 backdrop-blur-sm px-2 py-1 rounded-full">
                              v{pkg.version}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <h3 className="text-lg font-semibold mb-4 text-card-foreground">Tasks ({selectedWorkflow.tasks.length})</h3>
                  <div className="space-y-6">
                    {selectedWorkflow.tasks.map((task, index) => (
                      <div key={index} className="border-2 border-border/60 rounded-2xl p-6 bg-secondary/30 backdrop-blur-sm">
                        <div className="flex justify-between items-start mb-4">
                          <div className="flex-1">
                            <div className="flex items-center space-x-3 mb-2">
                              <h4 className="font-bold text-lg text-card-foreground">{task.task_id}</h4>
                              <span className="px-3 py-1 bg-gradient-to-r from-primary/20 to-primary/10 text-primary border border-primary/30 rounded-full text-xs font-semibold">
                                {task.type}
                              </span>
                            </div>
                            <p className="text-sm text-muted-foreground font-medium">{task.function_name}</p>
                          </div>
                        </div>

                        {task.python_code && (
                          <div className="mt-4">
                            <div className="flex items-center space-x-2 mb-3">
                              <Code className="h-4 w-4 text-accent" />
                              <label className="text-sm font-semibold text-muted-foreground">Python Code</label>
                            </div>
                            <div className="border-2 border-border/40 rounded-xl max-h-96 overflow-y-auto">
                              <SyntaxHighlighter
                                language="python"
                                style={oneDark}
                                customStyle={{
                                  backgroundColor: 'hsl(var(--card) / 0.8)',
                                  padding: '16px',
                                  margin: '0',
                                  borderRadius: '0',
                                  fontSize: '14px',
                                  lineHeight: '1.6',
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
                          <div className="mt-4">
                            <div className="flex items-center space-x-2 mb-3">
                              <GitBranch className="h-4 w-4 text-info" />
                              <label className="text-sm font-semibold text-muted-foreground">Data Dependencies</label>
                            </div>
                            <div className="space-y-2">
                              {Object.entries(task.data_dependencies).map(([key, sourceTaskId]) => (
                                <div key={key} className="flex items-center justify-between bg-info/10 backdrop-blur-sm border border-info/30 rounded-lg px-3 py-2">
                                  <div className="flex items-center space-x-3">
                                    <span className="text-sm font-medium text-card-foreground">{key}</span>
                                    <span className="text-muted-foreground">←</span>
                                    <span className="text-sm text-info font-medium">{sourceTaskId}</span>
                                  </div>
                                  <span className="text-xs text-muted-foreground bg-muted/60 backdrop-blur-sm px-2 py-1 rounded-full">
                                    dependency
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Next Tasks */}
                        {task.next_tasks && task.next_tasks.length > 0 && (
                          <div className="mt-4">
                            <div className="flex items-center space-x-2 mb-3">
                              <GitBranch className="h-4 w-4 text-warning" />
                              <label className="text-sm font-semibold text-muted-foreground">Next Tasks</label>
                            </div>
                            <div className="space-y-2">
                              {task.next_tasks.map((nextTaskId, index) => (
                                <div key={index} className="flex items-center justify-between bg-warning/10 backdrop-blur-sm border border-warning/30 rounded-lg px-3 py-2">
                                  <div className="flex items-center space-x-3">
                                    <span className="text-sm font-medium text-card-foreground">{task.task_id}</span>
                                    <span className="text-muted-foreground">→</span>
                                    <span className="text-sm text-warning font-medium">{nextTaskId}</span>
                                  </div>
                                  <span className="text-xs text-muted-foreground bg-muted/60 backdrop-blur-sm px-2 py-1 rounded-full">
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
        <div className="fixed inset-0 bg-background/30 backdrop-blur-sm flex items-center justify-center z-[9999] p-4 animate-fade-in">
          <div className="bg-card/80 backdrop-blur-xl rounded-2xl shadow-2xl border-2 border-border/60 w-full max-w-md">
            <div className="p-6">
              <h3 className="text-lg font-medium text-card-foreground mb-4">Delete Workflow</h3>
              <p className="text-sm text-muted-foreground mb-6">
                Are you sure you want to delete this workflow? This action cannot be undone.
              </p>
              <div className="flex justify-end space-x-3">
                <button
                  onClick={() => setShowDeleteConfirm(null)}
                  className="px-4 py-2 border border-border text-muted-foreground rounded-lg hover:bg-secondary/60 backdrop-blur-sm transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={confirmDelete}
                  disabled={deleteWorkflowMutation.isLoading}
                  className="px-4 py-2 bg-destructive/90 backdrop-blur-sm text-destructive-foreground rounded-lg hover:bg-destructive disabled:opacity-50 transition-colors"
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
        <div className="fixed inset-0 bg-background/30 backdrop-blur-sm flex items-center justify-center z-[9999] p-4 animate-fade-in">
          <div className="bg-card/80 backdrop-blur-xl rounded-2xl shadow-2xl border-2 border-border/60 w-full max-w-6xl h-[90vh] flex flex-col">
            {/* Modal Header */}
            <div className="flex justify-between items-center p-6 border-b-2 border-border/60 bg-gradient-to-r from-primary/5 via-accent/5 to-info/5 backdrop-blur-sm">
              <h2 className="text-2xl font-bold bg-gradient-to-r from-foreground via-primary to-accent bg-clip-text text-transparent">
                {editingWorkflow ? 'Edit Workflow' : 'Create New Workflow'}
              </h2>
              <button
                onClick={() => {
                  setShowCreateForm(false);
                  setEditingWorkflow(null);
                  setFormData(initialFormData);
                }}
                className="p-2 hover:bg-secondary/80 rounded-xl transition-all duration-200 hover:scale-105 text-muted-foreground hover:text-foreground"
              >
                <X className="h-6 w-6" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex-1 flex flex-col">
              {/* Form Content */}
              <div className="flex-1 overflow-hidden flex">
                {/* Left Panel - Workflow Details */}
                <div className="w-1/3 border-r-2 border-border/60 p-6 overflow-y-auto bg-secondary/30 backdrop-blur-sm">
                  <h3 className="text-lg font-semibold mb-4 text-card-foreground">Workflow Details</h3>

                  <div className="space-y-4">
                    <div>
                      <label className="block text-sm font-medium mb-2 text-muted-foreground">Workflow ID</label>
                      <input
                        type="text"
                        value={formData.workflow_id}
                        onChange={(e) => setFormData(prev => ({ ...prev, workflow_id: e.target.value }))}
                        className="w-full px-3 py-2 bg-input border border-border rounded-lg focus:ring-2 focus:ring-ring focus:border-ring text-foreground placeholder:text-muted-foreground transition-colors"
                        placeholder="my_workflow_id"
                        disabled={!!editingWorkflow}
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium mb-2 text-muted-foreground">Name</label>
                      <input
                        type="text"
                        value={formData.name}
                        onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                        className="w-full px-3 py-2 bg-input border border-border rounded-lg focus:ring-2 focus:ring-ring focus:border-ring text-foreground placeholder:text-muted-foreground transition-colors"
                        placeholder="My Workflow"
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium mb-2 text-muted-foreground">Description</label>
                      <textarea
                        value={formData.description}
                        onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
                        className="w-full px-3 py-2 bg-input border border-border rounded-lg focus:ring-2 focus:ring-ring focus:border-ring text-foreground placeholder:text-muted-foreground transition-colors"
                        rows={3}
                        placeholder="Describe your workflow..."
                      />
                    </div>

                    {/* Pip Packages */}
                    <div>
                      <div className="flex justify-between items-center mb-2">
                        <label className="block text-sm font-medium text-muted-foreground">Global Pip Packages</label>
                        <button
                          type="button"
                          onClick={addPipPackage}
                          className="text-primary hover:text-primary/80 text-sm transition-colors"
                        >
                          + Add Package
                        </button>
                      </div>
                      <div className="space-y-2">
                        {formData.global_pip_packages.map((pkg, index) => (
                          <div key={index} className="flex gap-2">
                            <input
                              type="text"
                              value={pkg.name}
                              onChange={(e) => updatePipPackage(index, { name: e.target.value })}
                              className="flex-1 px-2 py-1 bg-input border border-border rounded text-sm text-foreground placeholder:text-muted-foreground"
                              placeholder="package-name"
                            />
                            <input
                              type="text"
                              value={pkg.version || ''}
                              onChange={(e) => updatePipPackage(index, { version: e.target.value })}
                              className="w-20 px-2 py-1 bg-input border border-border rounded text-sm text-foreground placeholder:text-muted-foreground"
                              placeholder="1.0.0"
                            />
                            <button
                              type="button"
                              onClick={() => removePipPackage(index)}
                              className="p-1 text-destructive hover:text-destructive/80 transition-colors"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Tasks List */}
                    <div>
                      <div className="flex justify-between items-center mb-2">
                        <label className="block text-sm font-medium text-muted-foreground">Tasks</label>
                        <button
                          type="button"
                          onClick={addTask}
                          className="text-primary hover:text-primary/80 text-sm transition-colors"
                        >
                          + Add Task
                        </button>
                      </div>
                      <div className="space-y-2">
                        {formData.tasks.map((task, index) => (
                          <div
                            key={index}
                            className={cn(
                              "p-3 border rounded-lg cursor-pointer transition-all duration-200",
                              currentTaskIndex === index
                                ? "border-primary bg-primary/10"
                                : "border-border hover:border-border/60 hover:bg-secondary/30"
                            )}
                            onClick={() => setCurrentTaskIndex(index)}
                          >
                            <div className="flex justify-between items-center">
                              <div>
                                <div className="font-medium text-sm text-card-foreground">{task.task_id || 'Untitled Task'}</div>
                                <div className="text-xs text-muted-foreground">{task.function_name}</div>
                              </div>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  removeTask(index);
                                }}
                                className="p-1 text-destructive hover:text-destructive/80 transition-colors"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Panel - Task Editor */}
                <div className="flex-1 flex flex-col">
                  {currentTask && (
                    <>
                      {/* Task Details */}
                      <div className="p-6 border-b-2 border-border/60 bg-secondary/20 backdrop-blur-sm">
                        <h3 className="text-lg font-semibold mb-4 text-card-foreground">Task Configuration</h3>
                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <label className="block text-sm font-medium mb-2 text-muted-foreground">Task ID</label>
                            <input
                              type="text"
                              value={currentTask.task_id}
                              onChange={(e) => updateTask(currentTaskIndex, { task_id: e.target.value })}
                              className="w-full px-3 py-2 bg-input border border-border rounded-lg focus:ring-2 focus:ring-ring focus:border-ring text-foreground placeholder:text-muted-foreground transition-colors"
                              placeholder="task_id"
                            />
                          </div>
                          <div>
                            <label className="block text-sm font-medium mb-2 text-muted-foreground">Function Name</label>
                            <input
                              type="text"
                              value={currentTask.function_name}
                              onChange={(e) => updateTask(currentTaskIndex, { function_name: e.target.value })}
                              className="w-full px-3 py-2 bg-input border border-border rounded-lg focus:ring-2 focus:ring-ring focus:border-ring text-foreground placeholder:text-muted-foreground transition-colors"
                              placeholder="my_function"
                            />
                          </div>
                        </div>

                        {/* Data Dependencies */}
                        <div className="mt-6">
                          <div className="flex justify-between items-center mb-3">
                            <label className="block text-sm font-medium text-muted-foreground">Data Dependencies</label>
                            <button
                              type="button"
                              onClick={addDataDependency}
                              className="text-primary hover:text-primary/80 text-sm transition-colors flex items-center space-x-1"
                            >
                              <Plus className="h-4 w-4" />
                              <span>Add Dependency</span>
                            </button>
                          </div>
                          <div className="space-y-3">
                            {currentTask.data_dependencies && Object.entries(currentTask.data_dependencies).map(([key, value]) => (
                              <div key={key} className="flex gap-3 items-center bg-secondary/40 backdrop-blur-sm border border-border/40 rounded-lg p-3">
                                <div className="flex-1">
                                  <input
                                    type="text"
                                    value={key}
                                    onChange={(e) => updateDataDependency(key, e.target.value, value)}
                                    className="w-full px-3 py-2 bg-input border border-border rounded-lg focus:ring-2 focus:ring-ring focus:border-ring text-foreground placeholder:text-muted-foreground transition-colors text-sm"
                                    placeholder="Variable name (e.g., fetch_data_output)"
                                  />
                                  <p className="text-xs text-muted-foreground mt-1">Variable name in this task</p>
                                </div>
                                <div className="text-muted-foreground flex items-center">
                                  <span className="text-sm">←</span>
                                </div>
                                <div className="flex-1">
                                  <select
                                    value={value}
                                    onChange={(e) => updateDataDependency(key, key, e.target.value)}
                                    className="w-full px-3 py-2 bg-input border border-border rounded-lg focus:ring-2 focus:ring-ring focus:border-ring text-foreground transition-colors text-sm"
                                  >
                                    <option value="">Select source task</option>
                                    {formData.tasks
                                      .filter(task => task.task_id !== currentTask.task_id && task.task_id.trim() !== '')
                                      .map(task => (
                                        <option key={task.task_id} value={task.task_id}>
                                          {task.task_id} ({task.function_name || 'No function name'})
                                        </option>
                                      ))
                                    }
                                  </select>
                                  <p className="text-xs text-muted-foreground mt-1">Source task output</p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => removeDataDependency(key)}
                                  className="p-2 text-destructive hover:text-destructive/80 hover:bg-destructive/10 rounded-lg transition-colors"
                                  title="Remove dependency"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>
                            ))}
                            {(!currentTask.data_dependencies || Object.keys(currentTask.data_dependencies).length === 0) && (
                              <div className="text-center py-8 text-muted-foreground">
                                <GitBranch className="h-8 w-8 mx-auto mb-2 opacity-50" />
                                <p className="text-sm">No data dependencies</p>
                                <p className="text-xs">Add dependencies to use outputs from other tasks</p>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Next Tasks */}
                        <div className="mt-6">
                          <div className="flex justify-between items-center mb-3">
                            <label className="block text-sm font-medium text-muted-foreground">Next Tasks</label>
                            <button
                              type="button"
                              onClick={addNextTask}
                              className="text-primary hover:text-primary/80 text-sm transition-colors flex items-center space-x-1"
                            >
                              <Plus className="h-4 w-4" />
                              <span>Add Next Task</span>
                            </button>
                          </div>
                          <div className="space-y-3">
                            {currentTask.next_tasks && currentTask.next_tasks.map((nextTaskId, index) => (
                              <div key={index} className="flex gap-3 items-center bg-secondary/40 backdrop-blur-sm border border-border/40 rounded-lg p-3">
                                <div className="flex-1">
                                  <select
                                    value={nextTaskId}
                                    onChange={(e) => updateNextTask(index, e.target.value)}
                                    className="w-full px-3 py-2 bg-input border border-border rounded-lg focus:ring-2 focus:ring-ring focus:border-ring text-foreground transition-colors text-sm"
                                  >
                                    <option value="">Select next task</option>
                                    {formData.tasks
                                      .filter(task => task.task_id !== currentTask.task_id && task.task_id.trim() !== '')
                                      .map(task => (
                                        <option key={task.task_id} value={task.task_id}>
                                          {task.task_id} ({task.function_name || 'No function name'})
                                        </option>
                                      ))
                                    }
                                  </select>
                                  <p className="text-xs text-muted-foreground mt-1">Task to run after this one completes</p>
                                </div>
                                <div className="text-muted-foreground flex items-center">
                                  <span className="text-sm">→</span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => removeNextTask(index)}
                                  className="p-2 text-destructive hover:text-destructive/80 hover:bg-destructive/10 rounded-lg transition-colors"
                                  title="Remove next task"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>
                            ))}
                            {(!currentTask.next_tasks || currentTask.next_tasks.length === 0) && (
                              <div className="text-center py-8 text-muted-foreground">
                                <GitBranch className="h-8 w-8 mx-auto mb-2 opacity-50" />
                                <p className="text-sm">No next tasks</p>
                                <p className="text-xs">Add tasks to run after this one completes</p>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Code Editor */}
                      <div className="flex-1 p-6">
                        <label className="block text-sm font-medium mb-2 text-muted-foreground">Python Code</label>
                        <div className="border border-border rounded-lg overflow-hidden h-[400px] bg-muted">
                          <Editor
                            height="100%"
                            defaultLanguage="python"
                            value={currentTask.python_code}
                            onChange={(value) => updateTask(currentTaskIndex, { python_code: value || '' })}
                            theme="vs-dark"
                            options={{
                              minimap: { enabled: false },
                              scrollBeyondLastLine: false,
                              fontSize: 14,
                              lineNumbers: 'on',
                              wordWrap: 'on',
                              automaticLayout: true,
                              fontFamily: 'JetBrains Mono, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
                            }}
                          />
                        </div>
                      </div>
                    </>
                  )}

                  {formData.tasks.length === 0 && (
                    <div className="flex-1 flex items-center justify-center text-muted-foreground">
                      <div className="text-center">
                        <Code className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
                        <p>Add a task to start coding</p>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Modal Footer */}
              <div className="flex justify-end gap-3 p-6 border-t-2 border-border/60 bg-secondary/30 backdrop-blur-sm">
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateForm(false);
                    setEditingWorkflow(null);
                    setFormData(initialFormData);
                  }}
                  className="px-4 py-2 border border-border text-muted-foreground rounded-lg hover:bg-secondary/60 backdrop-blur-sm transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createWorkflowMutation.isLoading || updateWorkflowMutation.isLoading}
                  className="inline-flex items-center px-4 py-2 bg-primary/90 backdrop-blur-sm text-primary-foreground rounded-lg hover:bg-primary disabled:opacity-50 transition-colors shadow-sm"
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
        <div className="fixed inset-0 bg-background/30 backdrop-blur-sm flex items-center justify-center z-[9999] p-4 animate-fade-in">
          <div className="bg-card/80 backdrop-blur-xl rounded-2xl shadow-2xl border-2 border-border/60 w-full max-w-6xl max-h-[90vh] flex flex-col">
            <div className="flex justify-between items-center p-6 border-b-2 border-border/60 bg-gradient-to-r from-primary/5 via-accent/5 to-info/5 backdrop-blur-sm flex-shrink-0">
              <div className="flex items-center space-x-3">
                {getStatusIcon(executionResult.status)}
                <h2 className="text-2xl font-bold bg-gradient-to-r from-foreground via-primary to-accent bg-clip-text text-transparent">
                  Workflow Execution Results
                </h2>
              </div>
              <button
                onClick={() => setShowResultsModal(false)}
                className="p-2 hover:bg-secondary/80 rounded-xl transition-all duration-200 hover:scale-105 text-muted-foreground hover:text-foreground"
              >
                <X className="h-6 w-6" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain">
              <div className="p-6 space-y-6">
                {/* Execution Summary */}
                <div className="bg-secondary/30 backdrop-blur-sm border-2 border-border/40 rounded-2xl p-6">
                  <h3 className="text-xl font-bold mb-6 text-card-foreground flex items-center space-x-2">
                    <Package className="h-5 w-5 text-primary" />
                    <span>Execution Summary</span>
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    <div className="space-y-2">
                      <label className="block text-sm font-semibold text-muted-foreground">Execution ID</label>
                      <div className="flex items-center space-x-2">
                        <p className="text-sm font-mono text-card-foreground bg-input/60 backdrop-blur-sm border border-border/60 rounded-lg px-3 py-2 flex-1">
                          {executionResult.instance_id}
                        </p>
                        <button
                          onClick={() => copyToClipboard(executionResult.instance_id)}
                          className="p-2 hover:bg-secondary/80 rounded-lg transition-colors text-muted-foreground hover:text-foreground"
                          title="Copy execution ID"
                        >
                          <Copy className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                    <div className="space-y-2">
                      <label className="block text-sm font-semibold text-muted-foreground">Workflow ID</label>
                      <p className="text-sm font-mono text-card-foreground bg-input/60 backdrop-blur-sm border border-border/60 rounded-lg px-3 py-2">
                        {executionResult.workflow_id}
                      </p>
                    </div>
                    <div className="space-y-2">
                      <label className="block text-sm font-semibold text-muted-foreground">Status</label>
                      <span className={cn(
                        "inline-flex items-center space-x-2 px-3 py-2 rounded-lg text-sm font-semibold border",
                        getStatusColor(executionResult.status)
                      )}>
                        {getStatusIcon(executionResult.status)}
                        <span className="capitalize">{executionResult.status}</span>
                      </span>
                    </div>
                    {executionResult.execution_time_seconds !== undefined && (
                      <div className="space-y-2">
                        <label className="block text-sm font-semibold text-muted-foreground">Duration</label>
                        <p className="text-sm text-card-foreground bg-input/60 backdrop-blur-sm border border-border/60 rounded-lg px-3 py-2">
                          {formatDuration(executionResult.execution_time_seconds)}
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Error Message (if any) */}
                {executionResult.error_message && (
                  <div className="bg-destructive/10 backdrop-blur-sm border-2 border-destructive/30 rounded-2xl p-6">
                    <h3 className="text-xl font-bold mb-4 text-destructive flex items-center space-x-2">
                      <AlertCircle className="h-5 w-5" />
                      <span>Execution Error</span>
                    </h3>
                    <div className="bg-destructive/5 border border-destructive/20 rounded-xl p-4">
                      <pre className="text-sm text-destructive font-mono whitespace-pre-wrap">
                        {executionResult.error_message}
                      </pre>
                    </div>
                  </div>
                )}

                {/* Task Results */}
                {executionResult.task_statuses && Object.keys(executionResult.task_statuses).length > 0 && (
                  <div className="space-y-4">
                    <h3 className="text-xl font-bold text-card-foreground flex items-center space-x-2">
                      <Code className="h-5 w-5 text-accent" />
                      <span>Task Results ({Object.keys(executionResult.task_statuses).length})</span>
                    </h3>
                    <div className="space-y-4">
                      {Object.entries(executionResult.task_statuses).map(([taskId, taskStatus]) => (
                        <div key={taskId} className="border-2 border-border/60 rounded-2xl p-6 bg-secondary/30 backdrop-blur-sm">
                          <div className="flex justify-between items-start mb-4">
                            <div className="flex items-center space-x-3">
                              <h4 className="font-bold text-lg text-card-foreground">{taskId}</h4>
                              <span className={cn(
                                "inline-flex items-center space-x-1 px-2 py-1 rounded-full text-xs font-semibold border",
                                getStatusColor(taskStatus.status)
                              )}>
                                {getStatusIcon(taskStatus.status)}
                                <span className="capitalize">{taskStatus.status}</span>
                              </span>
                              {taskStatus.start_time_unix && taskStatus.end_time_unix && (
                                <span className="text-xs text-muted-foreground bg-muted/60 px-2 py-1 rounded-full">
                                  {getExecutionTime(taskStatus)}
                                </span>
                              )}
                            </div>
                          </div>

                          {taskStatus.message && taskStatus.status.toLowerCase().includes('fail') && (
                            <div className="mb-4 bg-destructive/10 border border-destructive/30 rounded-xl p-4">
                              <h5 className="text-sm font-semibold text-destructive mb-2">Error:</h5>
                              <pre className="text-sm text-destructive font-mono whitespace-pre-wrap">
                                {taskStatus.message}
                              </pre>
                            </div>
                          )}

                          {/* Task outputs from task_outputs object */}
                          {executionResult.task_outputs[taskId] !== undefined && (
                            <div>
                              <div className="flex items-center justify-between mb-3">
                                <h5 className="text-sm font-semibold text-muted-foreground">Output:</h5>
                                <button
                                  onClick={() => copyToClipboard(JSON.stringify(executionResult.task_outputs[taskId], null, 2))}
                                  className="p-1 hover:bg-secondary/80 rounded transition-colors text-muted-foreground hover:text-foreground"
                                  title="Copy output"
                                >
                                  <Copy className="h-4 w-4" />
                                </button>
                              </div>
                              <div className="border-2 border-border/40 rounded-xl max-h-96 overflow-y-auto">
                                <SyntaxHighlighter
                                  language="json"
                                  style={oneDark}
                                  customStyle={{
                                    backgroundColor: 'hsl(var(--card) / 0.8)',
                                    padding: '16px',
                                    margin: '0',
                                    borderRadius: '0',
                                    fontSize: '14px',
                                    lineHeight: '1.6',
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

                          {/* Task status outputs */}
                          {taskStatus.outputs && Object.keys(taskStatus.outputs).length > 0 && (
                            <div className="mt-4">
                              <div className="flex items-center justify-between mb-3">
                                <h5 className="text-sm font-semibold text-muted-foreground">Task Status Outputs:</h5>
                                <button
                                  onClick={() => copyToClipboard(JSON.stringify(taskStatus.outputs, null, 2))}
                                  className="p-1 hover:bg-secondary/80 rounded transition-colors text-muted-foreground hover:text-foreground"
                                  title="Copy status outputs"
                                >
                                  <Copy className="h-4 w-4" />
                                </button>
                              </div>
                              <div className="border-2 border-border/40 rounded-xl max-h-64 overflow-y-auto">
                                <SyntaxHighlighter
                                  language="json"
                                  style={oneDark}
                                  customStyle={{
                                    backgroundColor: 'hsl(var(--card) / 0.8)',
                                    padding: '16px',
                                    margin: '0',
                                    borderRadius: '0',
                                    fontSize: '12px',
                                    lineHeight: '1.5',
                                    fontFamily: 'JetBrains Mono, Monaco, Consolas, monospace',
                                  }}
                                  wrapLongLines={true}
                                  showLineNumbers={false}
                                >
                                  {JSON.stringify(taskStatus.outputs, null, 2)}
                                </SyntaxHighlighter>
                              </div>
                            </div>
                          )}

                          {/* Task message (if not an error) */}
                          {taskStatus.message && !taskStatus.status.toLowerCase().includes('fail') && (
                            <div className="mt-4 bg-info/10 border border-info/30 rounded-xl p-4">
                              <h5 className="text-sm font-semibold text-info mb-2">Message:</h5>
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

                {/* Overall Outputs */}
                {executionResult.task_outputs && Object.keys(executionResult.task_outputs).length > 0 && (
                  <div className="bg-success/10 backdrop-blur-sm border-2 border-success/30 rounded-2xl p-6">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="text-xl font-bold text-success flex items-center space-x-2">
                        <CheckCircle className="h-5 w-5" />
                        <span>Workflow Outputs</span>
                      </h3>
                      <button
                        onClick={() => copyToClipboard(JSON.stringify(executionResult.task_outputs, null, 2))}
                        className="p-2 hover:bg-secondary/80 rounded-lg transition-colors text-muted-foreground hover:text-foreground"
                        title="Copy all outputs"
                      >
                        <Copy className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="border-2 border-success/20 rounded-xl max-h-96 overflow-y-auto">
                      <SyntaxHighlighter
                        language="json"
                        style={oneDark}
                        customStyle={{
                          backgroundColor: 'hsl(var(--card) / 0.8)',
                          padding: '16px',
                          margin: '0',
                          borderRadius: '0',
                          fontSize: '14px',
                          lineHeight: '1.6',
                          fontFamily: 'JetBrains Mono, Monaco, Consolas, monospace',
                        }}
                        wrapLongLines={true}
                        showLineNumbers={false}
                      >
                        {JSON.stringify(executionResult.task_outputs, null, 2)}
                      </SyntaxHighlighter>
                    </div>
                  </div>
                )}

                {/* Historical Log */}
                {executionResult.historical_log && (
                  <div className="bg-muted/20 backdrop-blur-sm border-2 border-border/40 rounded-2xl p-6">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="text-xl font-bold text-card-foreground flex items-center space-x-2">
                        <Code className="h-5 w-5 text-accent" />
                        <span>Execution Log</span>
                      </h3>
                      <button
                        onClick={() => copyToClipboard(executionResult.historical_log)}
                        className="p-2 hover:bg-secondary/80 rounded-lg transition-colors text-muted-foreground hover:text-foreground"
                        title="Copy execution log"
                      >
                        <Copy className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="border border-border/40 rounded-xl max-h-64 overflow-y-auto bg-black/20">
                      <pre className="text-sm text-card-foreground font-mono p-4 whitespace-pre-wrap">
                        {executionResult.historical_log}
                      </pre>
                    </div>
                  </div>
                )}

                {/* Raw Response (for debugging) */}
                <div className="bg-muted/20 backdrop-blur-sm border-2 border-border/40 rounded-2xl p-6">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-lg font-bold text-muted-foreground">Raw Response</h3>
                    <button
                      onClick={() => copyToClipboard(JSON.stringify(executionResult, null, 2))}
                      className="p-2 hover:bg-secondary/80 rounded-lg transition-colors text-muted-foreground hover:text-foreground"
                      title="Copy raw response"
                    >
                      <Copy className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="border border-border/40 rounded-xl max-h-64 overflow-y-auto">
                    <SyntaxHighlighter
                      language="json"
                      style={oneDark}
                      customStyle={{
                        backgroundColor: 'hsl(var(--muted) / 0.3)',
                        padding: '16px',
                        margin: '0',
                        borderRadius: '0',
                        fontSize: '12px',
                        lineHeight: '1.5',
                        fontFamily: 'JetBrains Mono, Monaco, Consolas, monospace',
                      }}
                      wrapLongLines={true}
                      showLineNumbers={false}
                    >
                      {JSON.stringify(executionResult, null, 2)}
                    </SyntaxHighlighter>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-3 p-6 border-t-2 border-border/60 bg-secondary/30 backdrop-blur-sm">
              <button
                onClick={() => setShowResultsModal(false)}
                className="px-4 py-2 bg-primary/90 backdrop-blur-sm text-primary-foreground rounded-lg hover:bg-primary transition-colors shadow-sm"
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
                        {workflow.tasks.length} tasks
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
                      onClick={() => handleEditWorkflow(workflow)}
                      className="p-2 text-muted-foreground hover:text-warning hover:bg-warning/10 rounded-lg transition-all duration-200"
                      title="Edit workflow"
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
