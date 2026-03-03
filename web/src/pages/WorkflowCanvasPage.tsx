import { useState, useRef, useCallback, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from 'react-query';
import { toast } from 'react-hot-toast';

import { WorkflowCanvas } from '@/components/workflow';
import { ExecutionResultModal } from '@/components/workflow/ExecutionResultModal';
import { RunWithContextDialog } from '@/components/workflow/RunWithContextDialog';
import apiClient from '@/lib/api';
import type { WorkflowDefinition, ExecuteWorkflowResponse, SSENodeEvent } from '@/types/api';

// Live node status during execution
export interface LiveNodeStatus {
  status: 'pending' | 'running' | 'completed' | 'failed';
  output?: Record<string, any>;
  error?: string;
  timestamp: string;
}

// Execution log entry for the live panel
export interface ExecutionLogEntry {
  nodeId: string;
  status: string;
  timestamp: string;
  message?: string;
}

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

  const [workflowMeta, setWorkflowMeta] = useState(() => ({
    workflow_id: workflowId || `workflow_${Date.now()}`,
    name: workflowId ? '' : 'New Workflow',
    description: '',
  }));

  const [executionResult, setExecutionResult] = useState<ExecuteWorkflowResponse | null>(null);
  const [showResultModal, setShowResultModal] = useState(false);

  // Initial context dialog
  const [showRunDialog, setShowRunDialog] = useState(false);
  const [pendingRunId, setPendingRunId] = useState<string | null>(null);

  // Phase 1.8: Live execution state
  const [liveNodeStatuses, setLiveNodeStatuses] = useState<Record<string, LiveNodeStatus>>({});
  const [executionLog, setExecutionLog] = useState<ExecutionLogEntry[]>([]);
  const [isExecuting, setIsExecuting] = useState(false);
  const [executionStartTime, setExecutionStartTime] = useState<number | null>(null);
  const [currentInstanceId, setCurrentInstanceId] = useState<string | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);

  // Cleanup SSE on unmount
  useEffect(() => {
    return () => {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
      }
    };
  }, []);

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

  // Phase 1.8: Async trigger + SSE streaming
  // Opens the initial context dialog first; actual execution happens in handleConfirmRun
  const handleRun = useCallback((id: string) => {
    setPendingRunId(id);
    setShowRunDialog(true);
  }, []);

  const handleConfirmRun = useCallback(async (initialContext: Record<string, any>) => {
    const id = pendingRunId;
    if (!id) return;
    setShowRunDialog(false);
    setPendingRunId(null);
    try {
      // Reset state for new execution
      setLiveNodeStatuses({});
      setExecutionLog([]);
      setIsExecuting(true);
      setExecutionStartTime(Date.now());
      setExecutionResult(null);

      // Close previous SSE connection if any
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
      }

      // Trigger async with initial context
      const asyncResponse = await apiClient.triggerWorkflowAsync(id, initialContext);
      setCurrentInstanceId(asyncResponse.instance_id);
      toast.success('Workflow started!');

      // Open SSE stream
      const eventSource = apiClient.streamExecution(asyncResponse.instance_id);
      eventSourceRef.current = eventSource;

      // Handle node_status events
      eventSource.addEventListener('node_status', (e: MessageEvent) => {
        const event: SSENodeEvent = JSON.parse(e.data);

        setLiveNodeStatuses(prev => ({
          ...prev,
          [event.node_id!]: {
            status: event.status.toLowerCase() as any,
            output: event.output,
            error: event.error,
            timestamp: event.timestamp,
          },
        }));

        setExecutionLog(prev => [...prev, {
          nodeId: event.node_id!,
          status: event.status,
          timestamp: event.timestamp,
          message: event.error,
        }]);
      });

      // Handle workflow completion
      eventSource.addEventListener('workflow_complete', (e: MessageEvent) => {
        const event: SSENodeEvent = JSON.parse(e.data);
        eventSource.close();
        eventSourceRef.current = null;
        setIsExecuting(false);

        toast.success('Workflow completed!');

        // Fetch full result for the modal
        apiClient.getInstanceStatus(event.instance_id).then((status) => {
          const result: ExecuteWorkflowResponse = {
            instance_id: event.instance_id,
            workflow_id: event.workflow_id || id,
            success: true,
            status: 'COMPLETED',
            node_outputs: {},
            node_statuses: status.task_statuses || {},
            execution_time_ms: event.duration_ms ?? (Date.now() - (executionStartTime || Date.now())),
          };
          setExecutionResult(result);
          queryClient.invalidateQueries(['canvasRuns', workflowId]);
        });
      });

      // Handle workflow failure
      eventSource.addEventListener('workflow_failed', (e: MessageEvent) => {
        const event: SSENodeEvent = JSON.parse(e.data);
        eventSource.close();
        eventSourceRef.current = null;
        setIsExecuting(false);

        toast.error(`Workflow failed: ${event.error || 'Unknown error'}`);
        queryClient.invalidateQueries(['canvasRuns', workflowId]);
      });

      // Handle SSE connection errors
      eventSource.onerror = () => {
        eventSource.close();
        eventSourceRef.current = null;
      };

    } catch (error: any) {
      setIsExecuting(false);
      toast.error(error.response?.data?.message || 'Failed to run workflow');
    }
  }, [workflowId, queryClient, executionStartTime, pendingRunId]);

  const isLoading = fetchLoading || createMutation.isLoading || updateMutation.isLoading;

  const currentWorkflow: WorkflowDefinition = existingWorkflow || {
    ...newWorkflowTemplate,
    ...workflowMeta,
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#161616]">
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
            isExecuting={isExecuting}
            liveNodeStatuses={liveNodeStatuses}
            executionLog={executionLog}
            executionStartTime={executionStartTime}
            currentInstanceId={currentInstanceId}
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

      {showRunDialog && (
        <RunWithContextDialog
          onClose={() => { setShowRunDialog(false); setPendingRunId(null); }}
          onRun={handleConfirmRun}
        />
      )}
    </div>
  );
}
