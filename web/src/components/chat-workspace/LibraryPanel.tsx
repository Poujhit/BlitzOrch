import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from 'react-query';
import toast from 'react-hot-toast';
import { Archive, Box, GitBranch, Plus, RefreshCcw, Save } from 'lucide-react';

import apiClient from '@/lib/api';
import type {
  CreateLibraryAssetRequest,
  LibraryAssetDetail,
  LibraryAssetStatus,
  LibraryAssetType,
  LibraryNodeTemplatePayload,
  LibraryWorkflowTemplatePayload,
  UpdateLibraryAssetRequest,
} from '@/types/api';

type AssetTypeFilter = LibraryAssetType | 'all';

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
  if (value === undefined || value === null) {
    return fallback;
  }

  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return fallback;
  }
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
  if (!trimmed) {
    return {};
  }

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
  if (!name) {
    throw new Error('Name is required');
  }

  if (form.assetType === 'node_template') {
    const nodeTemplate: LibraryNodeTemplatePayload = {
      node_type: form.nodeType.trim(),
      function_name: form.functionName.trim() || undefined,
      python_code: form.pythonCode,
      config: parseJSONObject(form.configText, 'Config'),
      input_schema: parseJSONObject(form.inputSchemaText, 'Input schema'),
      output_schema: parseJSONObject(form.outputSchemaText, 'Output schema'),
      dependencies: form.dependenciesText
        .split('\n')
        .map((item) => item.trim())
        .filter(Boolean),
      resource_tier: form.resourceTier.trim() || undefined,
      metadata: parseJSONObject(form.nodeMetadataText, 'Node metadata'),
    };

    if (!nodeTemplate.node_type) {
      throw new Error('Node type is required');
    }

    return {
      asset_type: form.assetType,
      name,
      description: form.description.trim(),
      status: form.status,
      node_template: nodeTemplate,
    };
  }

  const workflowTemplate: LibraryWorkflowTemplatePayload = {
    definition: parseJSONObject(form.workflowDefinitionText, 'Workflow definition'),
    metadata: parseJSONObject(form.workflowMetadataText, 'Workflow metadata'),
  };

  return {
    asset_type: form.assetType,
    name,
    description: form.description.trim(),
    status: form.status,
    workflow_template: workflowTemplate,
  };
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

function AssetTypeBadge({ assetType }: { assetType: LibraryAssetType }) {
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] border ${
      assetType === 'node_template'
        ? 'border-outline bg-surface-container text-on-surface'
        : 'border-outline bg-surface-container text-on-surface'
    }`}>
      {assetType === 'node_template' ? <Box className="h-3 w-3" /> : <GitBranch className="h-3 w-3" />}
      {assetType === 'node_template' ? 'Node' : 'Workflow'}
    </span>
  );
}

export function LibraryPanel() {
  const queryClient = useQueryClient();
  const [assetTypeFilter, setAssetTypeFilter] = useState<AssetTypeFilter>('all');
  const [statusFilter, setStatusFilter] = useState<LibraryAssetStatus>('active');
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);
  const [formState, setFormState] = useState<AssetFormState | null>(null);

  const listQuery = useQuery(
    ['libraryAssets', assetTypeFilter, statusFilter],
    () =>
      apiClient.listLibraryAssets({
        asset_type: assetTypeFilter === 'all' ? undefined : assetTypeFilter,
        status: statusFilter,
      }),
    {
      keepPreviousData: true,
    }
  );

  const assets = listQuery.data?.assets || [];

  useEffect(() => {
    if (selectedAssetId && assets.some((asset) => asset.id === selectedAssetId)) {
      return;
    }

    if (assets.length > 0) {
      setSelectedAssetId(assets[0].id);
      return;
    }

    if (!formState || formState.mode !== 'create') {
      setSelectedAssetId(null);
      setFormState(null);
    }
  }, [assets, selectedAssetId, formState]);

  const detailQuery = useQuery(
    ['libraryAsset', selectedAssetId],
    () => apiClient.getLibraryAsset(selectedAssetId as string),
    {
      enabled: Boolean(selectedAssetId),
      onSuccess: (asset) => {
        setFormState((current) => {
          if (current?.mode === 'create') {
            return current;
          }
          return formFromAsset(asset);
        });
      },
    }
  );

  const refreshLibraryQueries = async () => {
    await queryClient.invalidateQueries('libraryAssets');
    await queryClient.invalidateQueries('libraryAsset');
  };

  const createMutation = useMutation(
    (payload: CreateLibraryAssetRequest) => apiClient.createLibraryAsset(payload),
    {
      onSuccess: async (asset) => {
        await refreshLibraryQueries();
        setSelectedAssetId(asset.id);
        setFormState(formFromAsset(asset));
        toast.success('Library asset created');
      },
      onError: (error) => {
        toast.error(getApiErrorMessage(error, 'Failed to create library asset'));
      },
    }
  );

  const updateMutation = useMutation(
    ({ assetId, payload }: { assetId: string; payload: UpdateLibraryAssetRequest }) =>
      apiClient.updateLibraryAsset(assetId, payload),
    {
      onSuccess: async (asset) => {
        queryClient.setQueryData(['libraryAsset', asset.id], asset);
        await refreshLibraryQueries();
        setFormState(formFromAsset(asset));
        toast.success('Library asset updated');
      },
      onError: (error) => {
        toast.error(getApiErrorMessage(error, 'Failed to update library asset'));
      },
    }
  );

  const archiveMutation = useMutation(
    (assetId: string) => apiClient.archiveLibraryAsset(assetId),
    {
      onSuccess: async (asset) => {
        queryClient.setQueryData(['libraryAsset', asset.id], asset);
        await refreshLibraryQueries();
        setFormState(formFromAsset(asset));
        toast.success('Library asset archived');
      },
      onError: (error) => {
        toast.error(getApiErrorMessage(error, 'Failed to archive library asset'));
      },
    }
  );

  const selectedAsset = detailQuery.data;

  const beginCreate = (assetType: LibraryAssetType) => {
    setSelectedAssetId(null);
    setFormState(createEmptyForm(assetType));
  };

  const handleSave = () => {
    if (!formState) {
      return;
    }

    try {
      if (formState.mode === 'create') {
        createMutation.mutate(buildCreatePayload(formState));
        return;
      }

      if (!selectedAssetId) {
        throw new Error('No library asset selected');
      }

      updateMutation.mutate({
        assetId: selectedAssetId,
        payload: buildUpdatePayload(formState),
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to prepare library asset');
    }
  };

  const handleStatusToggle = () => {
    if (!formState || formState.mode === 'create' || !selectedAssetId) {
      return;
    }

    if (formState.status === 'active') {
      archiveMutation.mutate(selectedAssetId);
      return;
    }

    updateMutation.mutate({
      assetId: selectedAssetId,
      payload: {
        status: 'active',
      },
    });
  };

  const setField = <K extends keyof AssetFormState>(key: K, value: AssetFormState[K]) => {
    setFormState((current) => (current ? { ...current, [key]: value } : current));
  };

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground/80 flex items-center gap-2">
            <div className="w-2 h-2 rounded bg-blue-400/50" />
            Reusable Library
          </h3>
          <button
            type="button"
            onClick={() => refreshLibraryQueries()}
            className="p-1.5 text-on-surface-variant transition-colors hover:bg-secondary/20 hover:text-on-surface border border-transparent hover:border-outline-variant"
            aria-label="Refresh library"
          >
            <RefreshCcw className={`h-3.5 w-3.5 ${listQuery.isFetching || detailQuery.isFetching ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {(['all', 'node_template', 'workflow_template'] as AssetTypeFilter[]).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setAssetTypeFilter(value)}
              className={`border px-2 py-1.5 text-[11px] font-medium uppercase font-mono tracking-wider transition-colors ${
                assetTypeFilter === value
                  ? 'border-primary bg-primary text-on-primary'
                  : 'border-outline bg-surface-container text-on-surface-variant hover:border-outline-variant hover:text-on-surface'
              }`}
            >
              {value === 'all' ? 'All' : value === 'node_template' ? 'Nodes' : 'Workflows'}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2">
          {(['active', 'archived'] as LibraryAssetStatus[]).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setStatusFilter(value)}
              className={`border px-2 py-1.5 text-[11px] font-medium uppercase font-mono tracking-wider transition-colors ${
                statusFilter === value
                  ? 'border-primary bg-primary text-on-primary'
                  : 'border-outline bg-surface-container text-on-surface-variant hover:border-outline-variant hover:text-on-surface'
              }`}
            >
              {value}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => beginCreate('node_template')}
            className="inline-flex items-center justify-center gap-1 border border-outline bg-surface-container px-2 py-2 text-[11px] font-medium uppercase font-mono tracking-wider text-on-surface transition-colors hover:bg-surface-container-high hover:border-outline-variant"
          >
            <Plus className="h-3.5 w-3.5" />
            Node Template
          </button>
          <button
            type="button"
            onClick={() => beginCreate('workflow_template')}
            className="inline-flex items-center justify-center gap-1 border border-outline bg-surface-container px-2 py-2 text-[11px] font-medium uppercase font-mono tracking-wider text-on-surface transition-colors hover:bg-surface-container-high hover:border-outline-variant"
          >
            <Plus className="h-3.5 w-3.5" />
            Workflow Template
          </button>
        </div>
      </div>

      <div className="space-y-px">
        {assets.length === 0 ? (
          <div className="border border-dashed border-outline bg-surface-container p-4 text-center">
            <p className="text-xs text-on-surface-variant/70 italic">
              No {statusFilter} library assets for this filter yet
            </p>
          </div>
        ) : (
          assets.map((asset) => (
            <button
              key={asset.id}
              type="button"
              onClick={() => {
                setSelectedAssetId(asset.id);
                setFormState(null);
              }}
              className={`w-full border p-3 text-left transition-colors ${
                asset.id === selectedAssetId && formState?.mode !== 'create'
                  ? 'border-primary bg-primary/10'
                  : 'border-outline-variant bg-surface-container hover:bg-surface-container-high'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-foreground">{asset.name}</div>
                  <div className="mt-1 text-xs text-muted-foreground line-clamp-2">
                    {asset.description || 'No description'}
                  </div>
                </div>
                <AssetTypeBadge assetType={asset.asset_type} />
              </div>
              <div className="mt-2 flex items-center gap-2 text-[11px] text-muted-foreground">
                {asset.asset_type === 'node_template' ? (
                  <span>{asset.node_type || 'node'}</span>
                ) : (
                  <span>{asset.workflow_node_count || 0} nodes</span>
                )}
                <span>•</span>
                <span>{new Date(asset.updated_at).toLocaleDateString()}</span>
              </div>
            </button>
          ))
        )}
      </div>

      <div className="border border-outline bg-surface-container p-3 space-y-3">
        {!formState ? (
          <div className="text-center text-xs text-on-surface-variant/70 italic py-6">
            Select a library asset to inspect it
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-primary">
                  {formState.mode === 'create' ? 'Create Asset' : 'Inspect Asset'}
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <AssetTypeBadge assetType={formState.assetType} />
                  <span className={`text-[10px] font-semibold uppercase tracking-[0.16em] ${
                    formState.status === 'active' ? 'text-emerald-400' : 'text-amber-400'
                  }`}>
                    {formState.status}
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <input
                value={formState.name}
                onChange={(event) => setField('name', event.target.value)}
                placeholder="Template name"
                className="w-full border border-outline-variant bg-surface-container px-3 py-2 text-sm text-on-surface outline-none focus:border-primary"
              />
              <textarea
                value={formState.description}
                onChange={(event) => setField('description', event.target.value)}
                placeholder="Description"
                className="min-h-[72px] w-full border border-outline-variant bg-surface-container px-3 py-2 text-xs text-on-surface outline-none focus:border-primary"
              />
            </div>

            {formState.assetType === 'node_template' ? (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={formState.nodeType}
                    onChange={(event) => setField('nodeType', event.target.value)}
                    placeholder="Node type"
                    className="w-full border border-outline-variant bg-surface-container px-3 py-2 text-xs text-on-surface outline-none focus:border-primary"
                  />
                  <input
                    value={formState.resourceTier}
                    onChange={(event) => setField('resourceTier', event.target.value)}
                    placeholder="Resource tier"
                    className="w-full border border-outline-variant bg-surface-container px-3 py-2 text-xs text-on-surface outline-none focus:border-primary"
                  />
                </div>
                <input
                  value={formState.functionName}
                  onChange={(event) => setField('functionName', event.target.value)}
                  placeholder="Function name"
                  className="w-full border border-outline-variant bg-surface-container px-3 py-2 text-xs text-on-surface outline-none focus:border-primary"
                />
                <textarea
                  value={formState.dependenciesText}
                  onChange={(event) => setField('dependenciesText', event.target.value)}
                  placeholder="Dependencies, one per line"
                  className="min-h-[72px] w-full border border-outline-variant bg-surface-container px-3 py-2 text-xs text-on-surface outline-none focus:border-primary"
                />
                <textarea
                  value={formState.pythonCode}
                  onChange={(event) => setField('pythonCode', event.target.value)}
                  placeholder="Python code"
                  className="min-h-[140px] w-full border border-outline-variant bg-surface-container px-3 py-2 font-mono text-[11px] text-on-surface outline-none focus:border-primary"
                />
                <textarea
                  value={formState.configText}
                  onChange={(event) => setField('configText', event.target.value)}
                  placeholder="Config JSON"
                  className="min-h-[110px] w-full border border-outline-variant bg-surface-container px-3 py-2 font-mono text-[11px] text-on-surface outline-none focus:border-primary"
                />
                <textarea
                  value={formState.inputSchemaText}
                  onChange={(event) => setField('inputSchemaText', event.target.value)}
                  placeholder="Input schema JSON"
                  className="min-h-[110px] w-full border border-outline-variant bg-surface-container px-3 py-2 font-mono text-[11px] text-on-surface outline-none focus:border-primary"
                />
                <textarea
                  value={formState.outputSchemaText}
                  onChange={(event) => setField('outputSchemaText', event.target.value)}
                  placeholder="Output schema JSON"
                  className="min-h-[110px] w-full border border-outline-variant bg-surface-container px-3 py-2 font-mono text-[11px] text-on-surface outline-none focus:border-primary"
                />
                <textarea
                  value={formState.nodeMetadataText}
                  onChange={(event) => setField('nodeMetadataText', event.target.value)}
                  placeholder="Metadata JSON"
                  className="min-h-[90px] w-full border border-outline-variant bg-surface-container px-3 py-2 font-mono text-[11px] text-on-surface outline-none focus:border-primary"
                />
              </div>
            ) : (
              <div className="space-y-2">
                <textarea
                  value={formState.workflowDefinitionText}
                  onChange={(event) => setField('workflowDefinitionText', event.target.value)}
                  placeholder="Workflow definition JSON"
                  className="min-h-[220px] w-full border border-outline-variant bg-surface-container px-3 py-2 font-mono text-[11px] text-on-surface outline-none focus:border-primary"
                />
                <textarea
                  value={formState.workflowMetadataText}
                  onChange={(event) => setField('workflowMetadataText', event.target.value)}
                  placeholder="Workflow metadata JSON"
                  className="min-h-[90px] w-full border border-outline-variant bg-surface-container px-3 py-2 font-mono text-[11px] text-on-surface outline-none focus:border-primary"
                />
              </div>
            )}

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={handleSave}
                disabled={createMutation.isLoading || updateMutation.isLoading}
                className="flex-1 inline-flex items-center justify-center gap-2 border border-primary bg-primary px-3 py-2 text-xs font-semibold text-on-primary transition-colors hover:bg-primary-dim disabled:opacity-60 uppercase font-mono tracking-wider"
              >
                <Save className="h-3.5 w-3.5" />
                {formState.mode === 'create' ? 'Create' : 'Save'}
              </button>
              {formState.mode === 'edit' ? (
                <button
                  type="button"
                  onClick={handleStatusToggle}
                  disabled={archiveMutation.isLoading || updateMutation.isLoading}
                  className="inline-flex items-center justify-center gap-2 border border-outline bg-surface-container px-3 py-2 text-xs font-semibold text-on-surface transition-colors hover:bg-secondary/20 hover:border-outline-variant disabled:opacity-60 uppercase font-mono tracking-wider"
                >
                  {formState.status === 'active' ? <Archive className="h-3.5 w-3.5" /> : <RefreshCcw className="h-3.5 w-3.5" />}
                  {formState.status === 'active' ? 'Archive' : 'Restore'}
                </button>
              ) : null}
            </div>

            {selectedAsset && formState.mode === 'edit' ? (
              <div className="border border-outline bg-surface-container px-3 py-2 text-[11px] text-on-surface-variant font-mono">
                <div>ID: {selectedAsset.id}</div>
                <div>Updated: {new Date(selectedAsset.updated_at).toLocaleString()}</div>
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
