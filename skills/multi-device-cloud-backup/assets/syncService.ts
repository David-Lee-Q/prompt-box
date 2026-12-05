// 通用多端备份客户端 API。
// 接入时修改：STORAGE_PREFIX（localStorage key 前缀）、API_BASE（后端代理前缀）。
// 依赖：浏览器 fetch + CompressionStream（不支持时自动跳过压缩）。

const STORAGE_PREFIX = 'my-app';
const API_BASE = '/api/sync';

const TOKEN_KEY = `${STORAGE_PREFIX}-cloud-token`;
const USERNAME_KEY = `${STORAGE_PREFIX}-cloud-username`;
const LAST_SYNC_KEY = `${STORAGE_PREFIX}-cloud-last-sync`;

export type BackupPayload = Record<string, unknown>;

export class SyncApiError extends Error {
  status: number;
  serverUpdatedAt?: number;
  constructor(message: string, status: number, serverUpdatedAt?: number) {
    super(message);
    this.name = 'SyncApiError';
    this.status = status; // 0 = 网络失败（服务不可达）
    this.serverUpdatedAt = serverUpdatedAt;
  }
}

export interface CloudStatus {
  username: string;
  hasData: boolean;
  updatedAt: number | null;
  [key: string]: unknown;
}

export interface PullResult {
  payload: BackupPayload;
  updatedAt: number;
  version: number;
}

export function getCloudToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function getCloudUsername(): string | null {
  return localStorage.getItem(USERNAME_KEY);
}

export function setCloudSession(token: string, username: string) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USERNAME_KEY, username);
}

/** 用户主动退出云端：连同步基准一起清 */
export function clearCloudSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USERNAME_KEY);
  localStorage.removeItem(LAST_SYNC_KEY);
}

/** 登录态失效（token 过期/无效）：只清凭据，保留 last-sync 作为重新登录后的同步基准 */
export function clearCloudAuth() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USERNAME_KEY);
}

export function getLastSyncedAt(): number | null {
  const raw = localStorage.getItem(LAST_SYNC_KEY);
  const n = raw ? Number(raw) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function setLastSyncedAt(ts: number) {
  localStorage.setItem(LAST_SYNC_KEY, String(ts));
}

/** 用浏览器原生 CompressionStream 压缩请求体，降低中转代理对大体积/敏感内容的拦截概率 */
async function maybeGzip(body: string): Promise<{ body: BodyInit; encoding?: string }> {
  if (typeof CompressionStream === 'undefined') return { body };
  try {
    const compressed = new Blob([new TextEncoder().encode(body)])
      .stream()
      .pipeThrough(new CompressionStream('gzip'));
    const buf = await new Response(compressed).arrayBuffer();
    return { body: new Uint8Array(buf), encoding: 'gzip' };
  } catch {
    return { body };
  }
}

/** 失败时把原始响应上报到后端，便于排查中转代理层的拦截（best-effort，失败静默） */
function captureDebug(path: string, status: number, rawBody: string) {
  fetch(`${API_BASE}/debug/capture`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path, status, body: rawBody.slice(0, 2000), at: Date.now() }),
  }).catch(() => {});
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const token = getCloudToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let body: BodyInit | undefined = init.body ?? undefined;
  if (typeof body === 'string') {
    const gz = await maybeGzip(body);
    body = gz.body;
    if (gz.encoding) headers['X-Body-Encoding'] = gz.encoding;
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, { ...init, headers, body });
  } catch {
    throw new SyncApiError('无法连接云端服务，请刷新页面后重试', 0);
  }

  const text = await res.text();
  let parsed: { error?: string; serverUpdatedAt?: number } & T;
  try {
    parsed = text ? (JSON.parse(text) as typeof parsed) : ({} as typeof parsed);
  } catch {
    parsed = {} as typeof parsed;
  }

  if (!res.ok) {
    captureDebug(path, res.status, text);
    throw new SyncApiError(
      parsed.error || `请求失败（${res.status}）`,
      res.status,
      parsed.serverUpdatedAt
    );
  }
  return parsed;
}

export function cloudRegister(username: string, password: string) {
  return request<{ token: string; username: string }>('/register', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
}

export function cloudLogin(username: string, password: string) {
  return request<{ token: string; username: string }>('/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
}

export function cloudStatus() {
  return request<CloudStatus>('/status');
}

export function cloudPull() {
  return request<PullResult>('/pull');
}

export function cloudPush(payload: BackupPayload, baseUpdatedAt: number | null, force = false) {
  return request<{ updatedAt: number; version: number }>('/push', {
    method: 'POST',
    body: JSON.stringify({ payload, baseUpdatedAt, force }),
  });
}
