import { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Lock } from 'lucide-react';
import type { Scene } from '@/types';

/** 场景表单提交数据：encryptedPassword 仅在启用加密时提供，提交后不落盘 */
export interface SceneFormData extends Omit<Scene, 'id' | 'createdAt' | 'updatedAt' | 'userId' | 'salt' | 'cipher'> {
  encrypted: boolean;
  encryptedPassword?: string;
}

const ICON_COLORS = [
  '#3b82f6', '#ef4444', '#10b981', '#f59e0b', '#8b5cf6',
  '#ec4899', '#14b8a6', '#f97316', '#6366f1', '#84cc16',
];

interface SceneFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (data: SceneFormData) => void;
  initialData?: Scene | null;
}

export default function SceneForm({ open, onOpenChange, onSubmit, initialData }: SceneFormProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState(ICON_COLORS[0]!);
  const [encrypted, setEncrypted] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialData) {
      setName(initialData.name);
      setDescription(initialData.description);
      setColor(initialData.color);
      setEncrypted(!!initialData.encrypted);
    } else {
      setName('');
      setDescription('');
      setColor(ICON_COLORS[Math.floor(Math.random() * ICON_COLORS.length)]!);
      setEncrypted(false);
    }
    setPassword('');
    setConfirm('');
    setError(null);
  }, [initialData, open]);

  const needPassword = encrypted && !initialData?.encrypted;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (needPassword) {
      if (password.length < 6) {
        setError('场景密码至少需要 6 个字符');
        return;
      }
      if (password !== confirm) {
        setError('两次输入的密码不一致');
        return;
      }
    }
    onSubmit({
      name: name.trim(),
      description: description.trim(),
      color,
      icon: 'Folder',
      sortOrder: initialData?.sortOrder ?? Date.now(),
      encrypted,
      encryptedPassword: needPassword ? password : undefined,
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{initialData ? '编辑场景' : '新建场景'}</DialogTitle>
          <DialogDescription>
            {initialData ? '修改场景信息' : '创建一个新的场景来管理提示词'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="name">场景名称</Label>
            <Input
              id="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="如：产品需求分析"
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="description">场景描述</Label>
            <Textarea
              id="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="描述这个场景的用途..."
              rows={2}
            />
          </div>

          <div className="space-y-2">
            <Label>颜色</Label>
            <div className="flex gap-2 flex-wrap">
              {ICON_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={`w-8 h-8 rounded-full transition-transform ${
                    color === c ? 'ring-2 ring-offset-2 ring-primary scale-110' : ''
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          <div className="space-y-2 rounded-md border p-3">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={encrypted}
                onChange={(e) => {
                  setEncrypted(e.target.checked);
                  setError(null);
                }}
                className="h-4 w-4 rounded border-input accent-[hsl(var(--primary))]"
              />
              <span className="flex items-center gap-1 text-sm font-medium">
                <Lock className="h-3.5 w-3.5 text-primary" />
                加密场景
              </span>
            </label>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {encrypted
                ? '新保存的提示词将自动加密，查看内容需输入场景密码。已加密的提示词不受影响。'
                : '开启后，在此场景下新增并保存的提示词内容会自动加密。'}
            </p>
            {needPassword && (
              <div className="space-y-2 pt-1">
                <div className="space-y-1">
                  <Label htmlFor="scene-password" className="text-xs">场景密码</Label>
                  <Input
                    id="scene-password"
                    type="password"
                    value={password}
                    onChange={(e) => { setPassword(e.target.value); setError(null); }}
                    placeholder="至少 6 个字符，密码不会被保存"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="scene-confirm" className="text-xs">确认密码</Label>
                  <Input
                    id="scene-confirm"
                    type="password"
                    value={confirm}
                    onChange={(e) => { setConfirm(e.target.value); setError(null); }}
                    placeholder="再次输入密码"
                  />
                </div>
              </div>
            )}
            {initialData?.encrypted && !needPassword && (
              <p className="text-xs text-muted-foreground">
                取消勾选将关闭场景加密（已加密的提示词保持加密状态）。
              </p>
            )}
            {error && <p className="text-xs text-destructive">{error}</p>}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button type="submit" disabled={!name.trim()}>
              {initialData ? '保存' : '创建'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
