import { db } from '@/db';
import type { Prompt } from '@/types';
import { generateNextVersion } from '@/utils/version';
import { generateId } from '@/utils/helpers';
import { extractVariables } from '@/utils/variables';
import { PUBLIC_USER_ID } from '@/constants';
import { deriveKey, encryptSecret, decryptSecret, generateSalt } from '@/services/cryptoService';

async function assertPromptAccess(promptId: string, userId?: string): Promise<Prompt> {
  const prompt = await db.prompts.get(promptId);
  if (!prompt) throw new Error('提示词不存在');
  if (userId && prompt.userId !== userId) throw new Error('无权操作');
  return prompt;
}

function matchUserId(userId: string, recordUserId: string): boolean {
  return recordUserId === userId || recordUserId === PUBLIC_USER_ID;
}

export async function getPromptsByScene(sceneId: string, userId: string): Promise<Prompt[]> {
  return db.prompts
    .where('sceneId')
    .equals(sceneId)
    .filter((p) => matchUserId(userId, p.userId))
    .reverse()
    .sortBy('updatedAt');
}

export async function getPrompt(id: string, userId?: string): Promise<Prompt | undefined> {
  const prompt = await db.prompts.get(id);
  if (prompt && userId && !matchUserId(userId, prompt.userId)) return undefined;
  return prompt;
}

export async function getStarredPrompts(userId: string): Promise<Prompt[]> {
  return db.prompts
    .filter((p) => p.isStarred && matchUserId(userId, p.userId))
    .toArray()
    .then((results) => results.sort((a, b) => b.updatedAt - a.updatedAt));
}

export async function getAllPrompts(userId: string): Promise<Prompt[]> {
  return db.prompts.where('userId').anyOf([userId, PUBLIC_USER_ID]).toArray();
}

export async function savePrompt(
  prompt: Partial<Prompt> & { sceneId: string; name: string },
  changeLog: string = '更新内容',
  userId: string,
) {
  return db.transaction('rw', db.scenes, db.prompts, db.versions, async () => {
    const now = Date.now();

    // Validate sceneId exists to prevent orphan prompts
    const scene = await db.scenes.get(prompt.sceneId);
    if (!scene) throw new Error('场景不存在');

    if (prompt.id) {
      const existingPrompt = await db.prompts.get(prompt.id);
      if (!existingPrompt) throw new Error('提示词不存在');

      const updatedContent = prompt.content ?? existingPrompt.content;
      // 加密提示词的 content 是密文，变量需由调用方基于明文传入
      const variables = prompt.variables ?? extractVariables(updatedContent);
      const contentChanged = updatedContent !== existingPrompt.content;
      const metaChanged = prompt.name !== undefined && prompt.name !== existingPrompt.name
        || prompt.sceneId !== undefined && prompt.sceneId !== existingPrompt.sceneId
        || prompt.description !== undefined && prompt.description !== existingPrompt.description;

      // Always persist name/scene/description changes (even without content change)
      if (metaChanged) {
        await db.prompts.update(prompt.id, {
          name: prompt.name,
          sceneId: prompt.sceneId,
          ...(prompt.description !== undefined ? { description: prompt.description } : {}),
          ...(contentChanged ? { content: updatedContent, variables, updatedAt: now } : {}),
        });
      } else if (contentChanged) {
        await db.prompts.update(prompt.id, {
          content: updatedContent,
          variables,
          updatedAt: now,
        });
      }
      // If neither content nor metadata changed → no DB write at all

      // 如果内容没有变化则不生成新版本
      if (!contentChanged) {
        const current = await db.prompts.get(prompt.id);
        return current!;
      }

      const lastVersion = await db.versions
        .where('promptId')
        .equals(prompt.id)
        .reverse()
        .sortBy('createdAt');

      const latestVersion = lastVersion[0];

      // 如果最新版本是 v1.0.0 空白初始版本，直接更新它而非创建新版本
      if (latestVersion && latestVersion.content === '' && latestVersion.isInitial) {
        await db.versions.update(latestVersion.id, {
          content: updatedContent,
          changeLog,
        });
        await db.prompts.update(prompt.id, { currentVersionId: latestVersion.id });
        return db.prompts.get(prompt.id)!;
      }

      const nextVersion = generateNextVersion(latestVersion?.version);

      const versionId = await db.versions.add({
        id: generateId(),
        promptId: prompt.id,
        version: nextVersion,
        content: updatedContent,
        changeLog,
        isProtected: false,
        isInitial: false,
        createdAt: now,
      });

      await db.prompts.update(prompt.id, { currentVersionId: versionId });
      const saved = await db.prompts.get(prompt.id);
      return { ...saved!, currentVersionId: versionId };
    } else {
      const id = generateId();
      const initialContent = prompt.content || '';
      const variables = prompt.variables ?? extractVariables(initialContent);
      await db.prompts.add({
        id,
        userId,
        sceneId: prompt.sceneId,
        name: prompt.name || '未命名提示词',
        description: prompt.description ?? '',
        content: initialContent,
        isStarred: false,
        currentVersionId: '',
        tags: [],
        notes: '',
        variables,
        createdAt: now,
        updatedAt: now,
        ...(prompt.encrypted && prompt.crypto ? { encrypted: true, crypto: prompt.crypto } : {}),
      });

      const versionId = await db.versions.add({
        id: generateId(),
        promptId: id,
        version: 'v1.0.0',
        content: initialContent,
        changeLog: '初始版本',
        isProtected: true,
        isInitial: true,
        createdAt: now,
      });

      await db.prompts.update(id, { currentVersionId: versionId });
      return db.prompts.get(id);
    }
  });
}

export async function deletePrompt(id: string, userId?: string): Promise<void> {
  if (userId) {
    const prompt = await db.prompts.get(id);
    if (prompt && prompt.userId !== userId) throw new Error('无权删除此提示词');
  }
  await db.transaction('rw', db.prompts, db.versions, async () => {
    await db.versions.where('promptId').equals(id).delete();
    await db.prompts.delete(id);
  });
}

export async function toggleStarPrompt(id: string, isStarred: boolean, userId?: string): Promise<void> {
  if (userId) {
    const prompt = await db.prompts.get(id);
    if (prompt && prompt.userId !== userId) throw new Error('无权操作');
  }
  await db.prompts.update(id, { isStarred });
}

export async function updatePromptTags(id: string, tags: string[], userId?: string): Promise<void> {
  if (userId) {
    const prompt = await db.prompts.get(id);
    if (prompt && prompt.userId !== userId) throw new Error('无权更新标签');
  }
  await db.prompts.update(id, { tags, updatedAt: Date.now() });
}

export async function updatePromptNotes(id: string, notes: string, userId?: string): Promise<void> {
  if (userId) {
    const prompt = await db.prompts.get(id);
    if (prompt && prompt.userId !== userId) throw new Error('无权更新备注');
  }
  await db.prompts.update(id, { notes, updatedAt: Date.now() });
}

export async function updatePromptScene(id: string, sceneId: string, userId?: string): Promise<void> {
  if (userId) {
    const prompt = await db.prompts.get(id);
    if (prompt && prompt.userId !== userId) throw new Error('无权移动提示词');
  }
  await db.prompts.update(id, { sceneId, updatedAt: Date.now() });
}

export async function updatePromptCreateTime(id: string, createdAt: number, userId?: string): Promise<void> {
  if (userId) {
    const prompt = await db.prompts.get(id);
    if (prompt && prompt.userId !== userId) throw new Error('无权操作');
  }
  await db.prompts.update(id, { createdAt });
}

export async function getAllTags(userId: string): Promise<string[]> {
  const all = await db.prompts.where('userId').anyOf([userId, PUBLIC_USER_ID]).toArray();
  const tagSet = new Set<string>();
  for (const p of all) {
    for (const tag of p.tags) {
      tagSet.add(tag);
    }
  }
  return Array.from(tagSet).sort();
}

export async function getPromptsByTag(tag: string, userId: string): Promise<Prompt[]> {
  return db.prompts
    .where('tags')
    .equals(tag)
    .filter((p) => matchUserId(userId, p.userId))
    .reverse()
    .sortBy('updatedAt');
}

export async function searchPrompts(query: string, userId: string): Promise<Prompt[]> {
  const lower = query.toLowerCase();
  return db.prompts
    .filter(
      (p) =>
        matchUserId(userId, p.userId) &&
        (p.name.toLowerCase().includes(lower) || (!p.encrypted && p.content.toLowerCase().includes(lower))),
    )
    .toArray()
    .then((results) => results.sort((a, b) => b.updatedAt - a.updatedAt));
}

/** 手动加密提示词：content 与全部版本内容用密码派生的密钥加密，密码不落盘 */
export async function encryptPrompt(promptId: string, password: string, userId?: string): Promise<void> {
  if (password.length < 6) throw new Error('密码至少需要 6 个字符');
  // 加密计算在事务外完成（WebCrypto Promise 不属于 Dexie 事务，事务内 await 会导致提前提交）
  const prompt = await assertPromptAccess(promptId, userId);
  if (prompt.encrypted) throw new Error('该提示词已加密');
  const salt = generateSalt();
  const key = await deriveKey(password, salt);
  const versions = await db.versions.where('promptId').equals(promptId).toArray();
  const versionUpdates: { id: string; content: string }[] = [];
  for (const v of versions) {
    if (v.content) versionUpdates.push({ id: v.id, content: await encryptSecret(v.content, key) });
  }
  const cipher = prompt.content ? await encryptSecret(prompt.content, key) : prompt.content;
  await db.transaction('rw', db.prompts, db.versions, async () => {
    for (const u of versionUpdates) await db.versions.update(u.id, { content: u.content });
    await db.prompts.where('id').equals(promptId).modify((p) => {
      p.content = cipher;
      p.encrypted = true;
      p.crypto = { salt };
      p.updatedAt = Date.now();
    });
  });
}

/** 解密提示词：用已解锁的密钥还原 content 与全部版本内容，移除加密标记 */
export async function decryptPrompt(promptId: string, key: CryptoKey, userId?: string): Promise<void> {
  const prompt = await assertPromptAccess(promptId, userId);
  if (!prompt.encrypted) return;
  const versions = await db.versions.where('promptId').equals(promptId).toArray();
  const versionUpdates: { id: string; content: string }[] = [];
  for (const v of versions) {
    if (v.content) versionUpdates.push({ id: v.id, content: await decryptSecret(v.content, key) });
  }
  const plain = prompt.content ? await decryptSecret(prompt.content, key) : prompt.content;
  await db.transaction('rw', db.prompts, db.versions, async () => {
    for (const u of versionUpdates) await db.versions.update(u.id, { content: u.content });
    await db.prompts.where('id').equals(promptId).modify((p) => {
      p.content = plain;
      p.encrypted = false;
      delete p.crypto;
      p.updatedAt = Date.now();
    });
  });
}

/** 更换加密密码：旧密钥解密、新密码重新加密（新盐） */
export async function rekeyPrompt(promptId: string, oldKey: CryptoKey, newPassword: string, userId?: string): Promise<void> {
  if (newPassword.length < 6) throw new Error('密码至少需要 6 个字符');
  const prompt = await assertPromptAccess(promptId, userId);
  if (!prompt.encrypted) throw new Error('该提示词未加密');
  const salt = generateSalt();
  const newKey = await deriveKey(newPassword, salt);
  const versions = await db.versions.where('promptId').equals(promptId).toArray();
  const versionUpdates: { id: string; content: string }[] = [];
  for (const v of versions) {
    if (v.content) {
      const plain = await decryptSecret(v.content, oldKey);
      versionUpdates.push({ id: v.id, content: await encryptSecret(plain, newKey) });
    }
  }
  const plain = prompt.content ? await decryptSecret(prompt.content, oldKey) : prompt.content;
  const cipher = plain ? await encryptSecret(plain, newKey) : plain;
  await db.transaction('rw', db.prompts, db.versions, async () => {
    for (const u of versionUpdates) await db.versions.update(u.id, { content: u.content });
    await db.prompts.where('id').equals(promptId).modify((p) => {
      p.content = cipher;
      p.crypto = { salt };
      p.updatedAt = Date.now();
    });
  });
}