import { db } from '@/db';
import type { Scene } from '@/types';
import { generateId } from '@/utils/helpers';
import { PUBLIC_USER_ID } from '@/constants';
import { deriveKey, encryptSecret, generateSalt, SCENE_SENTINEL } from '@/services/cryptoService';

/** 启用场景加密：生成盐、用密码加密哨兵常量，场景密码本身不落盘 */
export async function enableSceneEncryption(sceneId: string, password: string, userId?: string): Promise<void> {
  if (password.length < 6) throw new Error('密码至少需要 6 个字符');
  const scene = await db.scenes.get(sceneId);
  if (!scene) return;
  if (userId && scene.userId !== userId && scene.userId !== PUBLIC_USER_ID) throw new Error('无权操作此场景');
  const salt = generateSalt();
  const key = await deriveKey(password, salt);
  const cipher = await encryptSecret(SCENE_SENTINEL, key);
  await db.scenes.where('id').equals(sceneId).modify((s) => {
    s.encrypted = true;
    s.salt = salt;
    s.cipher = cipher;
    s.updatedAt = Date.now();
  });
}

/** 解除场景加密：仅关闭开关，已加密的提示词保持加密状态不变 */
export async function disableSceneEncryption(sceneId: string, userId?: string): Promise<void> {
  const scene = await db.scenes.get(sceneId);
  if (!scene) return;
  if (userId && scene.userId !== userId && scene.userId !== PUBLIC_USER_ID) throw new Error('无权操作此场景');
  await db.scenes.where('id').equals(sceneId).modify((s) => {
    s.encrypted = false;
    delete s.salt;
    delete s.cipher;
    s.updatedAt = Date.now();
  });
}

export async function getScenes(userId: string): Promise<Scene[]> {
  return db.scenes
    .where('userId')
    .anyOf([userId, PUBLIC_USER_ID])
    .sortBy('sortOrder');
}

export async function getScene(id: string, userId?: string): Promise<Scene | undefined> {
  const scene = await db.scenes.get(id);
  if (scene && userId && scene.userId !== userId && scene.userId !== PUBLIC_USER_ID) return undefined;
  return scene;
}

export async function createScene(data: Omit<Scene, 'id' | 'createdAt' | 'updatedAt'>, userId: string): Promise<Scene> {
  const now = Date.now();
  const scene: Scene = {
    ...data,
    id: generateId(),
    userId,
    createdAt: now,
    updatedAt: now,
  };
  await db.scenes.add(scene);
  return scene;
}

export async function updateScene(id: string, data: Partial<Omit<Scene, 'id' | 'createdAt'>>): Promise<void> {
  await db.scenes.update(id, { ...data, updatedAt: Date.now() });
}

export async function deleteScene(id: string, userId?: string): Promise<void> {
  if (userId) {
    const scene = await db.scenes.get(id);
    if (!scene) return;
    if (scene.userId !== userId) throw new Error('无权删除此场景');
  }
  await db.transaction('rw', db.scenes, db.prompts, db.versions, async () => {
    const promptsToDelete = await db.prompts.where('sceneId').equals(id).toArray();
    const promptIds = promptsToDelete.map((p) => p.id);

    if (promptIds.length > 0) {
      await db.versions.where('promptId').anyOf(promptIds).delete();
      await db.prompts.where('sceneId').equals(id).delete();
    }
    await db.scenes.delete(id);
  });
}