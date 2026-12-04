import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CloudOff } from 'lucide-react';
import { toast } from '@/hooks/use-toast';
import { onAutoCloudSync } from '@/services/autoCloudSync';

const LOGIN_PROMPT_SUPPRESS_MS = 10 * 60 * 1000;

/**
 * 全局自动云备份守护：监听 autoCloudSync 事件。
 * 登录态失效 → 弹窗引导去登录；数据冲突/网络错误 → toast 提示。
 */
export default function AutoCloudSyncGuard() {
  const navigate = useNavigate();
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const suppressUntilRef = useRef(0);

  useEffect(() => {
    return onAutoCloudSync((e) => {
      if (e.ok) return;
      if (e.reason === 'need-login') {
        if (Date.now() < suppressUntilRef.current) return;
        setLoginModalOpen(true);
      } else if (e.reason === 'conflict') {
        toast({
          title: '云端数据冲突，已暂停自动备份',
          description: '云端有比本地上次同步更新的数据，为避免相互覆盖，请到「数据管理」手动处理同步',
          variant: 'destructive',
        });
      } else {
        toast({ title: '云端备份失败', description: e.message, variant: 'destructive' });
      }
    });
  }, []);

  if (!loginModalOpen) return null;

  const dismiss = (suppress: boolean) => {
    if (suppress) suppressUntilRef.current = Date.now() + LOGIN_PROMPT_SUPPRESS_MS;
    setLoginModalOpen(false);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center" onClick={() => dismiss(true)}>
      <div className="bg-background rounded-lg p-6 max-w-sm w-full mx-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 mb-3">
          <CloudOff className="h-5 w-5 text-destructive" />
          <h3 className="text-lg font-medium">云端登录态失效</h3>
        </div>
        <p className="text-sm text-muted-foreground mb-4">
          云端登录已失效，提示词的最近变更无法自动备份到云端。重新登录云端账号后，将自动同步最新数据。
        </p>
        <div className="flex justify-end gap-2">
          <button
            onClick={() => dismiss(true)}
            className="px-4 py-2 text-sm rounded-md border hover:bg-accent"
          >
            稍后处理
          </button>
          <button
            onClick={() => {
              setLoginModalOpen(false);
              navigate('/data');
            }}
            className="px-4 py-2 text-sm rounded-md bg-primary text-primary-foreground hover:bg-primary/90"
          >
            去登录
          </button>
        </div>
      </div>
    </div>
  );
}
