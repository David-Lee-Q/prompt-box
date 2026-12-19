import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import LockScreen from '@/components/encryption/LockScreen';
import SetPasswordDialog from '@/components/encryption/SetPasswordDialog';
import ScenePasswordDialog from '@/components/encryption/ScenePasswordDialog';
import useCryptoUnlockStore from '@/store/cryptoUnlockStore';
import { decryptSecret, deriveKey, encryptSecret, generateSalt, verifyPromptPassword, verifyScenePassword } from '@/services/cryptoService';
import { encryptPrompt, decryptPrompt, rekeyPrompt } from '@/services/promptService';
import { getScene } from '@/services/sceneService';
import { extractVariables } from '@/utils/variables';
import type { Scene } from '@/types';
import Header from '@/components/layout/Header';
import MainContent from '@/components/layout/MainContent';
import StatusBar from '@/components/layout/StatusBar';
import PromptEditor from '@/components/prompt/PromptEditor';
import VersionList from '@/components/version/VersionList';
import VersionDiff from '@/components/version/VersionDiff';
import TestPanel from '@/components/ai/TestPanel';
import MultiModelTest from '@/components/ai/MultiModelTest';
import QualityAnalysisPanel from '@/components/ai/QualityAnalysisPanel';
import QualityAnalysisBadge from '@/components/ai/QualityAnalysisBadge';
import { analyzePrompt, type AnalysisReport } from '@/services/promptAnalyzer';
import { suggestTags } from '@/services/tagSuggest';
import type { TagSuggestion } from '@/services/tagSuggest';
import { getPrompt, getAllTags } from '@/services/promptService';
import { rollbackToVersion, deleteVersion, toggleVersionProtection } from '@/services/versionService';
import { deletePrompt } from '@/services/promptService';
import { requestAutoCloudSync } from '@/services/autoCloudSync';
import { exportPrompt } from '@/utils/export-import';
import useAppStore from '@/store/useAppStore';
import useAuthStore from '@/store/authStore';
import type { Prompt, Version } from '@/types';
import { toast } from '@/hooks/use-toast';
import { useKeyboardShortcuts } from '@/hooks/use-keyboard-shortcuts';
import SpotlightTour, { type TourStep } from '@/components/onboarding/SpotlightTour';
import { Trash2, History, ArrowLeftRight, Copy, Upload, Play, Columns2, BarChart3, FileCode, Send, Lock, LockOpen, KeyRound, FileArchive } from 'lucide-react';

const CREATE_TOUR_STEPS: TourStep[] = [
  {
    target: '[data-tour="prompt-editor"]',
    title: '提示词内容',
    description: 'Markdown 编辑器，支持 {{变量}} 占位符，可拖动底部调整高度，右上角切换预览格式。',
  },
  {
    target: '[data-tour="ai-generate"]',
    title: 'AI 生成',
    description: '描述需求让 AI 生成提示词；编辑中还可以「AI 优化」润色内容（需先在 AI 设置配置 API Key）。',
  },
  {
    target: '[data-tour="scene-select"]',
    title: '所属场景',
    description: '选择这条提示词归属的场景，方便分类管理。',
  },
  {
    target: '[data-tour="save"]',
    title: '保存',
    description: '保存提示词（快捷键 Ctrl+S），保存后会自动备份到云端，换设备登录即可恢复。',
  },
];
import AgentExportDialog from '@/components/ai/AgentExportDialog';
import InsertDialog from '@/components/insert/InsertDialog';
import { getAvailablePlatforms } from '@/services/insertService';
import { copyToClipboard } from '@/utils/clipboard';
import { exportPromptAsSkill } from '@/utils/skillExport';

function PanelDragHandle({ onMouseDown, isResizing }: { onMouseDown: (e: React.MouseEvent) => void; isResizing: boolean }) {
  return (
    <div onMouseDown={onMouseDown} className={`absolute left-0 top-0 bottom-0 w-1 z-10 cursor-col-resize hidden md:block transition-colors ${isResizing ? 'bg-primary/50' : 'hover:bg-primary/30'}`}>
      <div className="absolute left-1/2 -translate-x-1/2 top-1/2 -translate-y-1/2 w-3.5 h-10 rounded-sm bg-border flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
        <svg width="3" height="14" viewBox="0 0 3 14" fill="none" stroke="currentColor" strokeWidth="1" className="text-muted-foreground">
          <line x1="1" y1="1" x2="1" y2="13" /><line x1="2.5" y1="1" x2="2.5" y2="13" />
        </svg>
      </div>
    </div>
  );
}

export default function PromptDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { loadPrompts } = useAppStore();
  const currentUser = useAuthStore((s) => s.currentUser);
  const [searchParams] = useSearchParams();

  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [decryptedContent, setDecryptedContent] = useState<string | null>(null);
  const [viewingContent, setViewingContent] = useState<string | null>(null);
  const [scene, setScene] = useState<Scene | null>(null);
  const [showSetPassword, setShowSetPassword] = useState(false);
  const [setPasswordMode, setSetPasswordMode] = useState<'encrypt' | 'rekey'>('encrypt');
  const [scenePwOpen, setScenePwOpen] = useState(false);
  const [scenePwSceneName, setScenePwSceneName] = useState('');
  const [scenePwError, setScenePwError] = useState<string | null>(null);
  const scenePwResolveRef = useRef<((pw: string | null) => void) | null>(null);
  const [showVersions, setShowVersions] = useState(false);
  const [showDiff, setShowDiff] = useState(false);
  const [showTest, setShowTest] = useState(false);
  const [tagSuggestions, setTagSuggestions] = useState<TagSuggestion[] | null>(null);
  const [showMultiModel, setShowMultiModel] = useState(false);
  const [showAnalysis, setShowAnalysis] = useState(false);
  const [showAgentExport, setShowAgentExport] = useState(false);
  const [showInsert, setShowInsert] = useState(false);
  const [analysisReport, setAnalysisReport] = useState<AnalysisReport | null>(null);
  const [viewingVersion, setViewingVersion] = useState<Version | null>(null);
  const [panelWidth, setPanelWidth] = useState(480);
  const [isResizing, setIsResizing] = useState(false);
  const [format, setFormat] = useState<'markdown' | 'html'>('markdown');
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const fn = () => setIsMobile(mq.matches);
    mq.addEventListener('change', fn);
    return () => mq.removeEventListener('change', fn);
  }, []);

  const isCreating = id === 'new';
  const createSceneId = isCreating ? searchParams.get('sceneId') : null;

  const isLocked = !!prompt?.encrypted && decryptedContent === null;

  /** 供编辑/预览使用的视图：已解锁时以明文替换密文 content（其余字段不变） */
  const displayPrompt = useMemo(() => {
    if (!prompt) return null;
    if (prompt.encrypted && decryptedContent !== null) return { ...prompt, content: decryptedContent };
    return prompt;
  }, [prompt, decryptedContent]);

  /** 设置 prompt 并按会话密钥恢复解密视图 */
  const applyPrompt = useCallback(async (p: Prompt | undefined | null) => {
    const value = p ?? null;
    setPrompt(value);
    if (!value) {
      setDecryptedContent(null);
      return;
    }
    if (value.encrypted && value.crypto) {
      const key = useCryptoUnlockStore.getState().keys[value.id];
      if (key) {
        try {
          setDecryptedContent(value.content ? await decryptSecret(value.content, key) : '');
          return;
        } catch {
          // 密钥不匹配时回落到锁定态
        }
      }
    }
    setDecryptedContent(null);
  }, []);

  useEffect(() => {
    if (id && id !== 'new') {
      getPrompt(id).then(async (p) => {
        if (p) {
          await applyPrompt(p);
          getScene(p.sceneId, currentUser?.id).then((s) => setScene(s ?? null)).catch(() => setScene(null));
          if (p.tags.length < 3 && p.content.length >= 50 && !p.encrypted) {
            getAllTags(currentUser!.id).then((allTags) => {
              const suggestions = suggestTags(p.content, p.tags, allTags);
              if (suggestions.length > 0) setTagSuggestions(suggestions);
            });
          }
        }
      });
    } else if (isCreating && createSceneId) {
      getScene(createSceneId, currentUser?.id).then((s) => setScene(s ?? null)).catch(() => setScene(null));
    }
  }, [id]);

  const handleBack = () => {
    navigate('/');
  };

  const handleSaved = async (_newId?: string, backToList?: boolean) => {
    await loadPrompts();
    if (backToList) {
      navigate('/');
    } else if (id && id !== 'new') {
      const updated = await getPrompt(id);
      if (updated) await applyPrompt(updated);
    }
  };

  // ----- 加密相关 -----

  /** 解锁：校验密码 → 会话缓存密钥 → 还原当前内容 */
  const handleUnlock = useCallback(async (password: string): Promise<boolean> => {
    if (!prompt || !prompt.crypto) return false;
    const ok = await verifyPromptPassword(prompt, password);
    if (!ok) return false;
    const unlocked = await useCryptoUnlockStore.getState().unlock(prompt.id, password, prompt.crypto.salt);
    if (!unlocked) return false;
    const key = useCryptoUnlockStore.getState().keys[prompt.id];
    if (!key) return false;
    try {
      setDecryptedContent(prompt.content ? await decryptSecret(prompt.content, key) : '');
      return true;
    } catch {
      return false;
    }
  }, [prompt]);

  /** 弹出场景密码输入框，用户提交/取消后 resolve */
  const requestScenePassword = useCallback((sceneName: string): Promise<string | null> => {
    return new Promise((resolve) => {
      scenePwResolveRef.current = resolve;
      setScenePwSceneName(sceneName);
      setScenePwError(null);
      setScenePwOpen(true);
    });
  }, []);

  const handleScenePwSubmit = async (password: string) => {
    const resolve = scenePwResolveRef.current;
    scenePwResolveRef.current = null;
    if (!scene) {
      setScenePwOpen(false);
      resolve?.(null);
      return;
    }
    const ok = await verifyScenePassword(scene, password);
    if (ok) {
      useCryptoUnlockStore.getState().setScenePassword(scene.id, password);
      setScenePwOpen(false);
      resolve?.(password);
    } else {
      setScenePwError('场景密码错误，请重试');
      scenePwResolveRef.current = resolve;
    }
  };

  const handleScenePwCancel = () => {
    setScenePwOpen(false);
    scenePwResolveRef.current?.(null);
    scenePwResolveRef.current = null;
  };

  /** 保存前钩子：明文 → 落盘内容（必要时加密） */
  const handleBeforeSave = useCallback(async (plainContent: string): Promise<{ content: string; extra?: Partial<Prompt> } | null> => {
    const targetSceneId = prompt?.sceneId ?? createSceneId;
    if (!targetSceneId) return null;
    // 始终以数据库中的场景为准（提示词可能刚被移动到其他场景）
    const sceneNow = (await getScene(targetSceneId, currentUser?.id).catch(() => null)) ?? scene;
    if (sceneNow) setScene(sceneNow);
    const extra: Partial<Prompt> = { variables: extractVariables(plainContent) };

    // 已加密提示词（当前已解锁）：用原密钥重新加密
    if (prompt?.encrypted && prompt.crypto) {
      const key = useCryptoUnlockStore.getState().keys[prompt.id];
      if (!key) return null;
      if (plainContent === decryptedContent) {
        // 明文未变化：复用原密文，避免生成多余版本
        return { content: prompt.content, extra };
      }
      const cipher = plainContent ? await encryptSecret(plainContent, key) : plainContent;
      return { content: cipher, extra: { ...extra, encrypted: true, crypto: prompt.crypto } };
    }

    // 加密场景下新建：校验场景密码后自动加密
    if (sceneNow?.encrypted) {
      let scenePw: string | null = useCryptoUnlockStore.getState().getScenePassword(sceneNow.id) ?? null;
      if (!scenePw) {
        scenePw = await requestScenePassword(sceneNow.name);
        if (!scenePw) return null; // 用户取消
      }
      const ok = await verifyScenePassword(sceneNow, scenePw);
      if (!ok) {
        useCryptoUnlockStore.getState().clearAll();
        toast({ title: '场景密码已失效', variant: 'destructive', description: '密码与场景当前设置不匹配，请重试保存' });
        return null;
      }
      const salt = generateSalt();
      const key = await deriveKey(scenePw, salt);
      const cipher = plainContent ? await encryptSecret(plainContent, key) : plainContent;
      return { content: cipher, extra: { ...extra, encrypted: true, crypto: { salt } } };
    }

    return { content: plainContent, extra };
  }, [prompt, scene, createSceneId, currentUser, decryptedContent, requestScenePassword]);

  const handleEncryptSubmit = async (password: string) => {
    if (!id) return;
    // 清除本地草稿（可能存有明文）
    localStorage.removeItem(`prompt-draft-${id}`);
    await encryptPrompt(id, password, currentUser?.id);
    const updated = await getPrompt(id);
    if (updated?.crypto) {
      await useCryptoUnlockStore.getState().unlock(id, password, updated.crypto.salt);
    }
    await applyPrompt(updated ?? null);
    await loadPrompts();
    requestAutoCloudSync();
    toast({ title: '加密成功', description: '内容与版本历史已加密，密码不会被保存' });
  };

  const handleRekeySubmit = async (password: string) => {
    if (!id) return;
    const oldKey = useCryptoUnlockStore.getState().keys[id];
    if (!oldKey) throw new Error('请先解锁提示词');
    await rekeyPrompt(id, oldKey, password, currentUser?.id);
    const updated = await getPrompt(id);
    if (updated?.crypto) {
      await useCryptoUnlockStore.getState().unlock(id, password, updated.crypto.salt);
    }
    await applyPrompt(updated ?? null);
    await loadPrompts();
    requestAutoCloudSync();
    toast({ title: '密码已更新', description: '内容已用新密码重新加密' });
  };

  const handleDecrypt = async () => {
    if (!id || !prompt) return;
    if (!window.confirm('解密后内容与版本历史将以明文保存，任何能访问数据的人都能直接查看。确定继续？')) return;
    const key = useCryptoUnlockStore.getState().keys[id];
    if (!key) return;
    try {
      await decryptPrompt(id, key, currentUser?.id);
      useCryptoUnlockStore.getState().lock(id);
      const updated = await getPrompt(id);
      await applyPrompt(updated ?? null);
      await loadPrompts();
      requestAutoCloudSync();
      toast({ title: '已解密', description: '提示词已恢复为明文' });
    } catch (err) {
      toast({ title: '解密失败', variant: 'destructive', description: String(err) });
    }
  };

  /** 版本查看：加密时先解密再进入只读视图 */
  const handleSelectVersion = async (v: Version) => {
    if (prompt?.encrypted) {
      if (isLocked) {
        toast({ title: '请先解锁', description: '输入密码解锁后才能查看版本内容' });
        return;
      }
      const key = useCryptoUnlockStore.getState().keys[prompt.id];
      if (!key) return;
      let plain = '';
      try {
        plain = v.content ? await decryptSecret(v.content, key) : '';
      } catch {
        plain = '（解密失败）';
      }
      setViewingContent(plain);
    } else {
      setViewingContent(v.content);
    }
    setViewingVersion(v);
  };

  /** 版本对比解密回调（仅已解锁的加密提示词传入） */
  const diffDecrypt = useCallback(async (ciphertext: string) => {
    if (!prompt?.encrypted || !prompt.crypto) return ciphertext;
    const key = useCryptoUnlockStore.getState().keys[prompt.id];
    if (!key || !ciphertext) return ciphertext;
    return decryptSecret(ciphertext, key);
  }, [prompt]);

  const handleShowVersions = () => {
    setShowVersions(true);
    setShowDiff(false);
    setShowTest(false);
    setShowMultiModel(false);
    setShowAnalysis(false);
  };

  const handleShowDiff = () => {
    if (isLocked) {
      toast({ title: '请先解锁', description: '输入密码解锁后才能进行版本对比' });
      return;
    }
    setShowDiff(true);
    setShowVersions(false);
    setShowTest(false);
    setShowMultiModel(false);
    setShowAnalysis(false);
  };

  const handleClosePanel = () => {
    setShowVersions(false);
    setShowDiff(false);
    setShowTest(false);
    setShowMultiModel(false);
    setShowAnalysis(false);
    setViewingVersion(null);
    setViewingContent(null);
  };

  const handleRollback = async (versionId: string) => {
    if (!id) return;
    try {
      await rollbackToVersion(id, versionId, currentUser?.id);
      setViewingVersion(null);
      setViewingContent(null);
      const updated = await getPrompt(id);
      if (updated) await applyPrompt(updated);
      await loadPrompts();
      requestAutoCloudSync();
      toast({ title: '回滚成功', description: '已回滚到所选版本', variant: 'success' });
    } catch (err) {
      toast({ title: '回滚失败', variant: 'destructive', description: String(err) });
    }
  };

  const handleDeleteVersion = async (versionId: string) => {
    try {
      await deleteVersion(versionId);
      if (viewingVersion?.id === versionId) setViewingVersion(null);
      requestAutoCloudSync();
      toast({ title: '删除成功' });
    } catch (err) {
      toast({ title: '删除失败', variant: 'destructive', description: String(err) });
    }
  };

  const handleToggleProtection = async (versionId: string, isProtected: boolean) => {
    try {
      await toggleVersionProtection(versionId, isProtected);
      requestAutoCloudSync();
      toast({ title: isProtected ? '已保护此版本' : '已取消保护' });
    } catch (err) {
      toast({ title: '操作失败', variant: 'destructive', description: String(err) });
    }
  };

  const handleExportPrompt = useCallback(async () => {
    if (!id) return;
    try {
      await exportPrompt(id);
      toast({ title: '导出成功' });
    } catch (err) {
      toast({ title: '导出失败', variant: 'destructive', description: String(err) });
    }
  }, [id]);

  const handleExportSkill = useCallback(async () => {
    if (!displayPrompt?.content) return;
    try {
      const fileName = await exportPromptAsSkill({
        name: displayPrompt.name,
        description: displayPrompt.description,
        content: displayPrompt.content,
      });
      toast({ title: '导出技能成功', description: `技能包 ${fileName} 已开始下载` });
    } catch (err) {
      toast({ title: '导出技能失败', variant: 'destructive', description: String(err) });
    }
  }, [displayPrompt]);

  const handleCopy = useCallback(async () => {
    if (isLocked) {
      toast({ title: '请先解锁', description: '输入密码解锁后才能复制内容' });
      return;
    }
    if (!displayPrompt?.content) return;
    const ok = await copyToClipboard(displayPrompt.content);
    toast({ title: ok ? '已复制到剪贴板' : '复制失败', variant: ok ? 'success' : 'destructive' });
  }, [displayPrompt, isLocked]);

  useKeyboardShortcuts({
    'Ctrl+E': handleCopy,
    'Escape': handleClosePanel,
    'Ctrl+D': () => document.getElementById('btn-delete-prompt')?.click(),
  });

  // Resize handler for diff panel
  const handleDiffResizeStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizing(true);
  }, []);

  useEffect(() => {
    if (!isResizing) return;
    const handleMouseMove = (e: MouseEvent) => {
      setPanelWidth((prev) => Math.max(320, Math.min(800, prev - e.movementX)));
    };
    const handleMouseUp = () => setIsResizing(false);
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing]);

  /** 锁定态下拦截内容类操作 */
  const guardLocked = () => {
    if (isLocked) {
      toast({ title: '请先解锁', description: '输入密码解锁后才能执行此操作' });
      return true;
    }
    return false;
  };

  const handleDeletePrompt = async () => {
    if (!id || !prompt) return;
    if (!window.confirm(`确定要删除提示词「${prompt.name}」吗？所有版本历史将被永久删除。`)) return;
    try {
      await deletePrompt(id);
      useCryptoUnlockStore.getState().lock(id);
      setDecryptedContent(null);
      toast({ title: '删除成功' });
      requestAutoCloudSync();
      navigate('/');
    } catch (err) {
      toast({ title: '删除失败', variant: 'destructive', description: String(err) });
    }
  };

  return (
    <div className="h-dvh flex flex-col">
      <Header />

      <div className="flex flex-1 overflow-hidden">
        <MainContent>
          <div className="flex flex-col md:flex-row h-full gap-4">
            <div className="flex-1 flex flex-col min-w-0">
              <div className="flex items-center justify-end mb-2 gap-1 flex-wrap">
                  {id && id !== 'new' && prompt && !prompt.encrypted && (
                    <button
                      onClick={() => { setSetPasswordMode('encrypt'); setShowSetPassword(true); }}
                      className="flex items-center gap-1 text-xs px-2 py-1 rounded text-muted-foreground hover:text-foreground hover:bg-accent/50 transition-colors active:scale-[0.95]"
                      title="加密提示词"
                    >
                      <Lock className="h-3.5 w-3.5" />加密
                    </button>
                  )}
                  {id && id !== 'new' && prompt?.encrypted && !isLocked && (
                    <>
                      <button
                        onClick={() => { setSetPasswordMode('rekey'); setShowSetPassword(true); }}
                        className="flex items-center gap-1 text-xs px-2 py-1 rounded text-muted-foreground hover:text-foreground hover:bg-accent/50 transition-colors active:scale-[0.95]"
                        title="更换加密密码"
                      >
                        <KeyRound className="h-3.5 w-3.5" />改密码
                      </button>
                      <button
                        onClick={handleDecrypt}
                        className="flex items-center gap-1 text-xs px-2 py-1 rounded text-muted-foreground hover:text-foreground hover:bg-accent/50 transition-colors active:scale-[0.95]"
                        title="解密提示词"
                      >
                        <LockOpen className="h-3.5 w-3.5" />解密
                      </button>
                    </>
                  )}
                  {prompt && (
                    <button
                      onClick={handleCopy}
                      className="flex items-center gap-1 text-xs px-2 py-1 rounded text-muted-foreground hover:text-foreground hover:bg-accent/50 transition-colors active:scale-[0.95]"
                      title="复制内容 (Ctrl+E)"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      复制
                    </button>
                  )}
                  {id && id !== 'new' && (
                    <>
                      <button onClick={() => { if (guardLocked()) return; handleExportPrompt(); }} className="flex items-center gap-1 text-xs px-2 py-1 rounded text-muted-foreground hover:text-foreground hover:bg-accent/50 transition-colors active:scale-[0.95]" title="导出提示词">
                        <Upload className="h-3.5 w-3.5" />导出
                      </button>
                      <button onClick={() => { if (guardLocked()) return; handleExportSkill(); }} className="flex items-center gap-1 text-xs px-2 py-1 rounded text-muted-foreground hover:text-foreground hover:bg-accent/50 transition-colors active:scale-[0.95]" title="导出为 Agent 技能包（含根级 SKILL.md 的 zip）">
                        <FileArchive className="h-3.5 w-3.5" />导出技能
                      </button>
                      <button onClick={() => { if (guardLocked()) return; setShowAgentExport(true); }} className="flex items-center gap-1 text-xs px-2 py-1 rounded text-muted-foreground hover:text-foreground hover:bg-accent/50 transition-colors active:scale-[0.95]" title="导出为 Agent 工具配置">
                        <FileCode className="h-3.5 w-3.5" />导出工具
                      </button>
                      {getAvailablePlatforms().length > 0 && (
                        <button onClick={() => { if (guardLocked()) return; setShowInsert(true); }} className="flex items-center gap-1 text-xs px-2 py-1 rounded text-primary hover:bg-primary/10 transition-colors active:scale-[0.95]" title="一键插入到 AI 平台">
                          <Send className="h-3.5 w-3.5" />插入
                        </button>
                      )}
                      <button onClick={handleShowVersions} className={`flex items-center gap-1 text-xs px-2 py-1 rounded transition-colors active:scale-[0.95] ${showVersions ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground hover:bg-accent/50'}`}>
                        <History className="h-3.5 w-3.5" />版本历史
                      </button>
                      <button onClick={handleShowDiff} className={`flex items-center gap-1 text-xs px-2 py-1 rounded transition-colors active:scale-[0.95] ${showDiff ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground hover:bg-accent/50'}`}>
                        <ArrowLeftRight className="h-3.5 w-3.5" />版本对比
                      </button>
                      <button id="btn-delete-prompt" onClick={handleDeletePrompt} className="flex items-center gap-1 text-xs px-2 py-1 rounded text-muted-foreground hover:text-destructive hover:bg-accent/50 transition-colors active:scale-[0.95]" title="删除提示词">
                        <Trash2 className="h-3.5 w-3.5" />删除
                      </button>
                    </>
                  )}
                </div>
              {prompt && isLocked ? (
                <LockScreen prompt={prompt} sceneEncrypted={!!scene?.encrypted} onUnlock={handleUnlock} />
              ) : (
              <PromptEditor
                prompt={displayPrompt}
                sceneId={isCreating ? createSceneId : null}
                tagSuggestions={tagSuggestions}
                onDismissTags={() => setTagSuggestions(null)}
                onBack={handleBack}
                onSaved={handleSaved}
                beforeSave={handleBeforeSave}
                readOnly={!!viewingVersion}
                readOnlyContent={viewingContent ?? undefined}
                readOnlyTitle={viewingVersion?.version}
                readOnlyChangeLog={viewingVersion?.changeLog}
                onBackToCurrent={() => { setViewingVersion(null); setViewingContent(null); }}
                previewFormat={format}
                onFormatChange={setFormat}
                toolbarActions={id && id !== 'new' ? (
                  <>
                    <button
                      onClick={() => { setShowAnalysis(true); setShowTest(false); setShowVersions(false); setShowDiff(false); setShowMultiModel(false); if (displayPrompt?.content) {
                        setAnalysisReport(analyzePrompt(displayPrompt.content));
                      }}}
                      className={`flex items-center gap-1 text-xs px-2 py-1 rounded transition-colors active:scale-[0.95] ${showAnalysis ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground hover:bg-accent/50'}`}
                      title="质量分析"
                    >
                      <BarChart3 className="h-3.5 w-3.5" />
                      质量分析
                      <QualityAnalysisBadge score={analysisReport?.overall.weighted} />
                    </button>
                    <button
                      onClick={() => { setShowTest(true); setShowVersions(false); setShowDiff(false); setShowMultiModel(false); setShowAnalysis(false); }}
                      className={`flex items-center gap-1 text-xs px-2 py-1 rounded transition-colors active:scale-[0.95] ${showTest ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground hover:bg-accent/50'}`}
                      title="运行测试"
                    >
                      <Play className="h-3.5 w-3.5" />
                      运行测试
                    </button>
                    <button
                      onClick={() => { setShowMultiModel(true); setShowTest(false); setShowVersions(false); setShowDiff(false); setShowAnalysis(false); }}
                      className={`flex items-center gap-1 text-xs px-2 py-1 rounded transition-colors active:scale-[0.95] ${showMultiModel ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground hover:bg-accent/50'}`}
                      title="模型对比"
                    >
                      <Columns2 className="h-3.5 w-3.5" />
                      模型对比
                    </button>
                  </>
                ) : undefined}
              />
              )}
            </div>

            {showVersions && id && prompt && (
              <div className="relative border-t md:border-t-0 md:border-l pt-4 md:pt-0 md:pl-4 mt-4 md:mt-0 overflow-y-auto group w-full" style={isMobile ? { width: '100%', maxWidth: '100%', maxHeight: 'calc(100dvh - 120px)' } : { width: panelWidth, maxHeight: 'calc(100vh - 120px)' }}>
                <PanelDragHandle onMouseDown={handleDiffResizeStart} isResizing={isResizing} />
                <VersionList
                  promptId={id}
                  currentVersionId={prompt.currentVersionId}
                  selectedVersionId={viewingVersion?.id ?? null}
                  onSelect={handleSelectVersion}
                  onRollback={handleRollback}
                  onDelete={handleDeleteVersion}
                  onToggleProtection={handleToggleProtection}
                  onClose={handleClosePanel}
                />
              </div>
            )}

            {showDiff && id && (
              <div className="relative border-t md:border-t-0 md:border-l pt-4 md:pt-0 md:pl-4 mt-4 md:mt-0 max-w-full group w-full" style={isMobile ? { width: '100%', maxWidth: '100%' } : { width: panelWidth }}>
                <PanelDragHandle onMouseDown={handleDiffResizeStart} isResizing={isResizing} />
                <VersionDiff
                  promptId={id}
                  onClose={handleClosePanel}
                  decrypt={prompt?.encrypted && !isLocked ? diffDecrypt : undefined}
                />
              </div>
            )}

            {showTest && id && prompt && (
              <div className="relative border-t md:border-t-0 md:border-l pt-4 md:pt-0 md:pl-4 mt-4 md:mt-0 overflow-y-auto group w-full" style={isMobile ? { width: '100%', maxWidth: '100%', maxHeight: 'calc(100dvh - 120px)' } : { width: panelWidth, maxHeight: 'calc(100vh - 120px)' }}>
                <PanelDragHandle onMouseDown={handleDiffResizeStart} isResizing={isResizing} />
                <TestPanel
                  versionId={prompt.currentVersionId}
                  content={displayPrompt?.content ?? ''}
                  onClose={() => setShowTest(false)}
                />
              </div>
            )}

            {showMultiModel && id && prompt && (
              <div className="relative border-t md:border-t-0 md:border-l pt-4 md:pt-0 md:pl-4 mt-4 md:mt-0 overflow-y-auto group w-full" style={isMobile ? { width: '100%', maxWidth: '100%', maxHeight: 'calc(100dvh - 120px)' } : { width: panelWidth, maxHeight: 'calc(100vh - 120px)' }}>
                <PanelDragHandle onMouseDown={handleDiffResizeStart} isResizing={isResizing} />
                <MultiModelTest
                  content={displayPrompt?.content ?? ''}
                  onClose={() => setShowMultiModel(false)}
                />
              </div>
            )}

            {showAnalysis && id && prompt && (
              <div className="relative border-t md:border-t-0 md:border-l pt-4 md:pt-0 md:pl-4 mt-4 md:mt-0 overflow-y-auto group w-full" style={isMobile ? { width: '100%', maxWidth: '100%', maxHeight: 'calc(100dvh - 120px)' } : { width: panelWidth, maxHeight: 'calc(100vh - 120px)' }}>
                <PanelDragHandle onMouseDown={handleDiffResizeStart} isResizing={isResizing} />
                <QualityAnalysisPanel
                  report={analysisReport}
                  onRefresh={() => {
                    if (displayPrompt?.content) {
                      setAnalysisReport(analyzePrompt(displayPrompt.content));
                    }
                  }}
                  onClose={() => setShowAnalysis(false)}
                />
              </div>
            )}
          </div>
        </MainContent>
      </div>
      {displayPrompt && (
        <AgentExportDialog
          open={showAgentExport}
          onOpenChange={setShowAgentExport}
          prompt={displayPrompt}
          version={viewingVersion ?? undefined}
        />
      )}
      {displayPrompt && (
        <InsertDialog
          open={showInsert}
          onOpenChange={setShowInsert}
          content={displayPrompt.content}
          title={displayPrompt.name}
        />
      )}
      <SetPasswordDialog
        open={showSetPassword}
        onOpenChange={setShowSetPassword}
        mode={setPasswordMode}
        onSubmit={setPasswordMode === 'encrypt' ? handleEncryptSubmit : handleRekeySubmit}
      />
      <ScenePasswordDialog
        open={scenePwOpen}
        sceneName={scenePwSceneName}
        error={scenePwError}
        onSubmit={handleScenePwSubmit}
        onCancel={handleScenePwCancel}
      />
      <StatusBar />
      {isCreating && (
        <SpotlightTour storageKey="ai-prompt-manager-tour-create" steps={CREATE_TOUR_STEPS} />
      )}
    </div>
  );
}
