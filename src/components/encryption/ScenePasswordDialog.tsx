import { useState, useEffect, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Lock } from 'lucide-react';

interface ScenePasswordDialogProps {
  open: boolean;
  sceneName: string;
  error?: string | null;
  onSubmit: (password: string) => void;
  onCancel: () => void;
}

/** 场景加密场景：保存新提示词时要求输入场景密码 */
export default function ScenePasswordDialog({ open, sceneName, error, onSubmit, onCancel }: ScenePasswordDialogProps) {
  const [password, setPassword] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setPassword('');
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  const handleSubmit = () => {
    if (!password) return;
    onSubmit(password);
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onCancel()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-primary" />
            场景已启用加密
          </DialogTitle>
          <DialogDescription>
            场景「{sceneName}」已启用加密，保存时将自动加密提示词内容。请输入场景密码以完成加密保存。
          </DialogDescription>
        </DialogHeader>
        <Input
          ref={inputRef}
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleSubmit()}
          placeholder="输入场景密码"
        />
        {error && <p className="text-xs text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onCancel}>
            取消
          </Button>
          <Button onClick={handleSubmit} disabled={!password}>
            加密保存
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
