import axios from 'axios';
import type { AxiosInstance, AxiosResponse } from 'axios';
import Cookies from 'js-cookie';
import type { LLMThread, LLMThreadDetail, LLMThreadMode } from '@/types/llm';
import type {
  AuthResponse,
  LoginRequest,
  RegisterRequest,
  WorkflowDefinition,
  CreateWorkflowRequest,
  CreateWorkflowResponse,
  TriggerWorkflowRequest,
  ExecuteWorkflowResponse,
  AsyncTriggerResponse,
  GetWorkflowStatusResponse,
  UpsertDependenciesRequest,
  UpsertDependenciesResponse,
  GetDependenciesResponse,
  RetriggerInstallResponse,
  HealthResponse,
  GetNodeTypesResponse,
  SpeedrunRequest,
  SpeedrunResponse,
  WorkflowRun,
  ListLibraryAssetsResponse,
  LibraryAssetDetail,
  LibraryAssetStatus,
  LibraryAssetType,
  CreateLibraryAssetRequest,
  UpdateLibraryAssetRequest,
  SaveWorkflowNodeToLibraryRequest,
} from '@/types/api';

// Dynamic API base URL configuration
const getApiBaseUrl = (): string => {
  console.log('getApiBaseUrl');
  // Check if we have an environment variable (for build-time configuration)
  const envApiUrl = (import.meta as any).env?.VITE_API_BASE_URL;
  console.log('envApiUrl', envApiUrl);
  if (envApiUrl) {
    return envApiUrl;
  }

  // For production: if both frontend and backend are on the same host
  // but different ports, construct the URL dynamically
  if (typeof window !== 'undefined') {
    const currentHost = window.location.hostname;
    const currentProtocol = window.location.protocol;

    // In Docker deployment, both services are on same host
    // Frontend on port 3000, API on port 8000
    if (currentHost !== 'localhost' && currentHost !== '127.0.0.1') {
      // Production: use the same host but port 8000 for API
      return `${currentProtocol}//${currentHost}:8000`;
    }
  }

  // Development fallback
  return 'http://localhost:8000';
};

class ApiClient {
  private api: AxiosInstance;

  constructor() {
    this.api = axios.create({
      baseURL: getApiBaseUrl(),
      timeout: 60000, // 1 minute timeout for workflow operations
    });

    // Add request interceptor to include auth token
    this.api.interceptors.request.use((config) => {
      const token = this.getToken();
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
      return config;
    });

    // Add response interceptor to handle auth errors
    this.api.interceptors.response.use(
      (response) => response,
      (error) => {
        if (error.response?.status === 401) {
          this.clearAllAuthData();
          // Don't automatically redirect - let the auth context handle it
          // window.location.href = '/login';
        }
        return Promise.reject(error);
      }
    );
  }

  // Token management
  getToken(): string | null {
    return Cookies.get('auth_token') || null;
  }

  setToken(token: string): void {
    Cookies.set('auth_token', token, { expires: 1 }); // 1 day
  }

  clearToken(): void {
    Cookies.remove('auth_token');
  }

  clearAllAuthData(): void {
    this.clearToken();
    localStorage.removeItem('auth_user');
  }

  isAuthenticated(): boolean {
    return !!this.getToken();
  }

  // Auth endpoints
  async register(data: RegisterRequest): Promise<AuthResponse> {
    const response: AxiosResponse<AuthResponse> = await this.api.post(
      '/auth/register',
      data
    );
    return response.data;
  }

  async login(data: LoginRequest): Promise<AuthResponse> {
    const response: AxiosResponse<AuthResponse> = await this.api.post(
      '/auth/login',
      data
    );
    if (response.data.token) {
      this.setToken(response.data.token);
    }
    return response.data;
  }

  async logout(): Promise<void> {
    this.clearAllAuthData();
  }

  // Health check
  async health(): Promise<HealthResponse> {
    const response: AxiosResponse<HealthResponse> = await this.api.get(
      '/health'
    );
    return response.data;
  }

  // Workflow management
  async createWorkflow(
    definition: WorkflowDefinition
  ): Promise<CreateWorkflowResponse> {
    const request: CreateWorkflowRequest = { definition };
    const response: AxiosResponse<CreateWorkflowResponse> = await this.api.post(
      '/workflows',
      request
    );
    return response.data;
  }

  async getWorkflow(workflowId: string): Promise<WorkflowDefinition> {
    const response: AxiosResponse<WorkflowDefinition> = await this.api.get(
      `/workflows/${workflowId}`
    );
    return response.data;
  }

  async listWorkflows(): Promise<WorkflowDefinition[]> {
    const response: AxiosResponse<WorkflowDefinition[]> = await this.api.get(
      '/workflows'
    );
    return response.data;
  }

  async updateWorkflow(
    workflowId: string,
    definition: WorkflowDefinition
  ): Promise<WorkflowDefinition> {
    const request: CreateWorkflowRequest = { definition };
    const response: AxiosResponse<WorkflowDefinition> = await this.api.put(
      `/workflows/${workflowId}`,
      request
    );
    return response.data;
  }

  async deleteWorkflow(
    workflowId: string
  ): Promise<{ success: boolean; message: string }> {
    const response: AxiosResponse<{ success: boolean; message: string }> =
      await this.api.delete(`/workflows/${workflowId}`);
    return response.data;
  }

  async runWorkflow(
    workflowId: string,
    initialContext?: Record<string, any>
  ): Promise<{ execution_id: string; success: boolean; message: string }> {
    const request: TriggerWorkflowRequest = { initial_context: initialContext };
    const response: AxiosResponse<ExecuteWorkflowResponse> =
      await this.api.post(`/workflows/${workflowId}/trigger`, request);
    return {
      execution_id: response.data.instance_id,
      success: response.data.success,
      message: `Workflow executed with status: ${response.data.status}`,
    };
  }

  async triggerWorkflow(
    workflowId: string,
    initialContext?: Record<string, any>
  ): Promise<ExecuteWorkflowResponse> {
    const request: TriggerWorkflowRequest = { initial_context: initialContext };
    const response: AxiosResponse<ExecuteWorkflowResponse> =
      await this.api.post(`/workflows/${workflowId}/trigger`, request);
    return response.data;
  }

  // Phase 1.8: Async trigger — returns immediately with instance_id
  async triggerWorkflowAsync(
    workflowId: string,
    initialContext?: Record<string, any>,
    callbackUrl?: string
  ): Promise<AsyncTriggerResponse> {
    const request: TriggerWorkflowRequest = {
      initial_context: initialContext,
      invocation_mode: 'async',
      callback_url: callbackUrl,
    };
    const response: AxiosResponse<AsyncTriggerResponse> =
      await this.api.post(`/workflows/${workflowId}/trigger`, request);
    return response.data;
  }

  // Phase 1.8: SSE streaming — returns EventSource for live execution updates
  streamExecution(instanceId: string): EventSource {
    const token = this.getToken();
    const baseUrl = this.api.defaults.baseURL;
    // EventSource doesn't support custom headers, so pass token as query param
    const url = `${baseUrl}/instances/${instanceId}/stream${token ? `?token=${token}` : ''}`;
    return new EventSource(url);
  }

  async getInstanceStatus(
    instanceId: string
  ): Promise<GetWorkflowStatusResponse> {
    const response: AxiosResponse<GetWorkflowStatusResponse> =
      await this.api.get(`/instances/${instanceId}/status`);
    return response.data;
  }

  // Dependency management
  async getDependencies(): Promise<GetDependenciesResponse> {
    const response: AxiosResponse<GetDependenciesResponse> = await this.api.get(
      '/dependencies'
    );
    return response.data;
  }

  async listLibraryAssets(filters?: {
    asset_type?: LibraryAssetType;
    status?: LibraryAssetStatus;
  }): Promise<ListLibraryAssetsResponse> {
    const response: AxiosResponse<ListLibraryAssetsResponse> = await this.api.get(
      '/library/assets',
      { params: filters }
    );
    return response.data;
  }

  async getLibraryAsset(assetId: string): Promise<LibraryAssetDetail> {
    const response: AxiosResponse<LibraryAssetDetail> = await this.api.get(
      `/library/assets/${assetId}`
    );
    return response.data;
  }

  async createLibraryAsset(payload: CreateLibraryAssetRequest): Promise<LibraryAssetDetail> {
    const response: AxiosResponse<LibraryAssetDetail> = await this.api.post(
      '/library/assets',
      payload
    );
    return response.data;
  }

  async saveWorkflowNodeToLibrary(payload: SaveWorkflowNodeToLibraryRequest): Promise<LibraryAssetDetail> {
    const response: AxiosResponse<LibraryAssetDetail> = await this.api.post(
      '/library/assets/node-templates/from-workflow-node',
      payload
    );
    return response.data;
  }

  async updateLibraryAsset(
    assetId: string,
    payload: UpdateLibraryAssetRequest
  ): Promise<LibraryAssetDetail> {
    const response: AxiosResponse<LibraryAssetDetail> = await this.api.patch(
      `/library/assets/${assetId}`,
      payload
    );
    return response.data;
  }

  async archiveLibraryAsset(assetId: string): Promise<LibraryAssetDetail> {
    const response: AxiosResponse<LibraryAssetDetail> = await this.api.delete(
      `/library/assets/${assetId}`
    );
    return response.data;
  }

  async upsertDependencies(
    dependencies: UpsertDependenciesRequest
  ): Promise<UpsertDependenciesResponse> {
    const response: AxiosResponse<UpsertDependenciesResponse> =
      await this.api.post('/dependencies', dependencies);
    return response.data;
  }

  async retriggerInstall(): Promise<RetriggerInstallResponse> {
    const response: AxiosResponse<RetriggerInstallResponse> =
      await this.api.post('/dependencies/install', {});
    return response.data;
  }

  // Node Types API
  async getNodeTypes(): Promise<GetNodeTypesResponse> {
    const response: AxiosResponse<GetNodeTypesResponse> = await this.api.get(
      '/nodes/types'
    );
    return response.data;
  }

  // Speedrun / Schema Discovery API
  async speedrunNode(
    nodeType: string,
    pythonCode: string,
    testInputs: Record<string, unknown>,
    config?: Record<string, unknown>,
    dependencies?: string[]
  ): Promise<SpeedrunResponse> {
    const request: SpeedrunRequest = {
      node_type: nodeType,
      python_code: pythonCode,
      test_inputs: testInputs,
      config,
      dependencies,
    };
    const response: AxiosResponse<SpeedrunResponse> = await this.api.post(
      '/nodes/speedrun',
      request
    );
    return response.data;
  }

  // Workflow Runs (Execution History)
  async listWorkflowRuns(workflowId: string): Promise<WorkflowRun[]> {
    const response: AxiosResponse<WorkflowRun[]> = await this.api.get(
      `/workflows/${workflowId}/runs`
    );
    return response.data;
  }

  async getRun(instanceId: string): Promise<WorkflowRun> {
    const response: AxiosResponse<WorkflowRun> = await this.api.get(
      `/runs/${instanceId}`
    );
    return response.data;
  }

  async createLLMThread(data: {
    title: string;
    mode: LLMThreadMode;
  }): Promise<LLMThread> {
    const response: AxiosResponse<LLMThread> = await this.api.post(
      '/llm/threads',
      data
    );
    return response.data;
  }

  async listLLMThreads(): Promise<LLMThread[]> {
    const response: AxiosResponse<LLMThread[]> = await this.api.get(
      '/llm/threads'
    );
    return response.data;
  }

  async getLLMThread(threadId: string): Promise<LLMThreadDetail> {
    const response: AxiosResponse<LLMThreadDetail> = await this.api.get(
      `/llm/threads/${threadId}`
    );
    return response.data;
  }

  async updateLLMThread(
    threadId: string,
    data: {
      title?: string;
      status?: 'active' | 'archived';
    }
  ): Promise<LLMThreadDetail> {
    const response: AxiosResponse<LLMThreadDetail> = await this.api.patch(
      `/llm/threads/${threadId}`,
      data
    );
    return response.data;
  }

  async deleteLLMThread(
    threadId: string
  ): Promise<{ success: boolean; message: string }> {
    const response: AxiosResponse<{ success: boolean; message: string }> =
      await this.api.delete(`/llm/threads/${threadId}`);
    return response.data;
  }

  private streamLLMRequest(
    endpoint: string,
    body: Record<string, unknown>,
    onEvent: (event: { type: string; content: unknown }) => void,
    onError?: (error: Error) => void,
    onDone?: () => void
  ): AbortController {
    const controller = new AbortController();
    const token = this.getToken();
    const baseUrl = this.api.defaults.baseURL;

    fetch(`${baseUrl}${endpoint}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) {
          const text = await response.text();
          throw new Error(`LLM request failed (${response.status}): ${text}`);
        }

        const reader = response.body?.getReader();
        if (!reader) {
          throw new Error('No response body');
        }

        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });

          // Parse SSE lines
          const lines = buffer.split('\n');
          buffer = lines.pop() || ''; // Keep the last incomplete line

          for (const line of lines) {
            const trimmed = line.trim();
            if (trimmed.startsWith('data: ')) {
              const jsonStr = trimmed.slice(6);
              try {
                const event = JSON.parse(jsonStr);
                if (event.type === 'done') {
                  onDone?.();
                  return;
                }
                onEvent(event);
              } catch {
                // Ignore malformed JSON
              }
            }
          }
        }
        onDone?.();
      })
      .catch((err) => {
        if (err.name !== 'AbortError') {
          onError?.(err);
        }
      });

    return controller;
  }

  // LLM Orchestration — POST-based SSE streaming
  runLLMQuery(
    threadId: string,
    query: string,
    onEvent: (event: { type: string; content: unknown }) => void,
    onError?: (error: Error) => void,
    onDone?: () => void
  ): AbortController {
    return this.streamLLMRequest(
      '/llm/run',
      { thread_id: threadId, query },
      onEvent,
      onError,
      onDone
    );
  }

  respondToLLMSession(
    sessionId: string,
    answer: string,
    onEvent: (event: { type: string; content: unknown }) => void,
    onError?: (error: Error) => void,
    onDone?: () => void
  ): AbortController {
    return this.streamLLMRequest(
      '/llm/respond',
      { session_id: sessionId, answer },
      onEvent,
      onError,
      onDone
    );
  }
}

export const apiClient = new ApiClient();
export default apiClient;
