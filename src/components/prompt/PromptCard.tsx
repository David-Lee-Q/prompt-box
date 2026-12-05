import { Star, Clock, FileText, Tag, Lock, Pencil, Trash2 } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { formatDate } from '@/utils/helpers';
import HighlightText from '@/components/search/HighlightText';
import useAppStore from '@/store/useAppStore';
import type { Prompt } from '@/types';

interface PromptCardProps {
  prompt: Prompt;
  onClick: () => void;
  onToggleStar: () => void;
  onDelete: () => void;
  versionStr?: string;
}

export default function PromptCard({ prompt, onClick, onToggleStar, onDelete, versionStr }: PromptCardProps) {
  const searchQuery = useAppStore((s) => s.searchQuery);

  return (
    <Card
      className="cursor-pointer hover:shadow-md hover:scale-[1.02] transition-all duration-200 group active:scale-[0.98]"
      onClick={onClick}
    >
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="h-4 w-4 text-muted-foreground flex-shrink-0" />
            <h3 className="font-bold text-sm truncate">
              <HighlightText text={prompt.name} highlight={searchQuery} />
              {prompt.encrypted && <Lock className="h-3 w-3 text-primary flex-shrink-0" />}
            </h3>
          </div>
          {/* 桌面端悬停显示；移动端改用卡片底部常显操作行 */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              onToggleStar();
            }}
            className={`hidden md:flex flex-shrink-0 p-1 rounded transition-colors ${
              prompt.isStarred
                ? 'text-yellow-500 hover:text-yellow-600'
                : 'text-muted-foreground opacity-0 group-hover:opacity-100 hover:text-foreground'
            }`}
          >
            <Star className="h-4 w-4" fill={prompt.isStarred ? 'currentColor' : 'none'} />
          </button>
        </div>

        <p className="mt-2 text-xs text-muted-foreground line-clamp-2">
          {prompt.encrypted ? (
            <span className="inline-flex items-center gap-1">
              <Lock className="h-3 w-3 flex-shrink-0" />
              已加密{prompt.description?.trim() ? `：${prompt.description}` : '，解锁后查看内容'}
            </span>
          ) : (
            <HighlightText text={prompt.description?.trim() ? prompt.description : prompt.content || '暂无内容'} highlight={searchQuery} />
          )}
        </p>

        {prompt.tags.length > 0 && (
          <div className="flex flex-wrap gap-1 mt-2">
            {prompt.tags.slice(0, 3).map((tag) => (
              <span key={tag} className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] bg-primary/5 text-primary/70">
                <Tag className="h-2.5 w-2.5" />
                {tag}
              </span>
            ))}
            {prompt.tags.length > 3 && (
              <span className="text-[10px] text-muted-foreground">+{prompt.tags.length - 3}</span>
            )}
          </div>
        )}
        <div className="flex items-center gap-3 mt-2 text-xs text-muted-foreground">
          {versionStr && (
            <span className="font-mono text-primary/60">{versionStr}</span>
          )}
          <div className="flex items-center gap-1">
            <Clock className="h-3 w-3" />
            <span>{formatDate(prompt.updatedAt)}</span>
          </div>
        </div>

        {/* 移动端：操作常显（触屏无 hover，sticky :hover 会拦截点按） */}
        <div className="md:hidden flex items-center gap-1 mt-2 pt-2 border-t">
          <button
            onClick={(e) => { e.stopPropagation(); onClick(); }}
            className="size-8 flex items-center justify-center rounded-md text-muted-foreground active:bg-accent transition-colors"
            aria-label="编辑"
          >
            <Pencil className="size-3.5" />
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); onToggleStar(); }}
            className={`size-8 flex items-center justify-center rounded-md active:bg-accent transition-colors ${
              prompt.isStarred ? 'text-yellow-500' : 'text-muted-foreground'
            }`}
            aria-label={prompt.isStarred ? '取消收藏' : '收藏'}
          >
            <Star className="size-3.5" fill={prompt.isStarred ? 'currentColor' : 'none'} />
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); onDelete(); }}
            className="size-8 flex items-center justify-center rounded-md text-muted-foreground active:text-destructive active:bg-accent transition-colors"
            aria-label="删除"
          >
            <Trash2 className="size-3.5" />
          </button>
        </div>
      </CardContent>
    </Card>
  );
}
