import { db } from '@/db';
import { getSessionUser } from '@/store/authStore';
import { PUBLIC_USER_ID } from '@/constants';
import type { ExportData } from '@/types';
import {
  SyncApiError,
  clearCloudAuth,
  cloudPush,
  cloudStatus,
  getCloudToken,
  getLastSyncedAt,
  setLastSyncedAt,
} from './syncService';

export type AutoSyncEvent =
  | { ok: true }
  | { ok: false; reason: 'need-login' }
  | { ok: false; reason: 'conflict' }
  | { ok: false; reason: 'error'; message: string };

const DEBOUNCE_MS = 800;

let timer: ReturnType<typeof setTimeout> | null = null;
let inFlight = false;
let pendingAfterFlight = false;
let paused = false;
let listener: ((e: AutoSyncEvent) => void) | null = null;

export function onAutoCloudSync(fn: (e: AutoSyncEvent) => void): () => void {
  listener = fn;
  return () => {
    if (listener === fn) listener = null;
  };
}

export function isAutoCloudSyncPaused(): boolean {
  return paused;
}

/** 手动同步（数据管理页推送/恢复）或重新登录云端成功后调用，解除暂停 */
export function resumeAutoCloudSync(): void {
  paused = false;
}

/** 提示词/场景发生变动后调用，800ms 防抖后自动推送云端备份 */
export function requestAutoCloudSync(): void {
  if (paused) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void runAutoCloudSync();
  }, DEBOUNCE_MS);
}

async function collectPayload(): Promise<ExportData> {
  const u = getSessionUser();
  const [scenes, prompts, versions] = await Promise.all([
    u ? db.scenes.where('userId').anyOf([u.id, PUBLIC_USER_ID]).toArray() : db.scenes.toArray(),
    u ? db.prompts.where('userId').anyOf([u.id, PUBLIC_USER_ID]).toArray() : db.prompts.toArray(),
    db.versions.toArray(),
  ]);
  return { version: '1.0', exportedAt: new Date().toISOString(), scenes, prompts, versions };
}

async function runAutoCloudSync(): Promise<void> {
  if (inFlight) {
    pendingAfterFlight = true;
    return;
  }
  inFlight = true;
  try {
    if (!getSessionUser() || !getCloudToken()) {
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

    const payload = await collectPayload();
    try {
      const r = await cloudPush(payload, getLastSyncedAt(), false);
      setLastSyncedAt(r.updatedAt);
      listener?.({ ok: true });
    } catch (e) {
      if (e instanceof SyncApiError && e.status === 401) {
        clearCloudAuth();
        listener?.({ ok: false, reason: 'need-login' });
      } else if (e instanceof SyncApiError && e.status === 409) {
        // 云端有比本地上次同步更新的数据，暂停自动备份，避免覆盖其他设备的改动
        paused = true;
        listener?.({ ok: false, reason: 'conflict' });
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
