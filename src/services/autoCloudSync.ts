import { db } from '@/db';
import { getSessionUser } from '@/store/authStore';
import { PUBLIC_USER_ID } from '@/constants';
import useAppStore from '@/store/useAppStore';
import type { ExportData } from '@/types';
import {
  SyncApiError,
  clearCloudAuth,
  cloudPull,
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
  const [scenes, prompts, allVersions] = await Promise.all([
    u ? db.scenes.where('userId').anyOf([u.id, PUBLIC_USER_ID]).toArray() : db.scenes.toArray(),
    u ? db.prompts.where('userId').anyOf([u.id, PUBLIC_USER_ID]).toArray() : db.prompts.toArray(),
    db.versions.toArray(),
  ]);
  // 只带上属于本批提示词的历史版本，避免孤儿版本（提示词已删除/属其他账号）进入云端造成 payload 不一致
  const promptIds = new Set(prompts.map((p) => p.id));
  const versions = allVersions.filter((v) => promptIds.has(v.promptId));
  return { version: '1.0', exportedAt: new Date().toISOString(), scenes, prompts, versions };
}

async function resolveConflictAndPush(): Promise<boolean> {
  try {
    const { payload: cloudPayload } = await cloudPull();
    const u = getSessionUser();
    const [localScenes, localPrompts, localVersions] = await Promise.all([
      u ? db.scenes.where('userId').anyOf([u.id, PUBLIC_USER_ID]).toArray() : db.scenes.toArray(),
      u ? db.prompts.where('userId').anyOf([u.id, PUBLIC_USER_ID]).toArray() : db.prompts.toArray(),
      db.versions.toArray(),
    ]);
    const sceneIds = new Set(localScenes.map((r) => r.id));
    const promptIds = new Set(localPrompts.map((r) => r.id));
    const versionIds = new Set(localVersions.map((r) => r.id));
    const missingScenes = cloudPayload.scenes.filter((s) => !sceneIds.has(s.id));
    const missingPrompts = cloudPayload.prompts.filter((p) => !promptIds.has(p.id));
    // 云端 payload 可能含孤儿版本（历史污染）：只合并「本地已有或本次要补的提示词」对应的版本
    const mergedPromptIds = new Set([...promptIds, ...missingPrompts.map((p) => p.id)]);
    const missingVersions = cloudPayload.versions.filter(
      (v) => !versionIds.has(v.id) && mergedPromptIds.has(v.promptId)
    );

    if (missingScenes.length > 0 || missingPrompts.length > 0 || missingVersions.length > 0) {
      await db.transaction('rw', db.scenes, db.prompts, db.versions, async () => {
        if (missingScenes.length > 0) await db.scenes.bulkPut(missingScenes);
        if (missingPrompts.length > 0) await db.prompts.bulkPut(missingPrompts);
        if (missingVersions.length > 0) await db.versions.bulkPut(missingVersions);
      });
      const app = useAppStore.getState();
      void app.loadAll();
      void app.loadPrompts();
    }

    const payload = await collectPayload();
    const r = await cloudPush(payload, null, true);
    setLastSyncedAt(r.updatedAt);
    return true;
  } catch {
    return false;
  }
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
        // 云端有比本地上次同步更新的数据：自动拉取云端数据、合并本地缺失的记录后强制推送，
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
