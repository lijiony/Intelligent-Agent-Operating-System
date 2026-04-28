const BASE = "";

// Ephemeral session token for protected endpoints.
// Injected into index.html by the server — never fetched via API.
declare global {
  interface Window {
    __HERMES_SESSION_TOKEN__?: string;
  }
}
let _sessionToken: string | null = null;

export async function fetchJSON<T>(url: string, init?: RequestInit): Promise<T> {
  // Inject the session token into all /api/ requests.
  const headers = new Headers(init?.headers);
  const token = window.__HERMES_SESSION_TOKEN__;
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  const res = await fetch(`${BASE}${url}`, { ...init, headers });
  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    throw new Error(`${res.status}: ${text}`);
  }
  return res.json();
}

async function getSessionToken(): Promise<string> {
  if (_sessionToken) return _sessionToken;
  const injected = window.__HERMES_SESSION_TOKEN__;
  if (injected) {
    _sessionToken = injected;
    return _sessionToken;
  }
  throw new Error("Session token not available — page must be served by the XFusion OS Agent dashboard server");
}

export const api = {
  getStatus: () => fetchJSON<StatusResponse>("/api/status"),
  getSessions: (limit = 20, offset = 0) =>
    fetchJSON<PaginatedSessions>(`/api/sessions?limit=${limit}&offset=${offset}`),
  getSession: (id: string) =>
    fetchJSON<SessionInfo>(`/api/sessions/${encodeURIComponent(id)}`),
  getSessionMessages: (id: string) =>
    fetchJSON<SessionMessagesResponse>(`/api/sessions/${encodeURIComponent(id)}/messages`),
  deleteSession: (id: string) =>
    fetchJSON<{ ok: boolean }>(`/api/sessions/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
  getLogs: (params: { file?: string; lines?: number; level?: string; component?: string }) => {
    const qs = new URLSearchParams();
    if (params.file) qs.set("file", params.file);
    if (params.lines) qs.set("lines", String(params.lines));
    if (params.level && params.level !== "ALL") qs.set("level", params.level);
    if (params.component && params.component !== "all") qs.set("component", params.component);
    return fetchJSON<LogsResponse>(`/api/logs?${qs.toString()}`);
  },
  getAnalytics: (days: number) =>
    fetchJSON<AnalyticsResponse>(`/api/analytics/usage?days=${days}`),
  getConfig: () => fetchJSON<Record<string, unknown>>("/api/config"),
  getDefaults: () => fetchJSON<Record<string, unknown>>("/api/config/defaults"),
  getSchema: () => fetchJSON<{ fields: Record<string, unknown>; category_order: string[] }>("/api/config/schema"),
  getModelInfo: () => fetchJSON<ModelInfoResponse>("/api/model/info"),
  saveConfig: (config: Record<string, unknown>) =>
    fetchJSON<{ ok: boolean }>("/api/config", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ config }),
    }),
  getConfigRaw: () => fetchJSON<{ yaml: string }>("/api/config/raw"),
  saveConfigRaw: (yaml_text: string) =>
    fetchJSON<{ ok: boolean }>("/api/config/raw", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ yaml_text }),
    }),
  getEnvVars: () => fetchJSON<Record<string, EnvVarInfo>>("/api/env"),
  setEnvVar: (key: string, value: string) =>
    fetchJSON<{ ok: boolean }>("/api/env", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key, value }),
    }),
  deleteEnvVar: (key: string) =>
    fetchJSON<{ ok: boolean }>("/api/env", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key }),
    }),
  revealEnvVar: async (key: string) => {
    const token = await getSessionToken();
    return fetchJSON<{ key: string; value: string }>("/api/env/reveal", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ key }),
    });
  },

  // Cron jobs
  getCronJobs: () => fetchJSON<CronJob[]>("/api/cron/jobs"),
  createCronJob: (job: { prompt: string; schedule: string; name?: string; deliver?: string }) =>
    fetchJSON<CronJob>("/api/cron/jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(job),
    }),
  pauseCronJob: (id: string) =>
    fetchJSON<{ ok: boolean }>(`/api/cron/jobs/${id}/pause`, { method: "POST" }),
  resumeCronJob: (id: string) =>
    fetchJSON<{ ok: boolean }>(`/api/cron/jobs/${id}/resume`, { method: "POST" }),
  triggerCronJob: (id: string) =>
    fetchJSON<{ ok: boolean }>(`/api/cron/jobs/${id}/trigger`, { method: "POST" }),
  deleteCronJob: (id: string) =>
    fetchJSON<{ ok: boolean }>(`/api/cron/jobs/${id}`, { method: "DELETE" }),

  // Skills & Toolsets
  getSkills: () => fetchJSON<SkillInfo[]>("/api/skills"),
  getSkillDetail: (id: string) =>
    fetchJSON<SkillDetailResponse>(`/api/skills/${encodeURIComponent(id)}`),
  getPendingSkills: () =>
    fetchJSON<{ items: SkillReviewInfo[] }>("/api/skills/pending"),
  approveSkill: (id: string) =>
    fetchJSON<SkillReviewInfo>(`/api/skills/${encodeURIComponent(id)}/approve`, {
      method: "POST",
    }),
  rejectSkill: (id: string, reason: string) =>
    fetchJSON<SkillReviewInfo>(`/api/skills/${encodeURIComponent(id)}/reject`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason }),
    }),
  toggleSkill: (name: string, enabled: boolean) =>
    fetchJSON<{ ok: boolean }>("/api/skills/toggle", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, enabled }),
    }),
  toggleSkillById: (id: string, enabled: boolean) =>
    fetchJSON<{ ok: boolean }>(`/api/skills/${encodeURIComponent(id)}/toggle`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: id, enabled }),
    }),
  getToolsets: () => fetchJSON<ToolsetInfo[]>("/api/tools/toolsets"),

  // OS dashboard (v2)
  getOsInfo: () => fetchJSON<OsInfoResponse>("/api/os/info"),
  getOsMetrics: () => fetchJSON<OsMetricsResponse>("/api/os/metrics"),
  getOsMetricHistory: (limit = 120) =>
    fetchJSON<{ items: OsMetricsResponse[]; limit: number }>(`/api/os/metrics/history?limit=${limit}`),
  getProcesses: (limit = 20, sort: "cpu" | "memory" = "cpu") =>
    fetchJSON<{ items: ProcessInfo[]; limit: number; sort: string }>(
      `/api/os/processes?limit=${limit}&sort=${encodeURIComponent(sort)}`,
    ),
  getServices: (limit = 40) =>
    fetchJSON<ServiceListResponse>(`/api/os/services?limit=${limit}`),

  // Tasks (v2)
  getTasks: () => fetchJSON<TasksResponse>("/api/tasks"),
  createTask: (body: TaskCreateRequest) =>
    fetchJSON<TaskRecord>("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  getTask: (id: string) =>
    fetchJSON<TaskRecord>(`/api/tasks/${encodeURIComponent(id)}`),
  runTask: (id: string) =>
    fetchJSON<TaskRecord>(`/api/tasks/${encodeURIComponent(id)}/run`, {
      method: "POST",
    }),
  pauseTask: (id: string) =>
    fetchJSON<TaskRecord>(`/api/tasks/${encodeURIComponent(id)}/pause`, {
      method: "POST",
    }),
  deleteTaskRecord: (id: string) =>
    fetchJSON<{ ok: boolean; task_id: string }>(`/api/tasks/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  // Security (v2)
  getSecurityStats: () =>
    fetchJSON<SecurityStatsResponse>("/api/security/stats"),
  getSecurityDecisions: (limit = 50) =>
    fetchJSON<{ items: SecurityDecision[] }>(`/api/security/decisions?limit=${limit}`),
  getSecurityRules: () =>
    fetchJSON<SecurityRulesResponse>("/api/security/rules"),
  createSecurityRule: (rule: SecurityRule) =>
    fetchJSON<SecurityRule>("/api/security/rules", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(rule),
    }),
  updateSecurityRule: (id: string, rule: SecurityRule) =>
    fetchJSON<SecurityRule>(`/api/security/rules/${encodeURIComponent(id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(rule),
    }),

  // Audit (v2)
  getAuditLogs: (params: AuditLogQuery = {}) => {
    const qs = new URLSearchParams();
    if (params.page) qs.set("page", String(params.page));
    if (params.pageSize) qs.set("page_size", String(params.pageSize));
    if (params.sessionId) qs.set("session_id", params.sessionId);
    if (params.operationType) qs.set("operation_type", params.operationType);
    if (params.riskLevel) qs.set("risk_level", params.riskLevel);
    if (params.result) qs.set("result", params.result);
    if (params.search) qs.set("search", params.search);
    return fetchJSON<AuditLogsResponse>(`/api/audit/logs?${qs.toString()}`);
  },
  getAuditLog: (id: string) =>
    fetchJSON<AuditLogItem>(`/api/audit/logs/${encodeURIComponent(id)}`),
  getAuditExportUrl: (format: "json" | "csv", params: AuditLogQuery = {}) => {
    const qs = new URLSearchParams();
    qs.set("format", format);
    if (params.sessionId) qs.set("session_id", params.sessionId);
    if (params.operationType) qs.set("operation_type", params.operationType);
    if (params.riskLevel) qs.set("risk_level", params.riskLevel);
    if (params.result) qs.set("result", params.result);
    if (params.search) qs.set("search", params.search);
    return `/api/audit/export?${qs.toString()}`;
  },

  // Chat proxy (v2)
  getChatModels: () =>
    fetchJSON<{ data?: Array<{ id: string }>; models?: Array<{ id: string }> }>("/api/chat/models"),

  // Session search (FTS5)
  searchSessions: (q: string) =>
    fetchJSON<SessionSearchResponse>(`/api/sessions/search?q=${encodeURIComponent(q)}`),

  // OAuth provider management
  getOAuthProviders: () =>
    fetchJSON<OAuthProvidersResponse>("/api/providers/oauth"),
  disconnectOAuthProvider: async (providerId: string) => {
    const token = await getSessionToken();
    return fetchJSON<{ ok: boolean; provider: string }>(
      `/api/providers/oauth/${encodeURIComponent(providerId)}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      },
    );
  },
  startOAuthLogin: async (providerId: string) => {
    const token = await getSessionToken();
    return fetchJSON<OAuthStartResponse>(
      `/api/providers/oauth/${encodeURIComponent(providerId)}/start`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: "{}",
      },
    );
  },
  submitOAuthCode: async (providerId: string, sessionId: string, code: string) => {
    const token = await getSessionToken();
    return fetchJSON<OAuthSubmitResponse>(
      `/api/providers/oauth/${encodeURIComponent(providerId)}/submit`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ session_id: sessionId, code }),
      },
    );
  },
  pollOAuthSession: (providerId: string, sessionId: string) =>
    fetchJSON<OAuthPollResponse>(
      `/api/providers/oauth/${encodeURIComponent(providerId)}/poll/${encodeURIComponent(sessionId)}`,
    ),
  cancelOAuthSession: async (sessionId: string) => {
    const token = await getSessionToken();
    return fetchJSON<{ ok: boolean }>(
      `/api/providers/oauth/sessions/${encodeURIComponent(sessionId)}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      },
    );
  },

  // Dashboard plugins
  getPlugins: () =>
    fetchJSON<PluginManifestResponse[]>("/api/dashboard/plugins"),
  rescanPlugins: () =>
    fetchJSON<{ ok: boolean; count: number }>("/api/dashboard/plugins/rescan"),

  // Dashboard themes
  getThemes: () =>
    fetchJSON<DashboardThemesResponse>("/api/dashboard/themes"),
  setTheme: (name: string) =>
    fetchJSON<{ ok: boolean; theme: string }>("/api/dashboard/theme", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    }),
};

export interface PlatformStatus {
  error_code?: string;
  error_message?: string;
  state: string;
  updated_at: string;
}

export interface StatusResponse {
  active_sessions: number;
  total_sessions: number;
  config_path: string;
  config_version: number;
  env_path: string;
  gateway_exit_reason: string | null;
  gateway_health_url: string | null;
  gateway_pid: number | null;
  gateway_platforms: Record<string, PlatformStatus>;
  gateway_running: boolean;
  gateway_state: string | null;
  gateway_updated_at: string | null;
  hermes_home: string;
  latest_config_version: number;
  release_date: string;
  version: string;
}

export interface SessionInfo {
  id: string;
  source: string | null;
  model: string | null;
  title: string | null;
  started_at: number;
  ended_at: number | null;
  last_active: number;
  is_active: boolean;
  message_count: number;
  tool_call_count: number;
  input_tokens: number;
  output_tokens: number;
  preview: string | null;
}

export interface PaginatedSessions {
  sessions: SessionInfo[];
  total: number;
  limit: number;
  offset: number;
}

export interface EnvVarInfo {
  is_set: boolean;
  redacted_value: string | null;
  description: string;
  url: string | null;
  category: string;
  is_password: boolean;
  tools: string[];
  advanced: boolean;
}

export interface SessionMessage {
  role: "user" | "assistant" | "system" | "tool";
  content: string | null;
  tool_calls?: Array<{
    id: string;
    function: { name: string; arguments: string };
  }>;
  tool_name?: string;
  tool_call_id?: string;
  timestamp?: number;
}

export interface SessionMessagesResponse {
  session_id: string;
  messages: SessionMessage[];
}

export interface LogsResponse {
  file: string;
  lines: string[];
}

export interface AnalyticsDailyEntry {
  day: string;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  reasoning_tokens: number;
  estimated_cost: number;
  actual_cost: number;
  sessions: number;
}

export interface AnalyticsModelEntry {
  model: string;
  input_tokens: number;
  output_tokens: number;
  estimated_cost: number;
  sessions: number;
}

export interface AnalyticsSkillEntry {
  skill: string;
  view_count: number;
  manage_count: number;
  total_count: number;
  percentage: number;
  last_used_at: number | null;
}

export interface AnalyticsSkillsSummary {
  total_skill_loads: number;
  total_skill_edits: number;
  total_skill_actions: number;
  distinct_skills_used: number;
}

export interface AnalyticsResponse {
  daily: AnalyticsDailyEntry[];
  by_model: AnalyticsModelEntry[];
  totals: {
    total_input: number;
    total_output: number;
    total_cache_read: number;
    total_reasoning: number;
    total_estimated_cost: number;
    total_actual_cost: number;
    total_sessions: number;
  };
  skills: {
    summary: AnalyticsSkillsSummary;
    top_skills: AnalyticsSkillEntry[];
  };
}

export interface CronJob {
  id: string;
  name?: string;
  prompt: string;
  schedule: { kind: string; expr: string; display: string };
  schedule_display: string;
  enabled: boolean;
  state: string;
  deliver?: string;
  last_run_at?: string | null;
  next_run_at?: string | null;
  last_error?: string | null;
}

export interface SkillInfo {
  name: string;
  description: string;
  category: string;
  enabled: boolean;
}

export interface ToolsetInfo {
  name: string;
  label: string;
  description: string;
  enabled: boolean;
  configured: boolean;
  tools: string[];
}

export interface SkillReviewInfo {
  skill_id: string;
  skill_name: string;
  created_at: string;
  queue: string;
  auto_generation_ready: boolean;
  audit: {
    score: number;
    approved: boolean;
    line_count: number;
    issues: Array<{ type: string; message: string }>;
  };
}

export interface SkillDetailResponse {
  skill_name?: string;
  skill_id?: string;
  queue: string;
  path: string;
  content: string;
  created_at?: string;
  auto_generation_ready?: boolean;
  audit?: SkillReviewInfo["audit"];
}

export interface OsInfoResponse {
  hostname: string;
  kernel: string;
  platform: string;
  architecture: string;
  python_version: string;
  hermes_version: string;
  release_date: string;
  hermes_home: string;
  is_root: boolean;
  distro: {
    id: string;
    name: string;
    version: string;
    package_manager: string;
    service_manager: string;
  };
}

export interface OsMetricsResponse {
  timestamp: string;
  epoch: number;
  cpu: {
    percent: number;
    cores: number;
    load1: number;
    load5: number;
    load15: number;
  };
  memory: {
    total: number;
    available: number;
    used: number;
    percent: number;
    swap_total: number;
    swap_used: number;
    swap_percent: number;
  };
  disk: {
    total: number;
    used: number;
    free: number;
    percent: number;
    mounts: Array<{
      filesystem: string;
      mountpoint: string;
      total: number;
      used: number;
      free: number;
      percent: number;
    }>;
  };
  network: {
    rx_total: number;
    tx_total: number;
    rx_rate: number;
    tx_rate: number;
  };
  process_count: number;
  uptime_seconds: number;
}

export interface ProcessInfo {
  pid: number;
  ppid: number;
  user: string;
  cpu_percent: number;
  memory_percent: number;
  state: string;
  name: string;
  command: string;
}

export interface ServiceInfo {
  name: string;
  load: string;
  active: string;
  sub: string;
  description: string;
}

export interface ServiceListResponse {
  service_manager: string;
  items: ServiceInfo[];
}

export interface TaskStep {
  id: string;
  name: string;
  description: string;
  command: string;
  operation_type: string;
  status: string;
  retries: number;
  result: Record<string, unknown>;
  error: string;
  started_at?: string;
  completed_at?: string;
}

export interface TaskRecord {
  task_id: string;
  task_name: string;
  status: string;
  created_at: string;
  updated_at: string;
  max_retries: number;
  steps: TaskStep[];
  total_steps: number;
  completed_steps: number;
  failed_steps: number;
  running_steps: number;
  progress_percent: number;
}

export interface TaskTemplate {
  id: string;
  name: string;
  step_count: number;
  steps: TaskStep[];
}

export interface TasksResponse {
  items: TaskRecord[];
  templates: TaskTemplate[];
}

export interface TaskCreateRequest {
  task_name?: string;
  template_name?: string;
  steps?: Array<Partial<TaskStep>>;
}

export interface SecurityDecision {
  id: string;
  timestamp: string;
  status: string;
  command?: string;
  risk_level?: string;
  base_risk?: string;
  action?: string;
  explanation?: string;
  context?: Record<string, unknown>;
  source?: string;
  session_id?: string;
}

export interface SecurityRule {
  id: string;
  category: string;
  risk: string;
  description: string;
  mutating: boolean;
  enabled: boolean;
  patterns: string[];
}

export interface SecurityRulesResponse {
  risk_levels: Record<string, number>;
  decision_map: Record<string, string>;
  protected_paths: string[];
  rules: SecurityRule[];
}

export interface SecurityStatsResponse {
  total_decisions: number;
  pending_decisions: number;
  by_risk: Record<string, number>;
  by_status: Record<string, number>;
  rule_count: number;
  protected_path_count: number;
}

export interface AuditLogItem {
  id: string;
  source_file: string;
  source_line: number;
  timestamp: string;
  session_id: string;
  user_id: string;
  operation_type: string;
  input: Record<string, unknown>;
  output: Record<string, unknown> | string;
  result: string;
  risk_level: string;
  duration_ms: number;
  metadata: Record<string, unknown>;
}

export interface AuditLogQuery {
  page?: number;
  pageSize?: number;
  sessionId?: string;
  operationType?: string;
  riskLevel?: string;
  result?: string;
  search?: string;
}

export interface AuditLogsResponse {
  items: AuditLogItem[];
  total: number;
  page: number;
  page_size: number;
}

export interface SessionSearchResult {
  session_id: string;
  snippet: string;
  role: string | null;
  source: string | null;
  model: string | null;
  session_started: number | null;
}

export interface SessionSearchResponse {
  results: SessionSearchResult[];
}

// ── Model info types ──────────────────────────────────────────────────

export interface ModelInfoResponse {
  model: string;
  provider: string;
  auto_context_length: number;
  config_context_length: number;
  effective_context_length: number;
  capabilities: {
    supports_tools?: boolean;
    supports_vision?: boolean;
    supports_reasoning?: boolean;
    context_window?: number;
    max_output_tokens?: number;
    model_family?: string;
  };
}

// ── OAuth provider types ────────────────────────────────────────────────

export interface OAuthProviderStatus {
  logged_in: boolean;
  source?: string | null;
  source_label?: string | null;
  token_preview?: string | null;
  expires_at?: string | null;
  has_refresh_token?: boolean;
  last_refresh?: string | null;
  error?: string;
}

export interface OAuthProvider {
  id: string;
  name: string;
  /** "pkce" (browser redirect + paste code), "device_code" (show code + URL),
   *  or "external" (delegated to a separate CLI like Claude Code or Qwen). */
  flow: "pkce" | "device_code" | "external";
  cli_command: string;
  docs_url: string;
  status: OAuthProviderStatus;
}

export interface OAuthProvidersResponse {
  providers: OAuthProvider[];
}

/** Discriminated union — the shape of /start depends on the flow. */
export type OAuthStartResponse =
  | {
      session_id: string;
      flow: "pkce";
      auth_url: string;
      expires_in: number;
    }
  | {
      session_id: string;
      flow: "device_code";
      user_code: string;
      verification_url: string;
      expires_in: number;
      poll_interval: number;
    };

export interface OAuthSubmitResponse {
  ok: boolean;
  status: "approved" | "error";
  message?: string;
}

export interface OAuthPollResponse {
  session_id: string;
  status: "pending" | "approved" | "denied" | "expired" | "error";
  error_message?: string | null;
  expires_at?: number | null;
}

// ── Dashboard theme types ──────────────────────────────────────────────

export interface DashboardThemeSummary {
  description: string;
  label: string;
  name: string;
}

export interface DashboardThemesResponse {
  active: string;
  themes: DashboardThemeSummary[];
}

// ── Dashboard plugin types ─────────────────────────────────────────────

export interface PluginManifestResponse {
  name: string;
  label: string;
  description: string;
  icon: string;
  version: string;
  tab: { path: string; position: string };
  entry: string;
  css?: string | null;
  has_api: boolean;
  source: string;
}
