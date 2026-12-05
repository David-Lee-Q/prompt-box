import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Lock, LockOpen } from 'lucide-react';
import type { Prompt } from '@/types';

interface LockScreenProps {
  prompt: Prompt;
  /** 所属场景是否加密（决定提示文案） */
  sceneEncrypted: boolean;
  /** 返回 true 表示密码正确、已解锁 */
  onUnlock: (password: string) => Promise<boolean>;
}

export default function LockScreen({ prompt, sceneEncrypted, onUnlock }: LockScreenProps) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError(null);
    try {
      const ok = await onUnlock(password);
      if (!ok) setError('密码错误，请重试');
    } catch {
      setError('解锁失败，请重试');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex-1 flex items-center justify-center border rounded-md bg-muted/20">
      <form onSubmit={handleSubmit} className="w-full max-w-sm mx-4 flex flex-col items-center gap-4 py-10">
        <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center">
          <Lock className="h-7 w-7 text-primary" />
        </div>
        <div className="text-center space-y-1">
          <h2 className="font-bold text-lg">此提示词已加密</h2>
          <p className="text-sm text-muted-foreground">
            {sceneEncrypted ? '该提示词属于加密场景，请输入场景密码解锁查看' : '请输入加密密码解锁查看'}
          </p>
          <p className="text-xs text-muted-foreground/70">「{prompt.name}」</p>
        </div>
        <Input
          type="password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            setError(null);
          }}
          placeholder="输入密码"
          autoFocus
          className="max-w-xs"
        />
        {error && <p className="text-xs text-destructive">{error}</p>}
        <Button type="submit" disabled={!password || busy} className="w-full max-w-xs">
          <LockOpen className="h-4 w-4 mr-1" />
          {busy ? '解锁中...' : '解锁'}
        </Button>
        <p className="text-[11px] text-muted-foreground/60 text-center leading-relaxed">
          密码仅用于本次解锁校验，不会保存。
          <br />
          忘记密码将无法恢复内容，请妥善保管。
        </p>
      </form>
    </div>
  );
}
