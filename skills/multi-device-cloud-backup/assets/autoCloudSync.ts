// 通用「保存即备份」自动推送引擎（依赖注入，零框架依赖）。
// 接入：initAutoCloudSync({ hasSession, collectPayload, mergeMissing?, reloadUI? })
// 约定：所有数据变更（建/改/删/导入）后调用 requestAutoCloudSync()。
import {
  SyncApiError,
  clearCloudAuth,
  cloudPull,
  cloudPush,
  cloudStatus,
  getCloudToken,
  getLastSyncedAt,
  setLastSyncedAt,
  type BackupPayload,
} from './syncService';

export type AutoSyncEvent =
  | { ok: true }
  | { ok: false; reason: 'need-login' }
  | { ok: false; reason: 'conflict' }
  | { ok: false; reason: 'error'; message: string };

export interface AutoSyncDeps {
  /** 当前本地应用是否有登录会话 */
  hasSession: () => boolean;
  /** 收集全量备份 payload（当前用户数据 + 公共数据） */
  collectPayload: () => Promise<BackupPayload>;
  /**
   * 409 冲突自愈：把云端独有记录合并进本地存储，返回是否成功。
   * 不提供时 409 直接暂停自动备份（安全默认，绝不静默覆盖云端）。
   */
  mergeMissing?: (cloudPayload: BackupPayload) => Promise<boolean>;
  /** 合并后刷新 UI 数据（如 loadAll / loadPrompts） */
  reloadUI?: () => Promise<void>;
}

const DEBOUNCE_MS = 800;

let deps: AutoSyncDeps | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let inFlight = false;
let pendingAfterFlight = false;
let paused = false;
let listener: ((e: AutoSyncEvent) => void) | null = null;

export function initAutoCloudSync(d: AutoSyncDeps): void {
  deps = d;
}

export function onAutoCloudSync(fn: (e: AutoSyncEvent) => void): () => void {
  listener = fn;
  return () => {
    if (listener === fn) listener = null;
  };
}

export function isAutoCloudSyncPaused(): boolean {
  return paused;
}

/** 手动同步（推送/恢复）或重新登录云端成功后调用，解除暂停 */
export function resumeAutoCloudSync(): void {
  paused = false;
}

export function requestAutoCloudSync(): void {
  if (!deps || paused) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void runAutoCloudSync();
  }, DEBOUNCE_MS);
}

/** 409 自愈：拉取云端 → 合并本地缺失 → 重新收集 → force 重推 */
async function resolveConflictAndPush(): Promise<boolean> {
  if (!deps?.mergeMissing) return false;
  try {
    const { payload: cloudPayload } = await cloudPull();
    const merged = await deps.mergeMissing(cloudPayload);
    if (merged && deps.reloadUI) await deps.reloadUI();
    const payload = await deps.collectPayload();
    const r = await cloudPush(payload, null, true);
    setLastSyncedAt(r.updatedAt);
    return true;
  } catch {
    return false;
  }
}

async function runAutoCloudSync(): Promise<void> {
  if (!deps) return;
  if (inFlight) {
    pendingAfterFlight = true;
    return;
  }
  inFlight = true;
  try {
    if (!deps.hasSession() || !getCloudToken()) {
      listener?.({ ok: false, reason: 'need-login' });
      return;
    }

    // 校验云端登录态
    try {
      await cloudStatus();
    } catch (e) {
      if (e instanceof SyncApiError && e.status === 401) {
        clearCloudAuth();
        listener?.({ ok: false, reason: 'need-login' });
      } else if (e instanceof SyncApiError && e.status === 0) {
        listener?.({ ok: false, reason: 'error', message: '无法连接云端服务，本次变更未备份到云端' });
      } else {
        listener?.({ ok: false, reason: 'error', message: e instanceof Error ? e.message : '云端登录态校验失败' });
      }
      return;
    }

    const payload = await deps.collectPayload();
    try {
      const r = await cloudPush(payload, getLastSyncedAt(), false);
      setLastSyncedAt(r.updatedAt);
      listener?.({ ok: true });
    } catch (e) {
      if (e instanceof SyncApiError && e.status === 401) {
        clearCloudAuth();
        listener?.({ ok: false, reason: 'need-login' });
      } else if (e instanceof SyncApiError && e.status === 409) {
        // 云端有比本地上次同步更新的数据：自动合并修复后强制推送，
        // 让「保存即备份」不中断；仅当自动修复也失败时才暂停并提示
        const resolved = await resolveConflictAndPush();
        if (resolved) {
          listener?.({ ok: true });
        } else {
          paused = true;
          listener?.({ ok: false, reason: 'conflict' });
        }
      } else {
        listener?.({ ok: false, reason: 'error', message: e instanceof Error ? e.message : '云端备份失败' });
      }
    }
  } finally {
    inFlight = false;
    if (pendingAfterFlight) {
      pendingAfterFlight = false;
      if (!paused) requestAutoCloudSync();
    }
  }
}
