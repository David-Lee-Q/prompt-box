import type { ExportData, Prompt, Scene } from '@/types';

export interface PromptVersionPair {
  name: string;
  localUpdatedAt: number;
  cloudUpdatedAt: number;
}

export interface SyncDiff {
  cloudOnlyScenes: Scene[];
  localOnlyScenes: Scene[];
  cloudOnlyPrompts: Prompt[];
  localOnlyPrompts: Prompt[];
  cloudNewerPrompts: PromptVersionPair[];
  localNewerPrompts: PromptVersionPair[];
  isEmpty: boolean;
}

/**
 * 按记录 id 比对本地与云端数据：
 * - 集合差：云端独有（恢复后新增）/ 本地独有（保留本地，不受恢复影响）
 * - 共同 id 按 updatedAt 比对：云端更新（恢复后覆盖本地）/ 本地更新（恢复会丢失该本地改动，需重点警示）
 */
export function computeSyncDiff(local: ExportData, cloud: ExportData): SyncDiff {
  const localSceneIds = new Set(local.scenes.map((s) => s.id));
  const cloudSceneIds = new Set(cloud.scenes.map((s) => s.id));
  const cloudOnlyScenes = cloud.scenes.filter((s) => !localSceneIds.has(s.id));
  const localOnlyScenes = local.scenes.filter((s) => !cloudSceneIds.has(s.id));

  const localPromptIds = new Set(local.prompts.map((p) => p.id));
  const cloudPromptIds = new Set(cloud.prompts.map((p) => p.id));
  const cloudOnlyPrompts = cloud.prompts.filter((p) => !localPromptIds.has(p.id));
  const localOnlyPrompts = local.prompts.filter((p) => !cloudPromptIds.has(p.id));

  const localById = new Map(local.prompts.map((p) => [p.id, p]));
  const cloudNewerPrompts: PromptVersionPair[] = [];
  const localNewerPrompts: PromptVersionPair[] = [];
  for (const cp of cloud.prompts) {
    const lp = localById.get(cp.id);
    if (!lp) continue;
    const lu = lp.updatedAt || 0;
    const cu = cp.updatedAt || 0;
    if (cu > lu) {
      cloudNewerPrompts.push({ name: cp.name, localUpdatedAt: lu, cloudUpdatedAt: cu });
    } else if (lu > cu) {
      localNewerPrompts.push({ name: lp.name, localUpdatedAt: lu, cloudUpdatedAt: cu });
    }
  }

  return {
    cloudOnlyScenes,
    localOnlyScenes,
    cloudOnlyPrompts,
    localOnlyPrompts,
    cloudNewerPrompts,
    localNewerPrompts,
    isEmpty:
      cloudOnlyScenes.length === 0 &&
      localOnlyScenes.length === 0 &&
      cloudOnlyPrompts.length === 0 &&
      localOnlyPrompts.length === 0 &&
      cloudNewerPrompts.length === 0 &&
      localNewerPrompts.length === 0,
  };
}
