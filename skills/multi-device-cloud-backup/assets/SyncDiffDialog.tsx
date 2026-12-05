// 云端数据差异确认弹窗（零 UI 库依赖，表现型组件）。
// 用法：import SyncDiffDialog, { type DiffSection } from './SyncDiffDialog';
//       import './sync-diff-dialog.css';
import type { ReactNode } from 'react';
import './sync-diff-dialog.css';

export type DiffTone = 'danger' | 'warning' | 'default' | 'muted';

export interface DiffSection {
  title: string;
  tone: DiffTone;
  /** 条目文案：损失风险类逐条「名称 本地时间 › 云端时间」；集合类传名称（组件自动 chips 化） */
  items: string[];
  /** chips 最多展示条数，超出折叠为「…等 N 项」 */
  chipLimit?: number;
}

export interface SyncDiffDialogProps {
  open: boolean;
  title?: string;
  description?: ReactNode;
  /** 存在「本地比云端新」的损失风险时置 true：标题图标与恢复按钮变破坏性样式 */
  hasLossRisk?: boolean;
  sections: DiffSection[];
  busy?: boolean;
  cancelLabel?: string;
  restoreLabel?: string;
  onClose: () => void;
  onRestore: () => void;
}

function WarningIcon() {
  return (
    <svg className="sdd-icon sdd-icon-danger" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
      <line x1="12" y1="9" x2="12" y2="13" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  );
}

function CloudIcon() {
  return (
    <svg className="sdd-icon sdd-icon-primary" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 14.9A7 7 0 1 1 15.7 8h1.8a4.5 4.5 0 0 1 2.5 8.2" />
      <path d="M12 12v9" />
      <path d="m8 17 4 4 4-4" />
    </svg>
  );
}

function NameChips({ names, limit }: { names: string[]; limit: number }) {
  const shown = names.slice(0, limit);
  return (
    <div className="sdd-chips">
      {shown.map((n, i) => (
        <span key={i} className="sdd-chip">{n}</span>
      ))}
      {names.length > shown.length && (
        <span className="sdd-chip-more">…等 {names.length} 项</span>
      )}
    </div>
  );
}

/**
 * 差异确认弹窗。tone 语义（接入方按此组织 sections）：
 * - danger：恢复将覆盖的本地改动（逐条时间对比）
 * - warning：恢复后更新为云端版本（逐条时间对比）
 * - default：云端独有，恢复后新增（名称 chips）
 * - muted：本地独有，保留不受影响（名称 chips）
 */
export default function SyncDiffDialog({
  open,
  title = '检测到云端数据差异',
  description,
  hasLossRisk = false,
  sections,
  busy = false,
  cancelLabel = '暂不处理',
  restoreLabel = '从云端恢复',
  onClose,
  onRestore,
}: SyncDiffDialogProps) {
  if (!open) return null;

  return (
    <div
      className="sdd-overlay"
      role="presentation"
      onClick={() => { if (!busy) onClose(); }}
    >
      <div
        className="sdd-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sdd-header">
          <div className="sdd-title">
            {hasLossRisk ? <WarningIcon /> : <CloudIcon />}
            {title}
          </div>
          {description && <div className="sdd-desc">{description}</div>}
        </div>

        <div className="sdd-body">
          {sections.map((s, i) => (
            <div key={i} className={`sdd-section sdd-section-${s.tone}`}>
              <p className="sdd-section-title">{s.title}</p>
              {s.tone === 'default' || s.tone === 'muted' ? (
                <NameChips names={s.items} limit={s.chipLimit ?? 12} />
              ) : (
                <div className="sdd-lines">
                  {s.items.map((line, j) => (
                    <p key={j} className="sdd-line">{line}</p>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="sdd-footer">
          <button type="button" className="sdd-btn sdd-btn-outline" onClick={onClose} disabled={busy}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`sdd-btn ${hasLossRisk ? 'sdd-btn-destructive' : 'sdd-btn-primary'}`}
            onClick={onRestore}
            disabled={busy}
          >
            {busy && <span className="sdd-spinner" aria-hidden />}
            {busy ? '处理中...' : restoreLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
