import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import './spotlight-tour.css';

export interface TourStep {
  /** CSS 选择器（推荐用 [data-tour="xxx"] 锚点） */
  target: string;
  title: string;
  description: string;
}

interface SpotlightTourProps {
  /** localStorage key：存在 '1' 时不再展示（用户清空浏览器缓存即恢复指引） */
  storageKey: string;
  steps: TourStep[];
}

interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const EST_TIP_H = 170;

function getStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function markSeen(key: string) {
  try {
    localStorage.setItem(key, '1');
  } catch {
    // 存储不可用时静默，本次会话内用内存标记兜底
  }
}

function isVisible(el: Element): boolean {
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return false;
  const style = getComputedStyle(el);
  return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
}

/** 同一选择器可能匹配多份（如桌面侧边栏 + 移动抽屉），取第一个可见的 */
function findVisibleTarget(selector: string): Element | null {
  if (!selector) return null;
  const els = document.querySelectorAll(selector);
  for (const el of els) {
    if (isVisible(el)) return el;
  }
  return null;
}

/**
 * 首次使用引导：暗色遮罩 + 聚光灯高亮 + 步骤提示。
 * - 仅在首次访问时展示（localStorage 鉴别），清空浏览器缓存即恢复
 * - 目标不可见的步骤自动跳过；滚动/缩放时高亮框实时跟随
 * - 点击遮罩任意处进入下一步；「跳过指引」立即结束
 */
export default function SpotlightTour({ storageKey, steps }: SpotlightTourProps) {
  const [active, setActive] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [settling, setSettling] = useState(false);
  const [tipH, setTipH] = useState(EST_TIP_H);
  const markedRef = useRef(false);
  const stepIndexRef = useRef(0);
  const stepsRef = useRef(steps);
  const tipRef = useRef<HTMLDivElement>(null);
  stepsRef.current = steps;

  // 实测提示卡高度（描述长短不一），用于精确定位
  useLayoutEffect(() => {
    const el = tipRef.current;
    if (!el) return;
    const h = el.offsetHeight;
    if (h > 0 && Math.abs(h - tipH) > 4) setTipH(h);
  }, [active, stepIndex, tipH]);

  const finish = useCallback(() => {
    if (!markedRef.current) {
      markedRef.current = true;
      markSeen(storageKey);
    }
    setActive(false);
    setRect(null);
  }, [storageKey]);

  const measure = useCallback((index: number): boolean => {
    const el = findVisibleTarget(stepsRef.current[index]?.target ?? '');
    if (el) {
      const r = el.getBoundingClientRect();
      setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
      return true;
    }
    return false;
  }, []);

  const advance = useCallback(
    (nextIndex: number) => {
      if (nextIndex >= stepsRef.current.length) {
        finish();
        return;
      }
      // 目标不可见则自动跳到下一步
      if (!measure(nextIndex)) {
        stepIndexRef.current = nextIndex;
        setStepIndex(nextIndex);
        setTimeout(() => advance(nextIndex + 1), 120);
        return;
      }
      stepIndexRef.current = nextIndex;
      setStepIndex(nextIndex);
      document.querySelector(stepsRef.current[nextIndex]?.target ?? '')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      setSettling(true);
      setTimeout(() => {
        measure(nextIndex);
        setSettling(false);
      }, 420);
    },
    [finish, measure]
  );

  // 首次访问判定：等待至少一个步骤目标可见后再启动（页面数据加载中时轮询，避免空跑）
  useEffect(() => {
    if (getStored(storageKey) === '1') return;
    let cancelled = false;
    let retry = 0;
    const tryStart = () => {
      if (cancelled) return;
      if (stepsRef.current.some((s) => findVisibleTarget(s.target))) {
        setActive(true);
        advance(0);
        return;
      }
      if (retry++ < 10) setTimeout(tryStart, 400);
    };
    const t = setTimeout(tryStart, 500);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [storageKey, advance]);

  // 滚动 / 缩放时高亮框跟随（capture 捕获内层滚动容器）
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    const onMove = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => measure(stepIndexRef.current));
    };
    window.addEventListener('scroll', onMove, true);
    window.addEventListener('resize', onMove);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onMove, true);
      window.removeEventListener('resize', onMove);
    };
  }, [active, measure]);

  if (!active || !rect) return null;

  const step = steps[stepIndex];
  if (!step) return null;
  const isLast = stepIndex === steps.length - 1;
  const pad = 6;
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  // 提示卡定位：按下 → 上 → 右 → 左依次取第一个「不压目标且完整落在视口内」的位置
  const TOOLTIP_W = Math.min(340, vw - 24);
  const M = 12;
  const gap = 10;
  const tw = TOOLTIP_W;
  const th = tipH;
  const tr = {
    top: rect.top - pad,
    left: rect.left - pad,
    bottom: rect.top + rect.height + pad,
    right: rect.left + rect.width + pad,
  };
  const clampX = (x: number) => Math.min(Math.max(M, x), Math.max(M, vw - tw - M));
  const clampY = (y: number) => Math.min(Math.max(M, y), Math.max(M, vh - th - M));
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  const candidates = [
    { top: rect.top + rect.height + pad + gap, left: clampX(centerX - tw / 2) },
    { top: rect.top - pad - gap - th, left: clampX(centerX - tw / 2) },
    { top: clampY(centerY - th / 2), left: tr.right + gap },
    { top: clampY(centerY - th / 2), left: tr.left - gap - tw },
  ];
  const fits = (p: { top: number; left: number }) =>
    p.top >= M && p.left >= M && p.top + th <= vh - M && p.left + tw <= vw - M;
  const overlapsTarget = (p: { top: number; left: number }) =>
    p.left < tr.right && p.left + tw > tr.left && p.top < tr.bottom && p.top + th > tr.top;
  const first = candidates[0] ?? { top: rect.top + rect.height + pad + gap, left: M };
  const pos = candidates.find((p) => fits(p) && !overlapsTarget(p)) ?? {
    top: clampY(first.top),
    left: clampX(first.left),
  };
  const top = pos.top;
  const left = pos.left;

  return (
    <div
      className="tour-root"
      role="dialog"
      aria-modal="true"
      aria-label="功能使用指引"
      onClick={() => advance(stepIndex + 1)}
    >
      <div
        className="tour-spotlight"
        style={{
          top: rect.top - pad,
          left: rect.left - pad,
          width: rect.width + pad * 2,
          height: rect.height + pad * 2,
        }}
      />
      <div
        ref={tipRef}
        className={`tour-tooltip ${settling ? 'tour-tooltip-dim' : ''}`}
        style={{ top, left, width: TOOLTIP_W }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="tour-counter">
          {stepIndex + 1} / {steps.length}
        </div>
        <p className="tour-title">{step.title}</p>
        <p className="tour-desc">{step.description}</p>
        <div className="tour-actions">
          <button type="button" className="tour-btn tour-btn-ghost" onClick={finish}>
            跳过指引
          </button>
          <button type="button" className="tour-btn tour-btn-primary" onClick={() => advance(stepIndex + 1)}>
            {isLast ? '开始使用' : '下一步'}
          </button>
        </div>
      </div>
    </div>
  );
}
