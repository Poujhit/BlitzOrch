import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQueryClient } from 'react-query';
import toast from 'react-hot-toast';
import { X, Save, Archive, RefreshCcw, Box, GitBranch, Loader2 } from 'lucide-react';

import apiClient from '@/lib/api';
import { cn } from '@/lib/utils';
import type {
  CreateLibraryAssetRequest,
  LibraryAssetDetail,
  LibraryAssetStatus,
  LibraryAssetType,
  LibraryNodeTemplatePayload,
  LibraryWorkflowTemplatePayload,
  UpdateLibraryAssetRequest,
} from '@/types/api';

interface AssetFormState {
  mode: 'create' | 'edit';
  assetType: LibraryAssetType;
  name: string;
  description: string;
  status: LibraryAssetStatus;
  nodeType: string;
  functionName: string;
  pythonCode: string;
  configText: string;
  inputSchemaText: string;
  outputSchemaText: string;
  dependenciesText: string;
  resourceTier: string;
  nodeMetadataText: string;
  workflowDefinitionText: string;
  workflowMetadataText: string;
}

function getApiErrorMessage(error: unknown, fallback: string) {
  if (typeof error === 'object' && error !== null) {
    const maybeResponse = (error as { response?: { data?: unknown } }).response;
    const responseData = maybeResponse?.data;
    if (typeof responseData === 'string' && responseData.trim()) {
      return responseData;
    }
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

function stringifyJSON(value: unknown, fallback = '{}') {
  if (value === undefined || value === null) return fallback;
  try { return JSON.stringify(value, null, 2); } catch { return fallback; }
}

function createEmptyForm(assetType: LibraryAssetType): AssetFormState {
  return {
    mode: 'create',
    assetType,
    name: '',
    description: '',
    status: 'active',
    nodeType: assetType === 'node_template' ? 'python' : '',
    functionName: '',
    pythonCode: '',
    configText: '{}',
    inputSchemaText: '{}',
    outputSchemaText: '{}',
    dependenciesText: '',
    resourceTier: 'default',
    nodeMetadataText: '{}',
    workflowDefinitionText: stringifyJSON({
      workflow_id: 'workflow_template',
      name: 'Reusable Workflow',
      description: '',
      nodes: [],
    }),
    workflowMetadataText: '{}',
  };
}

function formFromAsset(asset: LibraryAssetDetail): AssetFormState {
  const nodeTemplate = asset.node_template;
  const workflowTemplate = asset.workflow_template;

  return {
    mode: 'edit',
    assetType: asset.asset_type,
    name: asset.name,
    description: asset.description || '',
    status: asset.status,
    nodeType: nodeTemplate?.node_type || '',
    functionName: nodeTemplate?.function_name || '',
    pythonCode: nodeTemplate?.python_code || '',
    configText: stringifyJSON(nodeTemplate?.config),
    inputSchemaText: stringifyJSON(nodeTemplate?.input_schema),
    outputSchemaText: stringifyJSON(nodeTemplate?.output_schema),
    dependenciesText: (nodeTemplate?.dependencies || []).join('\n'),
    resourceTier: nodeTemplate?.resource_tier || 'default',
    nodeMetadataText: stringifyJSON(nodeTemplate?.metadata),
    workflowDefinitionText: stringifyJSON(workflowTemplate?.definition),
    workflowMetadataText: stringifyJSON(workflowTemplate?.metadata),
  };
}

function parseJSONObject(text: string, label: string): Record<string, unknown> {
  const trimmed = text.trim();
  if (!trimmed) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (error) {
    throw new Error(`${label} must be valid JSON`);
  }
  if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') {
    throw new Error(`${label} must be a JSON object`);
  }
  return parsed as Record<string, unknown>;
}

function buildCreatePayload(form: AssetFormState): CreateLibraryAssetRequest {
  const name = form.name.trim();
  if (!name) throw new Error('Name is required');

  if (form.assetType === 'node_template') {
    const nodeTemplate: LibraryNodeTemplatePayload = {
      node_type: form.nodeType.trim(),
      function_name: form.functionName.trim() || undefined,
      python_code: form.pythonCode,
      config: parseJSONObject(form.configText, 'Config'),
      input_schema: parseJSONObject(form.inputSchemaText, 'Input schema'),
      output_schema: parseJSONObject(form.outputSchemaText, 'Output schema'),
      dependencies: form.dependenciesText.split('\n').map((item) => item.trim()).filter(Boolean),
      resource_tier: form.resourceTier.trim() || undefined,
      metadata: parseJSONObject(form.nodeMetadataText, 'Node metadata'),
    };
    if (!nodeTemplate.node_type) throw new Error('Node type is required');
    return { asset_type: form.assetType, name, description: form.description.trim(), status: form.status, node_template: nodeTemplate };
  }

  const workflowTemplate: LibraryWorkflowTemplatePayload = {
    definition: parseJSONObject(form.workflowDefinitionText, 'Workflow definition'),
    metadata: parseJSONObject(form.workflowMetadataText, 'Workflow metadata'),
  };
  return { asset_type: form.assetType, name, description: form.description.trim(), status: form.status, workflow_template: workflowTemplate };
}

function buildUpdatePayload(form: AssetFormState): UpdateLibraryAssetRequest {
  const createPayload = buildCreatePayload(form);
  return {
    name: createPayload.name,
    description: createPayload.description,
    status: createPayload.status,
    node_template: createPayload.node_template,
    workflow_template: createPayload.workflow_template,
  };
}

interface LibraryAssetDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  assetToEdit: LibraryAssetDetail | null;
  createType: LibraryAssetType | null;
  onSaved: () => void;
}

export function LibraryAssetDrawer({ isOpen, onClose, assetToEdit, createType, onSaved }: LibraryAssetDrawerProps) {
  const queryClient = useQueryClient();
  const [formState, setFormState] = useState<AssetFormState | null>(null);

  useEffect(() => {
    if (assetToEdit) {
      setFormState(formFromAsset(assetToEdit));
    } else if (createType) {
      setFormState(createEmptyForm(createType));
    } else {
      setFormState(null);
    }
  }, [assetToEdit, createType, isOpen]);

  const createMutation = useMutation(
    (payload: CreateLibraryAssetRequest) => apiClient.createLibraryAsset(payload),
    {
      onSuccess: () => {
        toast.success('Library asset created');
        onSaved();
        onClose();
      },
      onError: (error) => toast.error(getApiErrorMessage(error, 'Failed to create library asset')),
    }
  );

  const updateMutation = useMutation(
    ({ assetId, payload }: { assetId: string; payload: UpdateLibraryAssetRequest }) =>
      apiClient.updateLibraryAsset(assetId, payload),
    {
      onSuccess: () => {
        toast.success('Library asset updated');
        onSaved();
        onClose();
      },
      onError: (error) => toast.error(getApiErrorMessage(error, 'Failed to update library asset')),
    }
  );

  const archiveMutation = useMutation(
    (assetId: string) => apiClient.archiveLibraryAsset(assetId),
    {
      onSuccess: () => {
        toast.success('Library asset archived');
        onSaved();
        onClose();
      },
      onError: (error) => toast.error(getApiErrorMessage(error, 'Failed to archive library asset')),
    }
  );

  const handleSave = () => {
    if (!formState) return;
    try {
      if (formState.mode === 'create') {
        createMutation.mutate(buildCreatePayload(formState));
      } else {
        if (!assetToEdit) throw new Error('No library asset selected');
        updateMutation.mutate({ assetId: assetToEdit.id, payload: buildUpdatePayload(formState) });
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save');
    }
  };

  const handleStatusToggle = () => {
    if (!formState || formState.mode === 'create' || !assetToEdit) return;
    if (formState.status === 'active') {
      archiveMutation.mutate(assetToEdit.id);
    } else {
      updateMutation.mutate({
        assetId: assetToEdit.id,
        payload: { status: 'active' },
      });
    }
  };

  const setField = <K extends keyof AssetFormState>(key: K, value: AssetFormState[K]) => {
    setFormState((current) => (current ? { ...current, [key]: value } : current));
  };

  if (!isOpen || !formState) return null;

  return createPortal(
    <div className="fixed top-0 right-0 h-full w-[500px] max-w-full bg-[#161616]/95 backdrop-blur-xl border-l border-white/5 z-[1000] flex flex-col shadow-2xl animate-in slide-in-from-right duration-300">
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-5 border-b border-white/5 bg-black/20">
        <div className="flex items-center gap-3">
          <div className={`p-2 rounded-xl ${formState.assetType === 'node_template' ? 'bg-sky-500/10 text-sky-400' : 'bg-emerald-500/10 text-emerald-400'}`}>
             {formState.assetType === 'node_template' ? <Box className="h-5 w-5" /> : <GitBranch className="h-5 w-5" />}
          </div>
          <div>
            <h3 className="font-semibold text-white text-base tracking-wide flex items-center gap-2">
              {formState.mode === 'create' ? 'Create' : 'Edit'} Asset
            </h3>
            <p className="text-xs text-white/40 uppercase tracking-widest mt-0.5">
              {formState.assetType === 'node_template' ? 'Node Template' : 'Workflow Template'}
            </p>
          </div>
        </div>
        <button
          onClick={onClose}
          className="p-2 rounded-lg hover:bg-white/5 text-white/40 hover:text-white transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto custom-scrollbar p-6 space-y-6">
        {/* Core Info */}
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-white/60 uppercase tracking-wider">Asset Name</label>
            <input
              value={formState.name}
              onChange={(e) => setField('name', e.target.value)}
              placeholder="e.g. Data Extractor Node"
              className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-primary/50 transition-colors"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-white/60 uppercase tracking-wider">Description</label>
            <textarea
              value={formState.description}
              onChange={(e) => setField('description', e.target.value)}
              placeholder="Describe what this asset does..."
              className="min-h-[80px] w-full bg-black/40 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-primary/50 transition-colors"
            />
          </div>
        </div>

        {/* Dynamic Fields based on Type */}
        {formState.assetType === 'node_template' ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-white/60 uppercase tracking-wider">Node Type</label>
                <input
                  value={formState.nodeType}
                  onChange={(e) => setField('nodeType', e.target.value)}
                  placeholder="python"
                  className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-2 text-sm text-white focus:outline-none focus:border-primary/50 transition-colors"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-white/60 uppercase tracking-wider">Resource Tier</label>
                <input
                  value={formState.resourceTier}
                  onChange={(e) => setField('resourceTier', e.target.value)}
                  placeholder="default"
                  className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-2 text-sm text-white focus:outline-none focus:border-primary/50 transition-colors"
                />
              </div>
            </div>
            
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-white/60 uppercase tracking-wider">Function Name</label>
              <input
                value={formState.functionName}
                onChange={(e) => setField('functionName', e.target.value)}
                placeholder="process_data"
                className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-2 text-sm text-white focus:outline-none focus:border-primary/50 transition-colors"
              />
            </div>
            
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-white/60 uppercase tracking-wider">Python Code</label>
              <textarea
                value={formState.pythonCode}
                onChange={(e) => setField('pythonCode', e.target.value)}
                placeholder="def process_data(inputs):..."
                className="min-h-[200px] w-full bg-[#1e1e1e] border border-white/10 rounded-xl px-4 py-3 font-mono text-[13px] text-[#d4d4d4] focus:outline-none focus:border-primary/50 transition-colors leading-relaxed"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
               <div className="space-y-1.5">
                 <label className="text-xs font-semibold text-white/60 uppercase tracking-wider">Input Schema (JSON)</label>
                 <textarea
                   value={formState.inputSchemaText}
                   onChange={(e) => setField('inputSchemaText', e.target.value)}
                   className="min-h-[120px] w-full bg-[#1e1e1e] border border-white/10 rounded-xl px-3 py-2 font-mono text-[11px] text-[#d4d4d4] focus:outline-none focus:border-primary/50 transition-colors"
                 />
               </div>
               <div className="space-y-1.5">
                 <label className="text-xs font-semibold text-white/60 uppercase tracking-wider">Output Schema (JSON)</label>
                 <textarea
                   value={formState.outputSchemaText}
                   onChange={(e) => setField('outputSchemaText', e.target.value)}
                   className="min-h-[120px] w-full bg-[#1e1e1e] border border-white/10 rounded-xl px-3 py-2 font-mono text-[11px] text-[#d4d4d4] focus:outline-none focus:border-primary/50 transition-colors"
                 />
               </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-white/60 uppercase tracking-wider">Config (JSON)</label>
              <textarea
                value={formState.configText}
                onChange={(e) => setField('configText', e.target.value)}
                className="min-h-[80px] w-full bg-[#1e1e1e] border border-white/10 rounded-xl px-3 py-2 font-mono text-[11px] text-[#d4d4d4] focus:outline-none focus:border-primary/50 transition-colors"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-white/60 uppercase tracking-wider">Dependencies</label>
              <textarea
                value={formState.dependenciesText}
                onChange={(e) => setField('dependenciesText', e.target.value)}
                placeholder="requests&#10;pandas"
                className="min-h-[80px] w-full bg-[#1e1e1e] border border-white/10 rounded-xl px-3 py-2 font-mono text-[11px] text-[#d4d4d4] focus:outline-none focus:border-primary/50 transition-colors"
              />
            </div>
            
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-white/60 uppercase tracking-wider">Metadata (JSON)</label>
              <textarea
                value={formState.nodeMetadataText}
                onChange={(e) => setField('nodeMetadataText', e.target.value)}
                className="min-h-[80px] w-full bg-[#1e1e1e] border border-white/10 rounded-xl px-3 py-2 font-mono text-[11px] text-[#d4d4d4] focus:outline-none focus:border-primary/50 transition-colors"
              />
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-white/60 uppercase tracking-wider">Workflow Definition (JSON)</label>
              <textarea
                value={formState.workflowDefinitionText}
                onChange={(e) => setField('workflowDefinitionText', e.target.value)}
                className="min-h-[300px] w-full bg-[#1e1e1e] border border-white/10 rounded-xl px-4 py-3 font-mono text-[13px] text-[#d4d4d4] focus:outline-none focus:border-primary/50 transition-colors leading-relaxed"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-white/60 uppercase tracking-wider">Metadata (JSON)</label>
              <textarea
                value={formState.workflowMetadataText}
                onChange={(e) => setField('workflowMetadataText', e.target.value)}
                className="min-h-[100px] w-full bg-[#1e1e1e] border border-white/10 rounded-xl px-3 py-2 font-mono text-[11px] text-[#d4d4d4] focus:outline-none focus:border-primary/50 transition-colors"
              />
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="p-5 border-t border-white/5 bg-black/20 flex gap-3">
        <button
          onClick={handleSave}
          disabled={createMutation.isLoading || updateMutation.isLoading}
          className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground transition-all hover:bg-primary/90 hover:shadow-lg hover:shadow-primary/20 disabled:opacity-60"
        >
          {createMutation.isLoading || updateMutation.isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          {formState.mode === 'create' ? 'Create Asset' : 'Save Changes'}
        </button>
        {formState.mode === 'edit' && (
          <button
            onClick={handleStatusToggle}
            disabled={archiveMutation.isLoading || updateMutation.isLoading}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 px-4 py-3 text-sm font-semibold text-white hover:bg-white/5 transition-all disabled:opacity-60"
          >
            {formState.status === 'active' ? <Archive className="h-4 w-4" /> : <RefreshCcw className="h-4 w-4" />}
            {formState.status === 'active' ? 'Archive' : 'Restore'}
          </button>
        )}
      </div>
    </div>,
    document.body
  );
}
