import { AlertTriangle, CloudDownload, Loader2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { toast } from '@/hooks/use-toast';
import useAppStore from '@/store/useAppStore';
import { getSessionUser } from '@/store/authStore';
import useSyncDiffStore from '@/store/syncDiffStore';
import { cloudPull, setLastSyncedAt } from '@/services/syncService';
import { resumeAutoCloudSync } from '@/services/autoCloudSync';
import { importData } from '@/utils/export-import';
import type { SyncDiff } from '@/services/syncDiff';

function formatTime(ts: number): string {
  if (!ts) return '—';
  return new Date(ts).toLocaleString('zh-CN', { hour12: false });
}

function NameChips({ names }: { names: string[] }) {
  const shown = names.slice(0, 12);
  return (
    <div className="flex flex-wrap gap-1.5">
      {shown.map((n, i) => (
        <span key={i} className="rounded bg-muted px-1.5 py-0.5 text-xs text-foreground/80">
          {n}
        </span>
      ))}
      {names.length > shown.length && (
        <span className="px-1 py-0.5 text-xs text-muted-foreground">…等 {names.length} 项</span>
      )}
    </div>
  );
}

type Tone = 'danger' | 'warning' | 'default' | 'muted';

const TONE_STYLES: Record<Tone, string> = {
  danger: 'border-destructive/40 bg-destructive/5',
  warning: 'border-amber-500/40 bg-amber-500/5',
  default: 'border bg-card',
  muted: 'border-dashed bg-muted/30',
};

const TONE_TEXT: Record<Tone, string> = {
  danger: 'text-destructive',
  warning: 'text-amber-600 dark:text-amber-400',
  default: 'text-foreground',
  muted: 'text-muted-foreground',
};

function Section({ tone, title, children }: { tone: Tone; title: string; children: React.ReactNode }) {
  return (
    <div className={`rounded-lg border p-2.5 ${TONE_STYLES[tone]}`}>
      <p className={`mb-1.5 text-xs font-semibold ${TONE_TEXT[tone]}`}>{title}</p>
      <div className="space-y-1.5">{children}</div>
    </div>
  );
}

function DiffBody({ diff }: { diff: SyncDiff }) {
  return (
    <>
      {diff.localNewerPrompts.length > 0 && (
        <Section
          tone="danger"
          title={`本地比云端更新（${diff.localNewerPrompts.length} 个提示词）— 恢复将覆盖这些本地改动`}
        >
          {diff.localNewerPrompts.map((p, i) => (
            <p key={i} className="text-xs">
              「{p.name}」本地 {formatTime(p.localUpdatedAt)} › 云端 {formatTime(p.cloudUpdatedAt)}
            </p>
          ))}
        </Section>
      )}
      {diff.cloudNewerPrompts.length > 0 && (
        <Section tone="warning" title={`云端比本地更新（${diff.cloudNewerPrompts.length} 个提示词）— 恢复后更新为云端版本`}>
          {diff.cloudNewerPrompts.map((p, i) => (
            <p key={i} className="text-xs text-foreground/80">
              「{p.name}」云端 {formatTime(p.cloudUpdatedAt)} › 本地 {formatTime(p.localUpdatedAt)}
            </p>
          ))}
        </Section>
      )}
      {diff.cloudOnlyPrompts.length > 0 && (
        <Section tone="default" title={`云端独有提示词（${diff.cloudOnlyPrompts.length} 个）— 恢复后新增到本地`}>
          <NameChips names={diff.cloudOnlyPrompts.map((p) => p.name)} />
        </Section>
      )}
      {diff.cloudOnlyScenes.length > 0 && (
        <Section tone="default" title={`云端独有场景（${diff.cloudOnlyScenes.length} 个）— 恢复后新增到本地`}>
          <NameChips names={diff.cloudOnlyScenes.map((s) => s.name)} />
        </Section>
      )}
      {diff.localOnlyPrompts.length > 0 && (
        <Section tone="muted" title={`本地独有提示词（${diff.localOnlyPrompts.length} 个）— 保留在本地，不受恢复影响`}>
          <NameChips names={diff.localOnlyPrompts.map((p) => p.name)} />
        </Section>
      )}
      {diff.localOnlyScenes.length > 0 && (
        <Section tone="muted" title={`本地独有场景（${diff.localOnlyScenes.length} 个）— 保留在本地，不受恢复影响`}>
          <NameChips names={diff.localOnlyScenes.map((s) => s.name)} />
        </Section>
      )}
    </>
  );
}

/** 登录后云端数据差异明细弹窗：展示本地/云端差异，确认后从云端恢复 */
export default function SyncDiffDialog() {
  const diff = useSyncDiffStore((s) => s.diff);
  const cloudUsername = useSyncDiffStore((s) => s.cloudUsername);
  const busy = useSyncDiffStore((s) => s.busy);
  const close = useSyncDiffStore((s) => s.close);
  const setBusy = useSyncDiffStore((s) => s.setBusy);
  const { loadAll, loadPrompts } = useAppStore();

  const handleRestore = async () => {
    const u = getSessionUser();
    if (!u) return;
    setBusy(true);
    try {
      const { payload, updatedAt } = await cloudPull();
      const result = await importData(JSON.stringify(payload), 'overwrite', u.id);
      setLastSyncedAt(updatedAt);
      resumeAutoCloudSync();
      await loadAll();
      await loadPrompts();
      close();
      toast({ title: '已从云端恢复', description: result.message, variant: 'success' });
    } catch (e) {
      toast({
        title: '恢复失败',
        description: e instanceof Error ? e.message : '请稍后在「数据管理」中重试',
        variant: 'destructive',
      });
    } finally {
      setBusy(false);
    }
  };

  if (!diff) return null;

  const hasLossRisk = diff.localNewerPrompts.length > 0;

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) close(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {hasLossRisk ? (
              <AlertTriangle className="h-5 w-5 text-destructive" />
            ) : (
              <CloudDownload className="h-5 w-5 text-primary" />
            )}
            检测到云端数据差异
          </DialogTitle>
          <DialogDescription>
            已登录云端账号「{cloudUsername}」，本地与云端数据存在以下差异。恢复后：云端独有数据将新增到本地，相同数据以云端版本为准；本地独有数据保留不变。
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[55dvh] overflow-y-auto space-y-2.5 -mx-1 px-1">
          <DiffBody diff={diff} />
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" size="sm" onClick={close} disabled={busy}>
            暂不处理
          </Button>
          <Button variant={hasLossRisk ? 'destructive' : 'default'} size="sm" onClick={handleRestore} disabled={busy}>
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
            ) : (
              <CloudDownload className="h-3.5 w-3.5 mr-1" />
            )}
            从云端恢复
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
