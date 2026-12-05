// 通用多端数据差异计算（纯函数、零依赖）。
// 记录须有稳定 id；有 updatedAt（毫秒时间戳）才能参与「谁更新」比较。

export interface DiffableRecord {
  id: string;
  name?: string;
  updatedAt?: number;
}

export interface VersionPair {
  name: string;
  localUpdatedAt: number;
  cloudUpdatedAt: number;
}

export interface SetDiff<T extends DiffableRecord> {
  /** 云端独有：恢复后新增到本地 */
  cloudOnly: T[];
  /** 本地独有：保留在本地，不受恢复影响 */
  localOnly: T[];
  /** 共同 id 中云端比本地新：恢复后更新为云端版本 */
  cloudNewer: VersionPair[];
  /** 共同 id 中本地比云端新：恢复将覆盖这些本地改动（损失风险，UI 需红色警示） */
  localNewer: VersionPair[];
  isEmpty: boolean;
}

export function computeSetDiff<T extends DiffableRecord>(local: T[], cloud: T[]): SetDiff<T> {
  const localIds = new Set(local.map((r) => r.id));
  const cloudIds = new Set(cloud.map((r) => r.id));
  const cloudOnly = cloud.filter((r) => !localIds.has(r.id));
  const localOnly = local.filter((r) => !cloudIds.has(r.id));

  const localById = new Map(local.map((r) => [r.id, r]));
  const cloudNewer: VersionPair[] = [];
  const localNewer: VersionPair[] = [];
  for (const cr of cloud) {
    const lr = localById.get(cr.id);
    if (!lr) continue;
    const lu = lr.updatedAt || 0;
    const cu = cr.updatedAt || 0;
    if (cu > lu) {
      cloudNewer.push({ name: cr.name ?? cr.id, localUpdatedAt: lu, cloudUpdatedAt: cu });
    } else if (lu > cu) {
      localNewer.push({ name: lr.name ?? lr.id, localUpdatedAt: lu, cloudUpdatedAt: cu });
    }
  }

  return {
    cloudOnly,
    localOnly,
    cloudNewer,
    localNewer,
    isEmpty:
      cloudOnly.length === 0 &&
      localOnly.length === 0 &&
      cloudNewer.length === 0 &&
      localNewer.length === 0,
  };
}

/** 多集合差异聚合：全部集合无差异才返回 true */
export function allDiffSetsEmpty(diffs: Array<{ isEmpty: boolean }>): boolean {
  return diffs.every((d) => d.isEmpty);
}
