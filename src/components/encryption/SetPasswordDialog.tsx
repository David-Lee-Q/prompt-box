import { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Lock, KeyRound } from 'lucide-react';

interface SetPasswordDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 'encrypt' 首次加密；'rekey' 更换密码 */
  mode: 'encrypt' | 'rekey';
  /** 返回 Promise；父组件成功则关闭弹框，失败抛出 Error(message) 由弹框展示 */
  onSubmit: (password: string) => Promise<void>;
}

export default function SetPasswordDialog({ open, onOpenChange, mode, onSubmit }: SetPasswordDialogProps) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setPassword('');
      setConfirm('');
      setError(null);
      setBusy(false);
    }
  }, [open]);

  const isEncrypt = mode === 'encrypt';
  const title = isEncrypt ? '加密提示词' : '更换加密密码';
  const description = isEncrypt
    ? '设置密码后，此提示词的内容与全部版本历史将被加密，需输入密码才能查看。密码不会被保存。'
    : '输入新密码后，提示词内容与全部版本历史将用新密码重新加密。';

  const handleSubmit = async () => {
    if (password.length < 6) {
      setError('密码至少需要 6 个字符');
      return;
    }
    if (password !== confirm) {
      setError('两次输入的密码不一致');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit(password);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !busy && onOpenChange(v)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {isEncrypt ? <Lock className="h-4 w-4 text-primary" /> : <KeyRound className="h-4 w-4 text-primary" />}
            {title}
          </DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="enc-password">{isEncrypt ? '设置密码' : '新密码'}</Label>
            <Input
              id="enc-password"
              type="password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setError(null);
              }}
              placeholder="至少 6 个字符"
              autoFocus
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="enc-confirm">确认密码</Label>
            <Input
              id="enc-confirm"
              type="password"
              value={confirm}
              onChange={(e) => {
                setConfirm(e.target.value);
                setError(null);
              }}
              placeholder="再次输入密码"
              onKeyDown={(e) => e.key === 'Enter' && handleSubmit()}
            />
          </div>
          {error && <p className="text-xs text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
              取消
            </Button>
            <Button onClick={handleSubmit} disabled={busy || !password || !confirm}>
              {busy ? '处理中...' : isEncrypt ? '加密' : '更换密码'}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
