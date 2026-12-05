// 本地登录成功后的云端同名账号检查（依赖注入）。
// 原则：任何云端异常都静默跳过，永不阻塞本地登录。
import {
  cloudLogin,
  cloudPull,
  cloudStatus,
  setCloudSession,
  type BackupPayload,
} from './syncService';

export interface PostLoginDeps {
  /** 收集本地全量数据（与 collectPayload 相同口径） */
  collectLocal: () => Promise<BackupPayload>;
  /** 判断本设备该账号是否无任何数据（首次换机） */
  isLocalEmpty: (payload: BackupPayload) => boolean;
  /** 计算本地与云端差异；details 交给 onDiff 渲染（可用 syncDiff.ts 聚合） */
  computeDiff: (local: BackupPayload, cloud: BackupPayload) => { isEmpty: boolean; details?: unknown };
  /** 直接恢复云端数据到本地：导入 + setLastSyncedAt(updatedAt)；返回是否成功（导入校验失败/被拒绝时返回 false） */
  restorePayload: (payload: BackupPayload, updatedAt: number) => Promise<boolean>;
  /** 存在差异时打开差异确认弹窗 */
  onDiff: (details: unknown, cloudUsername: string) => void;
}

export async function postLoginCloudCheck(
  deps: PostLoginDeps,
  username: string,
  password: string,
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

    const local = await deps.collectLocal();
    const pulled = await cloudPull();

    if (deps.isLocalEmpty(local)) {
      // 本设备该账号无任何数据（首次换机登录）：直接恢复，无需二次确认
      const ok = await deps.restorePayload(pulled.payload, pulled.updatedAt);
      if (!ok) {
        // 自动恢复失败（如云端 payload 存在结构性损坏）：降级到差异明细弹窗，让用户查看并手动决定
        const { details } = deps.computeDiff(local, pulled.payload);
        deps.onDiff(details, username);
      }
      return;
    }

    const { isEmpty, details } = deps.computeDiff(local, pulled.payload);
    if (isEmpty) return;

    deps.onDiff(details, username);
  } catch {
    // 云端异常不阻塞本地登录
  }
}
