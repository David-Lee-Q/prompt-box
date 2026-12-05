import { db } from '@/db';
import { PUBLIC_USER_ID } from '@/constants';
import type { ExportData } from '@/types';
import {
  cloudLogin,
  cloudPull,
  cloudStatus,
  setCloudSession,
  setLastSyncedAt,
} from './syncService';
import { computeSyncDiff } from './syncDiff';
import { importData } from '@/utils/export-import';
import useAppStore from '@/store/useAppStore';
import useSyncDiffStore from '@/store/syncDiffStore';

export async function collectLocalPayload(userId: string): Promise<ExportData> {
  const [scenes, prompts, allVersions] = await Promise.all([
    db.scenes.where('userId').anyOf([userId, PUBLIC_USER_ID]).toArray(),
    db.prompts.where('userId').anyOf([userId, PUBLIC_USER_ID]).toArray(),
    db.versions.toArray(),
  ]);
  // 只带上属于本批提示词的历史版本，避免孤儿版本进入差异对比/云端 payload
  const promptIds = new Set(prompts.map((p) => p.id));
  const versions = allVersions.filter((v) => promptIds.has(v.promptId));
  return { version: '1.0', exportedAt: new Date().toISOString(), scenes, prompts, versions };
}

/**
 * 登录/注册成功后的云端同名账号检查：
 * 1. 静默尝试云端同名账号登录（已有 token 时跳过），失败（无账号/密码不一致/服务不可达）一律静默
 * 2. 云端有数据且与本地存在差异 → 打开差异明细弹窗，由用户决定是否从云端恢复
 * 任何异常都不阻塞本地登录。
 */
export async function postLoginCloudCheck(
  username: string,
  password: string,
  userId: string,
  existingToken?: string,
): Promise<void> {
  try {
    if (existingToken) {
      setCloudSession(existingToken, username);
    } else {
      const cloud = await cloudLogin(username, password);
      setCloudSession(cloud.token, cloud.username);
    }

    const status = await cloudStatus();
    if (!status.hasData) return;

    const local = await collectLocalPayload(userId);
    const pulled = await cloudPull();
    const diff = computeSyncDiff(local, pulled.payload);
    if (diff.isEmpty) return;

    if (local.scenes.length === 0 && local.prompts.length === 0) {
      // 本设备该账号无任何数据（首次换机登录）：直接恢复，无需二次确认
      if (pulled.payload && (pulled.payload.scenes.length > 0 || pulled.payload.prompts.length > 0)) {
        const result = await importData(JSON.stringify(pulled.payload), 'overwrite', userId);
        if (result.success) {
          setLastSyncedAt(pulled.updatedAt);
          const app = useAppStore.getState();
          void app.loadAll();
          void app.loadPrompts();
        } else {
          // 自动恢复失败：降级到差异明细弹窗，让用户查看云端数据并手动决定
          useSyncDiffStore.getState().open(diff, username);
        }
      }
      return;
    }

    useSyncDiffStore.getState().open(diff, username);
  } catch {
    // 云端异常不阻塞本地登录
  }
}
