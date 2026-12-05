export interface Scene {
  id: string;
  userId: string;
  name: string;
  description: string;
  color: string;
  icon: string;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
  /** 场景是否启用加密（其下新增提示词保存时自动加密） */
  encrypted?: boolean;
  /** 派生密钥用的随机盐（hex），启用加密时生成 */
  salt?: string;
  /** 加密的哨兵常量（base64 iv+ct），用于校验场景密码是否正确 */
  cipher?: string;
}

export interface VariableDef {
  name: string;
  type: 'text' | 'textarea' | 'number' | 'boolean' | 'select';
  options?: string[];
  min?: number;
  max?: number;
  defaultValue?: string;
}

/** 提示词加密元信息：密文存于 content / version.content，salt 用于派生密钥 */
export interface PromptCrypto {
  salt: string;
}

export interface Prompt {
  id: string;
  userId: string;
  sceneId: string;
  name: string;
  description?: string;
  /** 明文；当 encrypted 为 true 时为 AES-GCM 密文（base64 iv+ct） */
  content: string;
  isStarred: boolean;
  currentVersionId: string;
  tags: string[];
  notes: string;
  variables?: VariableDef[];
  createdAt: number;
  updatedAt: number;
  /** 是否已加密（content 及全部版本内容为密文） */
  encrypted?: boolean;
  crypto?: PromptCrypto;
}

export interface Version {
  id: string;
  promptId: string;
  version: string;
  title?: string;
  content: string;
  changeLog: string;
  isProtected: boolean;
  isInitial: boolean;
  score?: number;
  testOutput?: string;
  modelInfo?: string;
  createdAt: number;
}

export interface ExportData {
  version: string;
  exportedAt: string;
  scenes: Scene[];
  prompts: Prompt[];
  versions: Version[];
}

export type { User } from './auth';
export type { LoginForm, RegisterForm } from './auth';
