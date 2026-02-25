import { useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from 'react-query';
import { toast } from 'react-hot-toast';

import { WorkflowCanvas } from '@/components/workflow';
import { ExecutionResultModal } from '@/components/workflow/ExecutionResultModal';
import apiClient from '@/lib/api';
import type { WorkflowDefinition, ExecuteWorkflowResponse } from '@/types/api';

const newWorkflowTemplate: WorkflowDefinition = {
  workflow_id: '',
  name: 'New Workflow',
  description: 'Describe your workflow',
  nodes: [],
};

export default function WorkflowCanvasPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const workflowId = searchParams.get('id');

  // Prefill with default values for new workflows
  const [workflowMeta, setWorkflowMeta] = useState(() => ({
    workflow_id: workflowId || `workflow_${Date.now()}`,
    name: workflowId ? '' : 'New Workflow',
    description: '',
  }));

  const [executionResult, setExecutionResult] = useState<ExecuteWorkflowResponse | null>(null);
  const [showResultModal, setShowResultModal] = useState(false);

  // Fetch node types
  const { data: nodeTypesData } = useQuery(
    'nodeTypes',
    () => apiClient.getNodeTypes()
  );

  // Fetch existing workflow if editing
  const { data: existingWorkflow, isLoading: fetchLoading } = useQuery(
    ['workflow', workflowId],
    () => apiClient.getWorkflow(workflowId!),
    {
      enabled: !!workflowId,
      onSuccess: (data) => {
        setWorkflowMeta({
          workflow_id: data.workflow_id,
          name: data.name,
          description: data.description,
        });
      },
    }
  );

  const createMutation = useMutation(
    (workflow: WorkflowDefinition) => apiClient.createWorkflow(workflow),
    {
      onSuccess: (data) => {
        toast.success(`Workflow "${data.workflow_id}" created!`);
        queryClient.invalidateQueries('workflows');
        navigate(`/canvas?id=${data.workflow_id}`);
      },
      onError: (error: any) => {
        toast.error(error.response?.data?.message || 'Failed to create workflow');
      },
    }
  );

  const updateMutation = useMutation(
    ({ id, workflow }: { id: string; workflow: WorkflowDefinition }) =>
      apiClient.updateWorkflow(id, workflow),
    {
      onSuccess: () => {
        toast.success('Workflow saved!');
        queryClient.invalidateQueries('workflows');
      },
      onError: (error: any) => {
        toast.error(error.response?.data?.message || 'Failed to save workflow');
      },
    }
  );

  const runMutation = useMutation(
    (id: string) => apiClient.triggerWorkflow(id),
    {
      onSuccess: (data) => {
        toast.success(`Workflow executed! Status: ${data.status}`);
        setExecutionResult(data);
        setShowResultModal(true);
        // Refresh the runs list in the drawer
        queryClient.invalidateQueries(['canvasRuns', workflowId]);
      },
      onError: (error: any) => {
        toast.error(error.response?.data?.message || 'Failed to run workflow');
      },
    }
  );

  const handleSave = (workflow: WorkflowDefinition) => {
    const fullWorkflow = {
      ...workflow,
      workflow_id: workflowMeta.workflow_id || workflow.workflow_id,
      name: workflowMeta.name,
      description: workflowMeta.description,
    };

    if (workflowId) {
      updateMutation.mutate({ id: workflowId, workflow: fullWorkflow });
    } else {
      if (!fullWorkflow.workflow_id) {
        toast.error('Please enter a Workflow ID');
        return;
      }
      createMutation.mutate(fullWorkflow);
    }
  };

  const handleRun = (id: string) => {
    runMutation.mutate(id);
  };

  const isLoading = fetchLoading || createMutation.isLoading || updateMutation.isLoading || runMutation.isLoading;

  const currentWorkflow: WorkflowDefinition = existingWorkflow || {
    ...newWorkflowTemplate,
    ...workflowMeta,
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#161616]">
      {/* Canvas */}
      <main className="flex-1 relative overflow-hidden">
        {fetchLoading ? (
          <div className="flex items-center justify-center h-full">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
          </div>
        ) : (
          <WorkflowCanvas
            workflow={currentWorkflow}
            nodeTypes={nodeTypesData?.node_types || []}
            onSave={handleSave}
            onRun={handleRun}
            isLoading={isLoading}
            workflowMeta={workflowMeta}
            setWorkflowMeta={setWorkflowMeta}
            onBack={() => navigate('/workflows')}
            lastExecutionResult={executionResult}
            onViewRun={(run) => {
              setExecutionResult(run);
              setShowResultModal(true);
            }}
          />
        )}
      </main>

      {showResultModal && executionResult && (
        <ExecutionResultModal
          result={executionResult}
          onClose={() => setShowResultModal(false)}
        />
      )}
    </div>
  );
}
