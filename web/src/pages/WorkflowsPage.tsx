import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from 'react-query';
import { Plus, Workflow, Zap, Box, Trash2, Clock, Loader2, History } from 'lucide-react';
import { toast } from 'react-hot-toast';
import apiClient from '@/lib/api';
import type { WorkflowDefinition } from '@/types/api';

export default function WorkflowsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data: workflows, isLoading } = useQuery(
    'workflows',
    () => apiClient.listWorkflows()
  );

  const deleteMutation = useMutation(
    (id: string) => apiClient.deleteWorkflow(id),
    {
      onSuccess: () => {
        toast.success('Workflow deleted');
        queryClient.invalidateQueries('workflows');
      },
      onError: (error: any) => {
        toast.error(error.response?.data?.message || 'Failed to delete workflow');
      },
    }
  );

  const handleDelete = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (confirm('Are you sure you want to delete this workflow?')) {
      deleteMutation.mutate(id);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500 py-12">
      {/* Header */}
      <div className="text-center space-y-4 mb-8">
        <div className="inline-flex items-center justify-center p-4 bg-primary/10 rounded-3xl mb-4 border border-primary/20 shadow-[0_0_40px_theme('colors.primary.DEFAULT/0.2')]">
          <Workflow className="w-10 h-10 text-primary" />
        </div>
        <h1 className="text-4xl sm:text-5xl font-bold bg-clip-text text-transparent bg-gradient-to-br from-foreground to-foreground/70 tracking-tight">
          Workflows
        </h1>
        <p className="text-muted-foreground text-lg max-w-2xl mx-auto">
          Build and manage your orchestration pipelines.
        </p>
      </div>

      {/* Create New Workflow Button */}
      <button
        onClick={() => navigate('/canvas')}
        className="group relative w-full block bg-gradient-to-br from-card to-card/50 backdrop-blur-xl border border-primary/30 rounded-3xl p-8 sm:p-10 hover:border-primary transition-all duration-500 overflow-hidden shadow-lg hover:shadow-2xl hover:shadow-primary/20 text-left"
      >
        <div className="absolute top-0 right-0 w-1/2 h-full bg-gradient-to-l from-primary/10 to-transparent pointer-events-none group-hover:from-primary/20 transition-colors duration-500" />
        <div className="absolute -right-20 -bottom-20 w-80 h-80 bg-primary/10 rounded-full blur-[80px] group-hover:bg-primary/20 transition-colors duration-500 pointer-events-none" />

        <div className="relative z-10 flex flex-col sm:flex-row items-start sm:items-center gap-6">
          <div className="p-5 bg-primary/10 text-primary rounded-3xl border border-primary/30 shadow-[inset_0_1px_1px_rgba(255,255,255,0.1)] group-hover:scale-110 transition-transform duration-500 flex-shrink-0">
            <Plus className="h-8 w-8" />
          </div>
          <div className="flex-1">
            <h3 className="text-xl font-bold text-foreground mb-2 flex items-center gap-3 group-hover:text-primary transition-colors">
              Create New Workflow
              <span className="opacity-0 -translate-x-4 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-300">→</span>
            </h3>
            <p className="text-muted-foreground leading-relaxed max-w-xl">
              Start from scratch with a blank canvas. Add nodes, connect them, and execute your logic.
            </p>
          </div>
        </div>
      </button>

      {/* Existing Workflows */}
      <div className="space-y-4">
        <h2 className="text-xl font-bold text-foreground flex items-center gap-2 px-1">
          <Workflow className="w-5 h-5 text-primary" />
          Your Workflows
        </h2>

        {isLoading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="h-8 w-8 text-primary animate-spin" />
          </div>
        ) : !workflows || workflows.length === 0 ? (
          <div className="text-center py-16 bg-card/30 backdrop-blur-md border border-border/30 rounded-2xl">
            <Workflow className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
            <p className="text-muted-foreground text-lg">No workflows yet</p>
            <p className="text-muted-foreground/70 text-sm mt-1">Create your first workflow to get started.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {workflows.map((wf: WorkflowDefinition) => (
              <button
                key={wf.workflow_id}
                onClick={() => navigate(`/canvas?id=${wf.workflow_id}`)}
                className="group relative text-left bg-card/60 backdrop-blur-lg border border-border/40 rounded-2xl p-6 hover:border-primary/50 hover:shadow-xl hover:shadow-primary/5 transition-all duration-300 overflow-hidden"
              >
                <div className="absolute inset-0 bg-gradient-to-br from-white/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500" />

                <div className="relative z-10">
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <h3 className="text-lg font-semibold text-foreground group-hover:text-primary transition-colors truncate">
                      {wf.name || wf.workflow_id}
                    </h3>
                    <button
                      onClick={(e) => handleDelete(e, wf.workflow_id)}
                      className="p-1.5 rounded-lg text-muted-foreground/50 hover:text-destructive hover:bg-destructive/10 transition-colors flex-shrink-0 opacity-0 group-hover:opacity-100"
                      title="Delete workflow"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate(`/workflows/${wf.workflow_id}/runs`);
                      }}
                      className="p-1.5 rounded-lg text-muted-foreground/50 hover:text-primary hover:bg-primary/10 transition-colors flex-shrink-0 opacity-0 group-hover:opacity-100"
                      title="View Runs"
                    >
                      <History className="w-4 h-4" />
                    </button>
                  </div>

                  {wf.description && (
                    <p className="text-sm text-muted-foreground line-clamp-2 mb-3">
                      {wf.description}
                    </p>
                  )}

                  <div className="flex items-center gap-4 text-xs text-muted-foreground/60">
                    <span className="flex items-center gap-1">
                      <Box className="w-3.5 h-3.5" />
                      {(wf.nodes?.length || 0)} node{(wf.nodes?.length || 0) !== 1 ? 's' : ''}
                    </span>
                    {wf.updated_at && (
                      <span className="flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        {new Date(wf.updated_at).toLocaleDateString()}
                      </span>
                    )}
                    <span className="ml-auto font-mono text-[10px] bg-secondary/50 px-2 py-0.5 rounded">
                      {wf.workflow_id}
                    </span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Template Suggestions */}
      <div className="pt-8 border-t border-border/30">
        <h3 className="text-lg font-semibold text-foreground mb-6 px-2">Quick Start Templates</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="bg-card/30 border border-border/30 rounded-2xl p-6 opacity-60 cursor-not-allowed">
            <div className="flex items-center gap-3 mb-3">
              <Zap className="w-5 h-5 text-amber-500" />
              <h4 className="font-medium text-foreground">Data Processing</h4>
            </div>
            <p className="text-sm text-muted-foreground">Extract, transform, and load routine with built-in error handling.</p>
            <div className="mt-4 text-xs font-medium text-muted-foreground bg-secondary/50 inline-block px-2 py-1 rounded">Coming Soon</div>
          </div>
          <div className="bg-card/30 border border-border/30 rounded-2xl p-6 opacity-60 cursor-not-allowed">
            <div className="flex items-center gap-3 mb-3">
              <Box className="w-5 h-5 text-indigo-500" />
              <h4 className="font-medium text-foreground">API Integration</h4>
            </div>
            <p className="text-sm text-muted-foreground">Fetch data from external APIs and sync to a database.</p>
            <div className="mt-4 text-xs font-medium text-muted-foreground bg-secondary/50 inline-block px-2 py-1 rounded">Coming Soon</div>
          </div>
        </div>
      </div>
    </div>
  );
}
