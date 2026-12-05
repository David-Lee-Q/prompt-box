import { deriveKey, encryptSecret, decryptSecret } from '@/utils/secret';
import type { Scene, Prompt } from '@/types';

export { deriveKey, encryptSecret, decryptSecret };

/** 场景加密哨兵常量：启用场景加密时用密码加密它，解锁时解密比对以校验密码 */
export const SCENE_SENTINEL = 'ai-prompt-manager-scene-enc-v1';

/** 生成 PBKDF2 随机盐（16 字节 hex） */
export function generateSalt(): string {
  const arr = new Uint8Array(16);
  crypto.getRandomValues(arr);
  return Array.from(arr)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** 用密码派生密钥并解密场景哨兵，校验场景密码是否正确 */
export async function verifyScenePassword(scene: Scene, password: string): Promise<boolean> {
  if (!scene.salt || !scene.cipher) return false;
  try {
    const key = await deriveKey(password, scene.salt);
    const plain = await decryptSecret(scene.cipher, key);
    return plain === SCENE_SENTINEL;
  } catch {
    return false;
  }
}

/** 校验提示词密码：用密码派生密钥尝试解密 content，成功即正确 */
export async function verifyPromptPassword(prompt: Prompt, password: string): Promise<boolean> {
  if (!prompt.encrypted || !prompt.crypto?.salt || !prompt.content) return false;
  try {
    const key = await deriveKey(password, prompt.crypto.salt);
    await decryptSecret(prompt.content, key);
    return true;
  } catch {
    return false;
  }
}
