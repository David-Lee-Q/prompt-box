import { create } from 'zustand';
import { deriveKey } from '@/utils/secret';

interface CryptoUnlockStore {
  /** 会话内已解锁的密钥：promptId 或 sceneId -> CryptoKey（仅内存，刷新即失效） */
  keys: Record<string, CryptoKey>;
  /** 会话内已确认的场景明文密码：sceneId -> password（仅内存，不持久化，用于同一会话内连续保存新提示词） */
  scenePasswords: Record<string, string>;
  unlock: (id: string, password: string, salt: string) => Promise<boolean>;
  setKey: (id: string, key: CryptoKey) => void;
  lock: (id: string) => void;
  getScenePassword: (sceneId: string) => string | undefined;
  setScenePassword: (sceneId: string, password: string) => void;
  clearAll: () => void;
}

const useCryptoUnlockStore = create<CryptoUnlockStore>((set, get) => ({
  keys: {},
  scenePasswords: {},

  unlock: async (id, password, salt) => {
    try {
      const key = await deriveKey(password, salt);
      set((s) => ({ keys: { ...s.keys, [id]: key } }));
      return true;
    } catch {
      return false;
    }
  },

  setKey: (id, key) => set((s) => ({ keys: { ...s.keys, [id]: key } })),

  lock: (id) =>
    set((s) => {
      const next = { ...s.keys };
      delete next[id];
      return { keys: next };
    }),

  getScenePassword: (sceneId) => get().scenePasswords[sceneId],

  setScenePassword: (sceneId, password) =>
    set((s) => ({ scenePasswords: { ...s.scenePasswords, [sceneId]: password } })),

  clearAll: () => set({ keys: {}, scenePasswords: {} }),
}));

export default useCryptoUnlockStore;
